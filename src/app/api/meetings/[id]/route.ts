import type { NextRequest } from "next/server";
import { buildArea, swapRestaurant, tally, toView } from "@/lib/recommend";
import { getMeeting, updateMeeting } from "@/lib/store";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await getMeeting(id);
  if (!m) return Response.json({ error: "모임을 찾을 수 없어요." }, { status: 404 });
  return Response.json({ meeting: toView(m, req.nextUrl.searchParams.get("k")), tally: tally(m) });
}

type Action =
  | { action: "rerollArea" }
  | { action: "swapRestaurant"; restaurantId: string }
  | { action: "startVote" }
  | { action: "close"; restaurantId?: string }
  | { action: "reopen" };

// 총무 전용 동작: 지역 재추천, 식당 교체, 투표 시작, 마감·확정.
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: Action & { k?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const current = await getMeeting(id);
  if (!current) return Response.json({ error: "모임을 찾을 수 없어요." }, { status: 404 });
  if (body.k !== current.adminToken) {
    return Response.json({ error: "총무만 할 수 있어요." }, { status: 403 });
  }

  let error = "";
  const next = await updateMeeting(id, async (m) => {
    const draftOnly = () => {
      if (m.status === "draft") return true;
      error = "투표가 시작된 뒤에는 후보를 바꿀 수 없어요.";
      return false;
    };
    switch (body.action) {
      case "rerollArea": {
        if (!draftOnly()) return m;
        const excluded = m.area ? [...new Set([...m.excludedAreas, m.area.hotspotId])] : m.excludedAreas;
        const { area, excludedAreas } = await buildArea(m.friends, m.prefs, excluded);
        if (!area) {
          error = "다른 지역을 찾지 못했어요.";
          return m;
        }
        return { ...m, area, excludedAreas, excludedRestaurants: [] };
      }
      case "swapRestaurant": {
        if (!draftOnly()) return m;
        const r = await swapRestaurant(m, String(body.restaurantId));
        if (!r) {
          error = "이 지역에는 바꿀 식당이 더 없어요. 지역을 다시 추천받아 보세요.";
          return m;
        }
        return { ...m, ...r };
      }
      case "startVote":
        if (!m.area) {
          error = "추천된 지역이 없어요.";
          return m;
        }
        return { ...m, status: "voting" };
      case "reopen":
        return { ...m, status: "voting", final: undefined };
      case "close": {
        const list = m.area?.restaurants ?? [];
        let restaurantId = body.restaurantId;
        if (!restaurantId) {
          const t = tally(m);
          const ranked = list.map((r) => ({ id: r.id, n: t[r.id] ?? 0 })).sort((a, b) => b.n - a.n);
          if (!ranked.length || ranked[0].n === 0) {
            error = "아직 투표가 없어요.";
            return m;
          }
          if (ranked[1] && ranked[1].n === ranked[0].n) {
            error = "동률이에요. 총무가 식당을 골라 확정해 주세요.";
            return m;
          }
          restaurantId = ranked[0].id;
        }
        if (!list.some((r) => r.id === restaurantId)) {
          error = "후보 식당을 찾을 수 없어요.";
          return m;
        }
        return { ...m, status: "closed", final: { restaurantId: restaurantId! } };
      }
      default:
        error = "알 수 없는 요청이에요.";
        return m;
    }
  });
  if (!next) return Response.json({ error: "모임을 찾을 수 없어요." }, { status: 404 });
  if (error) return Response.json({ error }, { status: 409 });
  return Response.json({ meeting: toView(next, body.k), tally: tally(next) });
}
