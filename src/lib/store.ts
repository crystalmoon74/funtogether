// 모임 저장소. 함수 시그니처는 그대로 두고 저장 위치만 바뀐다.
// - Redis(Upstash REST) 환경변수가 있으면 Redis: 배포(Vercel)용. 여러 서버가 같은 데이터를 본다.
//   모임 본문은 m:{id}, 투표는 v:{id} 해시(친구 id → 투표)로 따로 둬서
//   여러 친구가 동시에 투표해도 서로 덮어쓰지 않는다.
// - 없으면 .data/meetings.json 파일: 로컬 개발용(서버 한 대).
import { promises as fs } from "fs";
import path from "path";
import type { Meeting, Vote } from "./types";

const RETENTION_DAYS = 30; // PRD 7장: 약속일 후 30일 자동 삭제

function expireAt(m: Meeting) {
  const day = Date.parse(`${m.date}T00:00:00+09:00`);
  return Number.isFinite(day) ? day + RETENTION_DAYS * 864e5 : Date.now() + RETENTION_DAYS * 864e5;
}
const expired = (m: Meeting) => Date.now() > expireAt(m);

// ---------- Redis (Upstash REST) ----------
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const useRedis = !!(REDIS_URL && REDIS_TOKEN);

async function redis<T = unknown>(...command: (string | number)[]): Promise<T> {
  const res = await fetch(REDIS_URL!, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`redis: ${body.error ?? res.status}`);
  return body.result as T;
}

async function redisGet(id: string): Promise<Meeting | null> {
  const [doc, flat] = await Promise.all([
    redis<string | null>("GET", `m:${id}`),
    redis<string[]>("HGETALL", `v:${id}`),
  ]);
  if (!doc) return null;
  const votes: Record<string, Vote> = {};
  for (let i = 0; i + 1 < flat.length; i += 2) votes[flat[i]] = JSON.parse(flat[i + 1]);
  return { ...(JSON.parse(doc) as Meeting), votes };
}

async function redisPut(next: Meeting, prev: Meeting | null) {
  const exat = Math.floor(expireAt(next) / 1000);
  const { votes, ...doc } = next;
  const docChanged = !prev || JSON.stringify({ ...prev, votes: {} }) !== JSON.stringify({ ...doc, votes: {} });
  if (docChanged) await redis("SET", `m:${next.id}`, JSON.stringify({ ...doc, votes: {} }), "EXAT", exat);
  const changed = Object.entries(votes).filter(([k, v]) => JSON.stringify(prev?.votes[k]) !== JSON.stringify(v));
  if (changed.length) {
    await redis("HSET", `v:${next.id}`, ...changed.flatMap(([k, v]) => [k, JSON.stringify(v)]));
    await redis("EXPIREAT", `v:${next.id}`, exat);
  }
  const removed = Object.keys(prev?.votes ?? {}).filter((k) => !(k in votes));
  if (removed.length) await redis("HDEL", `v:${next.id}`, ...removed);
}

// ---------- 파일 ----------
const DIR = process.env.VERCEL ? "/tmp/funtogether" : path.join(process.cwd(), ".data");
const FILE = path.join(DIR, "meetings.json");
let queue: Promise<unknown> = Promise.resolve();

async function readAll(): Promise<Record<string, Meeting>> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return {};
  }
}

async function writeAll(all: Record<string, Meeting>) {
  await fs.mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(all, null, 2), "utf8");
  await fs.rename(tmp, FILE);
}

/** 읽기-수정-쓰기를 한 줄로 세워 동시 투표가 서로 덮어쓰지 않게 한다(서버 한 대 기준). */
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

// ---------- 공개 함수 ----------
export async function getMeeting(id: string): Promise<Meeting | null> {
  if (useRedis) return redisGet(id);
  const m = (await readAll())[id];
  return m && !expired(m) ? m : null;
}

export function saveMeeting(m: Meeting): Promise<void> {
  if (useRedis) return redisPut(m, null);
  return serialize(async () => {
    const all = await readAll();
    for (const [k, v] of Object.entries(all)) if (expired(v)) delete all[k];
    all[m.id] = m;
    await writeAll(all);
  });
}

export function updateMeeting(
  id: string,
  fn: (m: Meeting) => Meeting | Promise<Meeting>,
): Promise<Meeting | null> {
  if (useRedis) {
    return (async () => {
      const cur = await redisGet(id);
      if (!cur) return null;
      const next = await fn(cur);
      await redisPut(next, cur);
      // 다른 친구의 동시 투표까지 반영된 최신 상태를 돌려준다.
      return (await redisGet(id)) ?? next;
    })();
  }
  return serialize(async () => {
    const all = await readAll();
    const cur = all[id];
    if (!cur || expired(cur)) return null;
    const next = await fn(cur);
    all[id] = next;
    await writeAll(all);
    return next;
  });
}
