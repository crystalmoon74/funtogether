// 서울 지하철·광역철도 역 307곳. 좌표는 OpenStreetMap(© OpenStreetMap contributors, ODbL)
// 2026-12-04 기준이며, 같은 이름의 환승역은 노선별 좌표의 평균으로 합쳤다.
// 화면(역 선택)과 서버(좌표 조회)가 함께 쓴다.
import raw from "@/data/stations.json";
import type { LatLng } from "./types";

export type Station = LatLng & { name: string; lines: string[]; alt: string[] };

export const STATIONS: Station[] = raw as Station[];

export const LINE_ORDER = [
  "1호선", "2호선", "3호선", "4호선", "5호선", "6호선", "7호선", "8호선", "9호선",
  "경의중앙선", "수인분당선", "신분당선", "공항철도", "경춘선", "우이신설선", "신림선", "서해선", "김포골드라인", "GTX-A",
];

/** 노선 고유색(서울 지하철 노선도 기준). */
export const LINE_COLOR: Record<string, string> = {
  "1호선": "#0052A4", "2호선": "#00A84D", "3호선": "#EF7C1C", "4호선": "#00A5DE", "5호선": "#996CAC",
  "6호선": "#CD7C2F", "7호선": "#747F00", "8호선": "#E6186C", "9호선": "#BDB092", 경의중앙선: "#77C4A3",
  수인분당선: "#F5A200", 신분당선: "#D4003B", 공항철도: "#0090D2", 경춘선: "#0C8E72", 우이신설선: "#B0CE18",
  신림선: "#6789CA", 서해선: "#81A914", 김포골드라인: "#A17800", "GTX-A": "#9A6292",
};

export const stationLabel = (name: string) => (name.endsWith("역") ? name : `${name}역`);

export function findStation(name: string): Station | undefined {
  const n = name.trim();
  return STATIONS.find((s) => s.name === n) ?? STATIONS.find((s) => s.name === n.replace(/역$/, ""));
}

const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
function chosung(s: string) {
  return [...s]
    .map((ch) => {
      const c = ch.charCodeAt(0) - 0xac00;
      return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
    })
    .join("");
}
const isChosungQuery = (q: string) => /^[ㄱ-ㅎ]+$/.test(q);

/** 역 이름·별칭 일부 또는 초성(ㄱㅇ → 거여)으로 찾는다. */
export function searchStations(q: string, limit = 8): Station[] {
  const n = q.replace(/\s/g, "").replace(/역$/, "");
  if (!n) return [];
  const keys = (s: Station) => [s.name, ...s.alt];
  const match = (s: Station, f: (k: string) => boolean) => keys(s).some(f);
  let hits: Station[];
  if (isChosungQuery(n)) {
    hits = STATIONS.filter((s) => match(s, (k) => chosung(k).startsWith(n)));
  } else {
    const starts = STATIONS.filter((s) => match(s, (k) => k.startsWith(n)));
    const contains = STATIONS.filter((s) => !starts.includes(s) && match(s, (k) => k.includes(n)));
    hits = [...starts, ...contains];
  }
  return hits.slice(0, limit);
}

export function stationsOnLine(line: string): Station[] {
  return STATIONS.filter((s) => s.lines.includes(line)).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/** 만남 후보 상권(PRD 4장 후보 풀). */
export type Hotspot = LatLng & { id: string; name: string; station: string };

const HOTSPOT_STATIONS = [
  "강남", "신논현", "역삼", "선릉", "삼성", "잠실", "잠실새내", "건대입구", "성수", "왕십리",
  "을지로3가", "종로3가", "종각", "시청", "명동", "혜화", "안국", "신촌", "홍대입구", "합정",
  "망원", "상수", "여의도", "영등포", "문래", "신림", "서울대입구", "사당", "교대", "고속터미널",
  "신사", "압구정", "이태원", "한강진", "용산", "공덕", "노원", "수유", "미아사거리", "천호",
  "구로디지털단지", "가산디지털단지", "마곡", "오목교", "성신여대입구", "회기", "청량리", "석촌",
];

export const HOTSPOTS: Hotspot[] = HOTSPOT_STATIONS.map((name) => {
  const s = findStation(name);
  if (!s) throw new Error(`hotspot station missing: ${name}`);
  return { id: name, name: `${name} 일대`, station: name, lat: s.lat, lng: s.lng };
});
