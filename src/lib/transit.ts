// 이동시간 계산. ODSAY_API_KEY가 있으면 실제 대중교통 경로를 조회하고,
// 없거나 실패하면 직선거리 기반 추정치를 쓴다(PRD 4장 1차 거르기와 같은 근사).
import { distanceKm } from "./geo";
import type { LatLng } from "./types";

export type Leg = { minutes: number; transfers: number; estimated: boolean };

/** 서울 지하철 평균 속도와 우회 계수를 반영한 근사식. */
export function estimateLeg(from: LatLng, to: LatLng): Leg {
  const km = distanceKm(from, to);
  if (km < 0.8) return { minutes: Math.max(5, Math.round(km * 13)), transfers: 0, estimated: true };
  const transfers = km < 4 ? 0 : km < 12 ? 1 : 2;
  const access = 8; // 역까지 걷기 + 대기
  const ride = km * 1.3 * 2.0; // 우회 1.3배, km당 약 2분
  return { minutes: Math.round(access + ride + transfers * 4), transfers, estimated: true };
}

const cache = new Map<string, Leg>();

async function odsayLeg(from: LatLng, to: LatLng, apiKey: string): Promise<Leg | null> {
  const key = `${from.lat.toFixed(4)},${from.lng.toFixed(4)}>${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = new URL("https://api.odsay.com/v1/api/searchPubTransPathT");
  url.searchParams.set("SX", String(from.lng));
  url.searchParams.set("SY", String(from.lat));
  url.searchParams.set("EX", String(to.lng));
  url.searchParams.set("EY", String(to.lat));
  url.searchParams.set("apiKey", apiKey);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const body = await res.json();
    const info = body?.result?.path?.[0]?.info;
    if (!info || typeof info.totalTime !== "number") return null;
    const transfers = Math.max(0, (info.busTransitCount ?? 0) + (info.subwayTransitCount ?? 0) - 1);
    const leg = { minutes: info.totalTime, transfers, estimated: false };
    cache.set(key, leg);
    return leg;
  } catch {
    return null;
  }
}

export async function travelLeg(from: LatLng, to: LatLng): Promise<Leg> {
  const apiKey = process.env.ODSAY_API_KEY;
  if (apiKey && distanceKm(from, to) >= 0.8) {
    const leg = await odsayLeg(from, to, apiKey);
    if (leg) return leg;
  }
  return estimateLeg(from, to);
}
