// 식당 스냅샷(src/data/restaurants.json)의 영업 여부를 행정안전부 일반음식점 인허가 데이터로 확인한다.
// - 같은 가게(이름이 같고 80m 안, 또는 도로명주소+이름이 같음)가 영업 중이면 openSince(인허가 연도)를 붙인다.
// - 영업 중인 기록은 없고 폐업·휴업·취소 기록만 있으면 스냅샷에서 뺀다.
// - 인허가 데이터에 없는 곳(카페·분식 등 휴게음식점이 많음)은 그대로 두되 '확인 안 됨'으로 남는다.
//
// 데이터 받는 곳(둘 중 하나):
//   1) 서울 열린데이터광장 '서울시 일반음식점 인허가 정보'(LOCALDATA_072404) — 권장. 한 번에 1,000건이라 서울 전체(약 54만 건)를 몇 분에 받는다.
//      .env.local 에 SEOUL_OPENAPI_KEY=<열린데이터광장 일반 인증키>
//   2) 공공데이터포털 '행정안전부_식품_일반음식점 조회서비스' — 한 번에 100건, 주소 조회가 20~60초라 서울 전체는 하루 넘게 걸린다.
//      .env.local 에 DATA_GO_KR_KEY=<일반 인증키(Decoding)>
// 사용법:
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

// 서울 25개 구(개방자치단체코드는 참고용)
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

async function call(key, params, tries = 15) {
  const url = new URL(API);
  url.searchParams.set("serviceKey", key);
  url.searchParams.set("type", "json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
      const text = await res.text();
      // 공공데이터포털 게이트웨이는 504(SERVICETIMEOUT)를 자주 돌려준다: 잠시 쉬었다 다시 부른다.
      if (!res.ok || !text.trimStart().startsWith("{")) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      const json = JSON.parse(text);
      const body = json.response?.body ?? json.body;
      if (!body) throw new Error(`응답 형식이 예상과 다름: ${text.slice(0, 200)}`);
      const raw = body.items?.item ?? body.items ?? [];
      return { total: Number(body.totalCount ?? 0), items: Array.isArray(raw) ? raw : [raw] };
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

// 구 코드 필터는 응답이 없고(시간 초과), 주소 LIKE 조건은 동작한다.
// 옛 가게는 지번주소만, 새 가게는 도로명주소만 있는 경우가 있어 둘 다 받아 관리번호로 합친다.
const ADDR_FILTERS = ["cond[LOTNO_ADDR::LIKE]", "cond[ROAD_NM_ADDR::LIKE]"];

async function download(key) {
  await fs.mkdir(CACHE, { recursive: true });
  for (const gu of Object.keys(SEOUL_GU)) {
    const file = path.join(CACHE, `
${gu}.json`);
    try {
      await fs.access(file);
      continue; // 이미 받음(다시 받으려면 .data/licenses 를 지운다)
    } catch {}
    const rows = new Map();
    for (const name of ADDR_FILTERS) {
      const filter = { [name]: `서울특별시 ${gu}` };
      const per = 100; // API가 한 번에 최대 100건만 준다
      const first = await call(key, { pageNo: 1, numOfRows: per, ...filter });
      const pages = Math.ceil(first.total / per);
      const keep = (items) => items.forEach((it) => rows.set(`${it.OPN_ATMY_GRP_CD}:${it.MNG_NO}`, slim(it)));
      keep(first.items);
      // 주소 LIKE 조회는 한 번에 20~60초 걸려 3개씩 동시에 부른다(8개면 504가 잦다)(서울 전체 약 6천 번 호출, 개발계정 하루 한도 1만 번).
      const PAR = 3;
      for (let p = 2; p <= pages; p += PAR) {
        const batch = await Promise.all(Array.from({ length: PAR }, (_, i) => p + i).filter((x) => x <= pages).map((x) => call(key, { pageNo: x, numOfRows: per, ...filter })));
        batch.forEach((b) => keep(b.items));
        const done = Math.min(p + PAR - 1, pages);
        // 로그 파일에서도 읽히도록 한 줄씩(약 40쪽마다) 남긴다
        if (done === pages || Math.floor(done / 40) !== Math.floor((done - PAR) / 40)) console.log(`${new Date().toTimeString().slice(0, 5)} ${gu} ${name.includes("LOTNO") ? "지번" : "도로명"} ${done}/${pages}쪽`);
      }
    }
    await fs.writeFile(file, JSON.stringify([...rows.values()]), "utf8");
    console.log(`${gu}: ${rows.size.toLocaleString()}건 저장`);
  }
}

// ---- 서울 열린데이터광장(LOCALDATA_072404) ----
// 좌표는 행정안전부 데이터와 같은 EPSG:5174 (카카오 주소 검색 좌표와 맞춰 확인함)
const SEOUL_BLOCK = 20; // 1,000건 × 20번 = 2만 건마다 캐시 파일 하나(끊겨도 이어받기)

async function seoulCall(key, start, end, tries = 8) {
  const url = `http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/LOCALDATA_072404/${start}/${end}/`;
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      const body = (await res.json()).LOCALDATA_072404;
      if (!body) throw new Error(`응답 오류(인증키 확인): HTTP ${res.status}`);
      if (body.RESULT?.CODE !== "INFO-000") throw new Error(`${body.RESULT?.CODE} ${body.RESULT?.MESSAGE}`);
      return { total: Number(body.list_total_count), rows: body.row ?? [] };
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

async function downloadSeoul(key) {
  await fs.mkdir(CACHE, { recursive: true });
  const total = (await seoulCall(key, 1, 1)).total;
  const calls = Math.ceil(total / 1000);
  const blocks = Math.ceil(calls / SEOUL_BLOCK);
  console.log(`서울 열린데이터광장: ${total.toLocaleString()}건, ${calls}번 호출`);
  for (let b = 0; b < blocks; b++) {
    const file = path.join(CACHE, `seoul-${String(b).padStart(3, "0")}.json`);
    try {
      await fs.access(file);
      continue;
    } catch {}
    const out = [];
    const idx = Array.from({ length: SEOUL_BLOCK }, (_, i) => b * SEOUL_BLOCK + i).filter((i) => i < calls);
    for (let i = 0; i < idx.length; i += 4) {
      const res = await Promise.all(idx.slice(i, i + 4).map((n) => seoulCall(key, n * 1000 + 1, Math.min(total, n * 1000 + 1000))));
      for (const r of res) for (const it of r.rows) out.push(slimSeoul(it));
    }
    await fs.writeFile(file, JSON.stringify(out), "utf8");
    console.log(`${new Date().toTimeString().slice(0, 5)} ${b + 1}/${blocks} 묶음 저장 (${out.length.toLocaleString()}건)`);
  }
}

function slimSeoul(it) {
  const t = (v) => String(v ?? "").trim();
  let lat = null, lng = null;
  const x = Number(t(it.X)), y = Number(t(it.Y));
  if (x > 0 && y > 0) [lng, lat] = proj4(TM, "WGS84", [x, y]);
  return {
    name: t(it.BPLCNM), status: t(it.TRDSTATENM), statusCd: t(it.TRDSTATEGBN), since: t(it.APVPERMYMD),
    closed: t(it.DCBYMD), type: t(it.UPTAENM), road: t(it.RDNWHLADDR), lot: t(it.SITEWHLADDR), lat, lng,
  };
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
    const seoulKey = await env("SEOUL_OPENAPI_KEY");
    const key = await env("DATA_GO_KR_KEY");
    if (seoulKey) await downloadSeoul(seoulKey);
    else if (key) await download(key);
    else {
      console.error("SEOUL_OPENAPI_KEY(권장) 또는 DATA_GO_KR_KEY 를 .env.local 에 넣어 주세요.");
      process.exit(1);
    }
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
  const stat = { open: 0, closed: 0, kakaoKept: 0, unknown: 0 };
  const verdict = new Map(); // 식당 id → "open" | "closed" | "unknown"
  const closedInfo = new Map();
  const sinceOf = new Map(); // 같은 식당이 여러 상권 목록에 들어 있어 id로 모아 둔다
  for (const list of Object.values(data.byHotspot)) {
    for (const r of list) {
      if (verdict.has(r.id)) continue;
      const cands = [...near(r), ...(byRoad.get(roadKey(r.addr)) ?? [])].filter((l) => sameName(l.name, r.name));
      const open = cands.filter(isOpen);
      if (open.length) {
        const since = open.map((l) => String(l.since ?? "")).filter((x) => /^\d{4}/.test(x)).sort()[0];
        verdict.set(r.id, "open");
        sinceOf.set(r.id, since ? since.slice(0, 4) : "");
      } else if (cands.length) {
        verdict.set(r.id, "closed");
        const last = cands.map((l) => l.closed || "").sort().at(-1);
        closedInfo.set(r.id, `${r.name} (${cands[0].status} ${last})`);
      } else verdict.set(r.id, "unknown");
    }
  }

  // 인허가가 폐업이어도 카카오맵에 같은 이름 가게가 150m 안에 남아 있으면 빼지 않는다
  // (주인·법인이 바뀌어 다른 이름으로 새로 등록된 경우가 있다). 카카오 키가 없으면 이 단계는 건너뛴다.
  const kakaoKey = await env("KAKAO_REST_API_KEY");
  const closedIds = [...verdict].filter(([, v]) => v === "closed").map(([id]) => id);
  const byId = new Map(Object.values(data.byHotspot).flat().map((r) => [r.id, r]));
  if (kakaoKey) {
    for (let i = 0; i < closedIds.length; i += 8) {
      await Promise.all(closedIds.slice(i, i + 8).map(async (id) => {
        const r = byId.get(id);
        const u = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
        Object.entries({ query: r.name, x: r.lng, y: r.lat, radius: 150, category_group_code: "FD6" }).forEach(([k, v]) => u.searchParams.set(k, String(v)));
        try {
          const b = await (await fetch(u, { headers: { Authorization: `KakaoAK ${kakaoKey}` } })).json();
          const head = norm(r.name).slice(0, 4);
          if ((b.documents ?? []).some((d) => norm(d.place_name).startsWith(head))) verdict.set(id, "kakao");
        } catch {
          verdict.set(id, "kakao"); // 확인 못 하면 빼지 않는다
        }
      }));
    }
  }

  const removed = [];
  for (const [hid, list] of Object.entries(data.byHotspot)) {
    data.byHotspot[hid] = list.filter((r) => {
      const v = verdict.get(r.id);
      if (v === "open") r.openSince = sinceOf.get(r.id);
      else delete r.openSince;
      if (v === "closed") removed.push(`${hid}\t${closedInfo.get(r.id)}`);
      return v !== "closed";
    });
  }
  for (const v of verdict.values()) stat[v === "open" ? "open" : v === "closed" ? "closed" : v === "kakao" ? "kakaoKept" : "unknown"]++;
  console.log(`식당 ${verdict.size}곳: 영업 확인 ${stat.open} · 폐업으로 제외 ${stat.closed} · 폐업 기록이지만 카카오에 있어 유지 ${stat.kakaoKept} · 인허가에서 못 찾음 ${stat.unknown}`);
  await fs.writeFile(path.join(ROOT, ".data/removed.tsv"), removed.join("\n"), "utf8");
  console.log(`제외 목록: .data/removed.tsv (${removed.length}줄)`);
  if (DRY) return;
  data.openCheckedAt = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  data.openCheckSource = "지방행정 인허가 일반음식점 정보(서울 열린데이터광장/공공데이터포털)";
  await fs.writeFile(DATA, JSON.stringify(data), "utf8");
  console.log(`반영 완료: ${path.relative(ROOT, DATA)}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
