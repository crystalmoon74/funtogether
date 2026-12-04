import { rankHotspots } from "./fairness";
import { MIN_PICKS, OPEN_CHECKED_AT, PICK_COUNT, rankRestaurants, selectDiverse } from "./restaurants";
import { HOTSPOTS } from "./stations";
import type { Area, Friend, Meeting, MeetingView, Prefs } from "./types";

/**
 * 공평 점수가 가장 좋은 지역 1곳을 고르고 그 지역 식당 3~4곳을 뽑는다.
 * 식당 후보가 3곳이 안 되는 지역은 건너뛴다. 제외 목록이 후보를 다 지우면 처음부터 다시 돈다.
 */
export async function buildArea(friends: Friend[], prefs: Prefs, excludedAreas: string[]): Promise<{ area: Area | null; excludedAreas: string[] }> {
  let excluded = excludedAreas;
  if (excluded.length >= HOTSPOTS.length - 3) excluded = excluded.slice(-3);
  const ranked = await rankHotspots(friends, excluded);
  for (const r of ranked) {
    const { ranked: rs, source } = await rankRestaurants(r.hotspot, prefs, friends);
    const picks = selectDiverse(rs, PICK_COUNT);
    if (picks.length < MIN_PICKS) continue;
    return {
      excludedAreas: excluded,
      area: {
        hotspotId: r.hotspot.id,
        name: r.hotspot.name,
        station: r.hotspot.station,
        lat: r.hotspot.lat,
        lng: r.hotspot.lng,
        score: Math.round(r.score * 10) / 10,
        maxMinutes: r.max,
        minMinutes: r.min,
        times: r.times,
        restaurants: picks,
        restaurantSource: source,
        ...(source === "osm" && OPEN_CHECKED_AT ? { openCheckedAt: OPEN_CHECKED_AT } : {}),
      },
    };
  }
  return { area: null, excludedAreas: excluded };
}

/** 식당 1곳을 빼고 같은 지역의 다른 식당으로 채운다. */
export async function swapRestaurant(m: Meeting, restaurantId: string): Promise<{ area: Area; excludedRestaurants: string[] } | null> {
  const area = m.area;
  if (!area) return null;
  const hotspot = HOTSPOTS.find((h) => h.id === area.hotspotId);
  if (!hotspot) return null;
  const excludedRestaurants = [...new Set([...m.excludedRestaurants, restaurantId])];
  const { ranked } = await rankRestaurants(hotspot, m.prefs, m.friends);
  const keep = area.restaurants.filter((r) => r.id !== restaurantId);
  const next = selectDiverse(ranked, keep.length + 1, keep, excludedRestaurants).find((r) => !keep.includes(r));
  if (!next) return null;
  // 같은 자리에 넣어 화면에서 카드 순서가 흔들리지 않게 한다.
  const restaurants = area.restaurants.map((r) => (r.id === restaurantId ? next : r));
  return { area: { ...area, restaurants }, excludedRestaurants };
}

export function toView(m: Meeting, adminKey?: string | null): MeetingView {
  const { adminToken, ...rest } = m;
  return { ...rest, isAdmin: !!adminKey && adminKey === adminToken };
}

export function tally(m: Meeting): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of Object.values(m.votes)) out[v.restaurantId] = (out[v.restaurantId] ?? 0) + 1;
  return out;
}
