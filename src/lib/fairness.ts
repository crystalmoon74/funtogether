// PRD 4장: 공평한 위치 선정.
// Score(c) = max(t) + λ·(max(t) − min(t)) + μ·Σ환승, 낮을수록 좋다.
import { HOTSPOTS, type Hotspot } from "./stations";
import { estimateLeg, travelLeg } from "./transit";
import type { Friend, TravelTime } from "./types";

export const LAMBDA = 0.5;
export const MU_PER_TRANSFER = 3;
const PREFILTER = 12; // 실측(API) 대상 후보 수: 인원 8명이면 최대 96건

export function fairnessScore(times: { minutes: number; transfers: number }[]) {
  const ms = times.map((t) => t.minutes);
  const max = Math.max(...ms);
  const min = Math.min(...ms);
  const transfers = times.reduce((s, t) => s + t.transfers, 0);
  return { score: max + LAMBDA * (max - min) + MU_PER_TRANSFER * transfers, max, min };
}

export type ScoredHotspot = {
  hotspot: Hotspot;
  times: TravelTime[];
  score: number;
  max: number;
  min: number;
};

/** 공평 점수 순으로 정렬한 상권 후보(상위 PREFILTER곳). 호출 측에서 맨 앞부터 쓴다. */
export async function rankHotspots(friends: Friend[], excluded: string[]): Promise<ScoredHotspot[]> {
  const pool = HOTSPOTS.filter((h) => !excluded.includes(h.id));

  // 1차: 추정치로 빠르게 거른다(외부 호출 없음).
  const rough = pool
    .map((h) => {
      const legs = friends.map((f) => estimateLeg(f.origin, h));
      return { h, s: fairnessScore(legs).score };
    })
    .sort((a, b) => a.s - b.s)
    .slice(0, PREFILTER);

  // 2차: 경로 API(없으면 추정치)로 다시 계산한다.
  const scored: ScoredHotspot[] = await Promise.all(
    rough.map(async ({ h }) => {
      const times = await Promise.all(
        friends.map(async (f) => {
          const leg = await travelLeg(f.origin, h);
          return { friendId: f.id, ...leg };
        }),
      );
      const { score, max, min } = fairnessScore(times);
      return { hotspot: h, times, score, max, min };
    }),
  );
  return scored.sort((a, b) => a.score - b.score);
}
