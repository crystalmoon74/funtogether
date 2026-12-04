// 식당 스냅샷(src/data/restaurants.json)의 영업 여부를 행정안전부 일반음식점 인허가 데이터로 확인한다.
// - 같은 가게(이름이 같고 80m 안, 또는 도로명주소+이름이 같음)가 영업 중이면 openSince(인허가 연도)를 붙인다.
// - 영업 중인 기록은 없고 폐업·휴업·취소 기록만 있으면 스냅샷에서 뺀다.
// - 인허가 데이터에 없는 곳(카페·분식 등 휴게음식점이 많음)은 그대로 두되 '확인 안 됨'으로 남는다.
//
// 사용법: 공공데이터포털에서 "행정안전부_식품_일반음식점 조회서비스" 활용신청 후
//   .env.local 에 DATA_GO_KR_KEY=<일반 인증키(Decoding)> 를 넣고
//   node scripts/verify-open.mjs           # 내려받기(.data/licenses 캐시) + 확인 + 반영
//   node scripts/verify-open.mjs --dry     # 반영 없이 결과만 출력
//   node scripts/verify-open.mjs --offline # 다시 받지 않고 캐시로만 확인
// 데이터: https://www.data.go.kr/data/15154916/openapi.do (이용허락범위 제한 없음)
import { promises as fs } from "fs";
import path from "path";
import proj4 from "proj4";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const DATA = path.join(ROOT, "src/data/restaurants.json");
const CACHE = path.join(ROOT, ".data/licenses");
const API = "https://apis.data.go.kr/1741000/general_restaurants/info";
const DRY = process.argv.includes("--dry");
const OFFLINE = process.argv.includes("--offline"); // 이미 받은 .data/licenses 캐시만 사용

// EPSG:5174 (보정계수 없는 Bessel 중부원점 TM) → WGS84
const TM = "+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m +no_defs +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43";

// 서울 25개 구 개방자치단체코드
const SEOUL_GU = {
  종로구: "3000000", 중구: "3010000", 용산구: "3020000", 성동구: "3030000", 광진구: "3040000",
  동대문구: "3050000", 중랑구: "3060000", 성북구: "3070000", 강북구: "3080000", 도봉구: "3090000",
  노원구: "3100000", 은평구: "3110000", 서대문구: "3120000", 마포구: "3130000", 양천구: "3140000",
  강서구: "3150000", 구로구: "3160000", 금천구: "3170000", 영등포구: "3180000", 동작구: "3190000",
  관악구: "3200000", 서초구: "3210000", 강남구: "3220000", 송파구: "3230000", 강동구: "3240000",
};

async function env(name) {
  if (process.env[name]) return process.env[name];
  try {
    const txt = await fs.readFile(path.join(ROOT, ".env.local"), "utf8");
    const m = txt.match(new RegExp(`^${name}=(.*)$`, "m"));
    return m?.[1].trim().replace(/^["']|["']$/g, "");
  } catch {
    return undefined;
  }
}

async function call(key, params, tries = 4) {
  const url = new URL(API);
  url.searchParams.set("serviceKey", key);
  url.searchParams.set("type", "json");
  url.searchParams.set("returnType", "json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      const text = await res.text();
      if (!res.ok || text.trimStart().startsWith("<")) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      const body = JSON.parse(text).response?.body ?? JSON.parse(text).body;
      if (!body) throw new Error(`응답 형식이 예상과 다름: ${text.slice(0, 200)}`);
      const raw = body.items?.item ?? body.items ?? [];
      return { total: Number(body.totalCount ?? 0), items: Array.isArray(raw) ? raw : [raw] };
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

/** 구 코드로 거르는 조건 이름은 문서에 없어 몇 가지를 시험해 본다. 걸러지면 그 이름을 쓴다. */
async function findFilter(key) {
  const all = (await call(key, { pageNo: 1, numOfRows: 1 })).total;
  for (const name of ["cond[OPN_ATMY_GRP_CD::EQ]", "OPN_ATMY_GRP_CD", "opnAtmyGrpCd", "localCode"]) {
    try {
      const { total, items } = await call(key, { pageNo: 1, numOfRows: 1, [name]: SEOUL_GU.강남구 }, 1);
      if (total > 0 && total < all && items[0]?.OPN_ATMY_GRP_CD === SEOUL_GU.강남구) return { name, all };
    } catch {
      /* 다음 이름 */
    }
  }
  return { name: null, all };
}

async function download(key) {
  await fs.mkdir(CACHE, { recursive: true });
  const { name, all } = await findFilter(key);
  console.log(`전국 ${all.toLocaleString()}건. 구 코드 필터: ${name ?? "없음(전체를 받아 서울만 남김)"}`);
  const jobs = name ? Object.entries(SEOUL_GU).map(([gu, code]) => ({ file: `${gu}.json`, filter: { [name]: code } })) : [{ file: "all.json", filter: {} }];
  for (const job of jobs) {
    const file = path.join(CACHE, job.file);
    try {
      await fs.access(file);
      continue; // 이미 받음(다시 받으려면 .data/licenses 를 지운다)
    } catch {}
    const rows = [];
    const per = 1000;
    const first = await call(key, { pageNo: 1, numOfRows: per, ...job.filter });
    const pages = Math.ceil(first.total / per);
    const keep = (items) => {
      for (const it of items) {
        if (!name && !String(it.ROAD_NM_ADDR || it.LOTNO_ADDR || "").startsWith("서울")) continue;
        rows.push(slim(it));
      }
    };
    keep(first.items);
    for (let p = 2; p <= pages; p += 4) {
      const batch = await Promise.all([p, p + 1, p + 2, p + 3].filter((x) => x <= pages).map((x) => call(key, { pageNo: x, numOfRows: per, ...job.filter })));
      batch.forEach((b) => keep(b.items));
      process.stdout.write(`\r${job.file} ${Math.min(p + 3, pages)}/${pages}쪽`);
    }
    await fs.writeFile(file, JSON.stringify(rows), "utf8");
    console.log(`\r${job.file}: ${rows.length.toLocaleString()}건 저장${" ".repeat(20)}`);
  }
}

function slim(it) {
  let lat = null, lng = null;
  const x = Number(it.CRD_INFO_X), y = Number(it.CRD_INFO_Y);
  if (x > 0 && y > 0) [lng, lat] = proj4(TM, "WGS84", [x, y]);
  return {
    name: it.BPLC_NM, status: it.SALS_STTS_NM, statusCd: String(it.SALS_STTS_CD ?? ""), since: it.LCPMT_YMD,
    closed: it.CLSBIZ_YMD, type: it.BZSTAT_SE_NM, road: it.ROAD_NM_ADDR, lot: it.LOTNO_ADDR, lat, lng,
  };
}

const norm = (s) => String(s ?? "").replace(/\(.*?\)|\[.*?\]/g, "").replace(/[\s·.,'’&-]/g, "").toLowerCase();
const sameName = (a, b) => {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return s.length >= 2 && l.startsWith(s); // "을지면옥" ↔ "을지면옥본점", "OO" ↔ "OO강남점"
};
/** "강남구 강남대로 390" 처럼 구 + 도로명 + 건물번호까지만 */
const roadKey = (s) => {
  const m = String(s ?? "").replace(/^서울(특별시)?\s*/, "").match(/^(\S+구)\s+(\S+(?:로|길)(?:\s*\d+(?:번)?길)?)\s+(\d+(?:-\d+)?)/);
  return m ? `${m[1]} ${m[2].replace(/\s/g, "")} ${m[3]}` : null;
};
const meters = (a, b) => {
  const r = Math.PI / 180;
  const dx = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const dy = (b.lat - a.lat) * r;
  return Math.sqrt(dx * dx + dy * dy) * 6371000;
};
const isOpen = (l) => l.statusCd === "01" || /영업|정상/.test(l.status ?? "");

async function main() {
  if (!OFFLINE) {
    const key = await env("DATA_GO_KR_KEY");
    if (!key) {
      console.error("DATA_GO_KR_KEY 가 없습니다. .env.local 에 공공데이터포털 일반 인증키를 넣어 주세요.");
      process.exit(1);
    }
    await download(key);
  }
  const licenses = [];
  for (const f of await fs.readdir(CACHE)) licenses.push(...JSON.parse(await fs.readFile(path.join(CACHE, f), "utf8")));
  console.log(`서울 인허가 ${licenses.length.toLocaleString()}건 (영업 중 ${licenses.filter(isOpen).length.toLocaleString()}건)`);

  // 위치 격자(약 100m)와 도로명주소로 색인
  const grid = new Map();
  const cell = (lat, lng) => `${Math.round(lat * 1000)}:${Math.round(lng * 1000)}`;
  const byRoad = new Map();
  for (const l of licenses) {
    if (l.lat) {
      const k = cell(l.lat, l.lng);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(l);
    }
    const rk = roadKey(l.road);
    if (rk) {
      if (!byRoad.has(rk)) byRoad.set(rk, []);
      byRoad.get(rk).push(l);
    }
  }
  const near = (r) => {
    const out = [];
    const la = Math.round(r.lat * 1000), ln = Math.round(r.lng * 1000);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const l of grid.get(`${la + i}:${ln + j}`) ?? []) if (meters(r, l) <= 80) out.push(l);
    return out;
  };

  const data = JSON.parse(await fs.readFile(DATA, "utf8"));
  const stat = { open: 0, closed: 0, unknown: 0 };
  const removed = [];
  for (const [hid, list] of Object.entries(data.byHotspot)) {
    data.byHotspot[hid] = list.filter((r) => {
      const cands = [...near(r), ...(byRoad.get(roadKey(r.addr)) ?? [])].filter((l) => sameName(l.name, r.name));
      delete r.openSince;
      const open = cands.filter(isOpen);
      if (open.length) {
        const since = open.map((l) => String(l.since ?? "")).filter((s) => /^\d{4}/.test(s)).sort()[0];
        r.openSince = since ? since.slice(0, 4) : "";
        stat.open++;
        return true;
      }
      if (cands.length) {
        stat.closed++;
        removed.push(`${hid} ${r.name} (${cands[0].status} ${cands[0].closed ?? ""})`);
        return false;
      }
      stat.unknown++;
      return true;
    });
  }
  console.log(`영업 확인 ${stat.open} · 폐업/휴업으로 제외 ${stat.closed} · 인허가에서 못 찾음 ${stat.unknown}`);
  console.log(removed.slice(0, 30).map((s) => `  - ${s}`).join("\n"));
  if (DRY) return;
  data.openCheckedAt = new Date().toISOString().slice(0, 10);
  data.openCheckSource = "행정안전부 일반음식점 인허가 정보(공공데이터포털)";
  await fs.writeFile(DATA, JSON.stringify(data), "utf8");
  console.log(`반영 완료: ${path.relative(ROOT, DATA)}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
