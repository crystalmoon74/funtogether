import { tally, toView } from "@/lib/recommend";
import { updateMeeting } from "@/lib/store";

// 친구 투표: 로그인 없이 총무가 입력한 이름 중 하나를 골라 식당 1곳에 투표한다. 다시 투표하면 덮어쓴다.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: { friendId?: string; restaurantId?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  let error = "";
  const next = await updateMeeting(id, (m) => {
    if (m.status !== "voting") {
      error = m.status === "closed" ? "투표가 마감됐어요." : "아직 투표가 시작되지 않았어요.";
      return m;
    }
    const friend = m.friends.find((f) => f.id === body.friendId);
    const r = m.area?.restaurants.find((x) => x.id === body.restaurantId);
    if (!friend || !r) {
      error = "이름과 식당을 골라 주세요.";
      return m;
    }
    return {
      ...m,
      votes: { ...m.votes, [friend.id]: { friendId: friend.id, restaurantId: r.id, at: new Date().toISOString() } },
    };
  });
  if (!next) return Response.json({ error: "모임을 찾을 수 없어요." }, { status: 404 });
  if (error) return Response.json({ error }, { status: 409 });
  return Response.json({ meeting: toView(next), tally: tally(next) });
}
