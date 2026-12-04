export type LatLng = { lat: number; lng: number };

/** 출발지는 서울 지하철역 중 하나로만 고른다. */
export type Origin = LatLng & {
  station: string; // 예: "거여"
  name: string; // 예: "거여역"
  lines: string[];
};

export type Friend = {
  id: string;
  name: string;
  origin: Origin;
  noAlcohol: boolean;
  dislikes: string[];
};

export type Budget = "any" | "~2" | "2~4" | "4~6" | "6~";

export type Prefs = {
  moods: string[];
  drinks: string[];
  cuisines: string[];
  budget: Budget;
};

export type TravelTime = {
  friendId: string;
  minutes: number;
  transfers: number;
  /** true면 직선거리 기반 추정치, false면 경로 API 실측 */
  estimated: boolean;
};

export type Restaurant = {
  id: string;
  name: string;
  kinds: string[];
  address: string;
  url: string;
  distanceM: number;
  reasons: string[];
  /** 영업 중임을 확인했는지(카카오 실시간 검색 또는 인허가 데이터). 옛 모임 데이터에는 없다. */
  openVerified?: boolean;
  score: number;
};

export type Area = {
  hotspotId: string;
  name: string;
  station: string;
  lat: number;
  lng: number;
  score: number;
  maxMinutes: number;
  minMinutes: number;
  times: TravelTime[];
  restaurants: Restaurant[];
  /** kakao = 카카오 로컬 API, osm = OpenStreetMap 스냅샷 */
  restaurantSource: "kakao" | "osm";
  /** OSM 스냅샷의 영업 확인 날짜 */
  openCheckedAt?: string;
};

export type Vote = { friendId: string; restaurantId: string; at: string };

export type MeetingStatus = "draft" | "voting" | "closed";

export type Meeting = {
  id: string;
  adminToken: string;
  createdAt: string;
  title: string;
  date: string;
  time: string;
  friends: Friend[];
  prefs: Prefs;
  excludedAreas: string[];
  excludedRestaurants: string[];
  area: Area | null;
  status: MeetingStatus;
  votes: Record<string, Vote>;
  final?: { restaurantId: string };
};

/** 클라이언트에 내려주는 형태: 관리자 토큰을 빼고 isAdmin을 붙인다. */
export type MeetingView = Omit<Meeting, "adminToken"> & { isAdmin: boolean };
