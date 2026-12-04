// PRD 5장: 맛집 선정. 고른 지역(상권) 반경 약 650m의 식당을 선호와의 일치도로 점수를 매긴 뒤,
// 업종이 겹치지 않게 3~4곳을 뽑아 투표 후보로 쓴다.
// - KAKAO_REST_API_KEY가 있으면 카카오 로컬 API(실시간, 업종 분류 정확)
// - 없으면 OpenStreetMap 스냅샷(src/data/restaurants.json, © OpenStreetMap contributors, ODbL).
//   OSM에는 평점·가격 정보가 없어 상호명·업종 태그로 음식 종류/주종/분위기를 추정한다.
//   scripts/verify-open.mjs 로 행정안전부 인허가 데이터와 대조해 폐업한 곳은 빼고,
//   영업 중으로 확인된 곳에는 openSince(인허가 연도)를 붙여 둔다.
import raw from "@/data/restaurants.json";
import type { Hotspot } from "./stations";
import type { Friend, Prefs, Restaurant } from "./types";

export const PICK_COUNT = 4;
export const MIN_PICKS = 3;

type OsmRow = {
  id: string; name: string; kinds: string[]; drinks: string[]; moods: string[];
  lat: number; lng: number; addr: string; dist: number; openSince?: string;
};
const SNAPSHOT = raw as { byHotspot: Record<string, OsmRow[]>; openCheckedAt?: string };
const OSM = SNAPSHOT.byHotspot;
/** 스냅샷 영업 확인 날짜(YYYY-MM-DD). 없으면 아직 확인 전. */
export const OPEN_CHECKED_AT = SNAPSHOT.openCheckedAt;
/** 영업 확인이 안 된 스냅샷 식당의 감점: 확인된 곳을 먼저 보여 주되 취향 일치를 뒤집지는 않을 만큼 */
const UNVERIFIED_PENALTY = 0.08;

/** 선호 '음식 종류' 선택지 → 데이터의 업종 이름 */
const CUISINE_KIND: Record<string, string> = {
  한식: "한식", 고기: "고기", 일식: "일식", 중식: "중식", 양식: "양식", 술안주: "술집",
};

type Item = {
  id: string; name: string; kinds: string[]; drinks: string[]; moods: string[];
  address: string; url: string; dist: number;
  /** 영업 확인 여부. kakao = 실시간 검색, 연도 문자열 = 인허가 데이터로 확인, 없으면 미확인 */
  open?: "kakao" | string;
};

const pinUrl = (name: string, lat: number, lng: number) =>
  `https://map.kakao.com/link/map/${encodeURIComponent(name)},${lat},${lng}`;

function osmItems(h: Hotspot): Item[] {
  return (OSM[h.id] ?? []).map((r) => ({
    id: r.id, name: r.name, kinds: r.kinds, drinks: r.drinks, moods: r.moods,
    address: r.addr, url: pinUrl(r.name, r.lat, r.lng), dist: r.dist, open: r.openSince,
  }));
}

// ---- 카카오 로컬 API ----
const KAKAO_QUERY: Record<string, string> = {
  한식: "한식", 고기: "고기", 일식: "일식", 중식: "중식", 양식: "양식", 술안주: "술집",
  소주: "포차", 맥주: "호프", 와인: "와인바", 하이볼: "이자카야", 전통주: "막걸리",
};
const KAKAO_KIND: [string, RegExp][] = [
  ["고기", /육류|고기|삼겹|갈비|곱창|족발|보쌈/], ["일식", /일식|초밥|이자카야|라멘|돈까스/],
  ["중식", /중식|중국/], ["양식", /양식|이탈리안|스테이크|파스타|피자|프랑스/],
  ["술집", /술집|호프|포장마차|요리주점|와인|바$/], ["한식", /한식|국밥|찌개|해물|생선/],
];
const KAKAO_DRINK: [string, RegExp][] = [
  ["소주", /포장마차|요리주점|곱창|육류|족발/], ["맥주", /호프|맥주|치킨/], ["와인", /와인/],
  ["하이볼", /이자카야|바$/], ["전통주", /전통|막걸리|전/],
];
const KAKAO_MOOD: [string, RegExp][] = [
  ["조용한 대화", /와인|일식|한정식|초밥/], ["왁자지껄", /호프|포장마차|요리주점|곱창/],
  ["감성", /와인|이탈리안|프랑스/], ["노포", /국밥|곱창|포장마차|해장/],
];
const tagsOf = (cat: string, table: [string, RegExp][]) => table.filter(([, rx]) => rx.test(cat)).map(([k]) => k);

async function kakaoItems(h: Hotspot, prefs: Prefs, key: string): Promise<Item[]> {
  const queries = new Set<string>();
  [...prefs.cuisines, ...prefs.drinks].forEach((x) => KAKAO_QUERY[x] && queries.add(KAKAO_QUERY[x]));
  queries.add("맛집");
  const docs = await Promise.all(
    [...queries].slice(0, 5).map(async (q) => {
      const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
      url.searchParams.set("query", q);
      url.searchParams.set("x", String(h.lng));
      url.searchParams.set("y", String(h.lat));
      url.searchParams.set("radius", "650");
      url.searchParams.set("category_group_code", "FD6");
      url.searchParams.set("size", "15");
      try {
        const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(4000) });
        if (!res.ok) return [];
        const body = await res.json();
        return Array.isArray(body?.documents) ? body.documents : [];
      } catch {
        return [];
      }
    }),
  );
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const d of docs.flat() as Record<string, string>[]) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const cat = String(d.category_name ?? "").replace(/^음식점 > /, "");
    out.push({
      id: `kakao-${d.id}`, name: d.place_name, kinds: tagsOf(cat, KAKAO_KIND),
      drinks: tagsOf(cat, KAKAO_DRINK), moods: tagsOf(cat, KAKAO_MOOD),
      address: d.road_address_name || d.address_name, url: d.place_url, dist: Number(d.distance) || 500,
      open: "kakao",
    });
  }
  return out;
}

// ---- 점수 ----
function share(have: string[], wanted: string[]) {
  if (wanted.length === 0) return null; // 상관없음
  return wanted.filter((w) => have.includes(w)).length > 0 ? 1 : 0;
}

function score(it: Item, prefs: Prefs, friends: Friend[]): Restaurant | null {
  const dislikes = friends.flatMap((f) => f.dislikes).filter(Boolean);
  if (dislikes.some((d) => it.kinds.includes(d) || it.name.includes(d))) return null;

  const wantKinds = prefs.cuisines.map((c) => CUISINE_KIND[c]).filter(Boolean);
  const wantDrinks = prefs.drinks.filter((d) => d !== "무알콜");
  const c = share(it.kinds, wantKinds);
  const d = share(it.drinks, wantDrinks);
  const m = share(it.moods, prefs.moods);
  const parts = [c, d, m].filter((x): x is number => x !== null);
  const pref = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0.5;
  const near = Math.max(0, 1 - it.dist / 800);

  const barOnly = it.kinds.length === 1 && it.kinds[0] === "술집";
  const noAlcohol = friends.some((f) => f.noAlcohol) || prefs.drinks.includes("무알콜");
  const unverified = it.open === undefined && OPEN_CHECKED_AT ? UNVERIFIED_PENALTY : 0;
  const penalty = (noAlcohol && barOnly ? 0.25 : 0) + unverified;
  const since = it.open && /^\d{4}$/.test(it.open) ? Number(it.open) : null;
  const years = since ? new Date().getFullYear() - since : 0;

  const reasons: string[] = [];
  if (c === 1) reasons.push(`${it.kinds.filter((k) => wantKinds.includes(k)).join("·")} 선호`);
  if (d === 1) reasons.push(`${it.drinks.filter((x) => wantDrinks.includes(x)).join("·")} 가능성 높음`);
  if (m === 1) reasons.push(`${it.moods.filter((x) => prefs.moods.includes(x)).join("·")} 분위기`);
  if (years >= 10) reasons.push(`${since}년부터 영업`);
  if (noAlcohol && barOnly) reasons.push("술 위주라 안 마시는 친구 고려 필요");
  // 도보 시간은 항상 마지막(화면에서는 이름 옆에 따로 보여 준다)
  reasons.push(`역에서 도보 약 ${Math.max(1, Math.round(it.dist / 70))}분`);

  return {
    id: it.id, name: it.name, kinds: it.kinds, address: it.address, url: it.url,
    distanceM: it.dist, reasons, openVerified: it.open !== undefined, score: Math.round((0.65 * pref + 0.35 * near - penalty) * 1000) / 1000,
  };
}

export async function rankRestaurants(h: Hotspot, prefs: Prefs, friends: Friend[]) {
  const key = process.env.KAKAO_REST_API_KEY;
  let source: "kakao" | "osm" = "osm";
  let items: Item[] = [];
  if (key) {
    items = await kakaoItems(h, prefs, key);
    if (items.length >= MIN_PICKS) source = "kakao";
  }
  if (source === "osm") items = osmItems(h);
  // 같은 가게가 점·건물로 두 번 등록된 경우가 있어 이름으로 한 번 더 거른다.
  const seenNames = new Set<string>();
  const ranked = items
    .map((it) => score(it, prefs, friends))
    .filter((r): r is Restaurant => r !== null)
    .sort((a, b) => b.score - a.score)
    .filter((r) => {
      const n = r.name.replace(/\s/g, "");
      if (seenNames.has(n)) return false;
      seenNames.add(n);
      return true;
    });
  return { ranked, source };
}

/** 이미 고른 식당(keep)을 두고, 업종이 겹치지 않게 count곳까지 채운다. */
export function selectDiverse(ranked: Restaurant[], count: number, keep: Restaurant[] = [], exclude: string[] = []) {
  const out = [...keep];
  const used = new Set(out.flatMap((r) => [r.id, r.name.replace(/\s/g, "")]));
  const pool = ranked.filter((r) => !used.has(r.id) && !used.has(r.name.replace(/\s/g, "")) && !exclude.includes(r.id));
  while (out.length < count && pool.length) {
    const kindsTaken = out.flatMap((r) => r.kinds.slice(0, 1));
    let best = 0;
    let bestScore = -Infinity;
    pool.forEach((r, i) => {
      // 같은 업종이 이미 뽑힌 만큼 감점: 선호 업종이 2개면 2곳씩 고르게 나뉜다.
      const s = r.score - 0.3 * kindsTaken.filter((k) => k === r.kinds[0]).length;
      if (s > bestScore) [best, bestScore] = [i, s];
    });
    out.push(pool.splice(best, 1)[0]);
  }
  return out;
}
