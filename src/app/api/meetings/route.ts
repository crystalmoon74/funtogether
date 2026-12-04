import { randomBytes, randomUUID } from "crypto";
import { buildArea, toView } from "@/lib/recommend";
import { findStation, stationLabel } from "@/lib/stations";
import { saveMeeting } from "@/lib/store";
import type { Budget, Friend, Meeting, Prefs } from "@/lib/types";

const BUDGETS: Budget[] = ["any", "~2", "2~4", "4~6", "6~"];

function str(v: unknown, max = 40) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function strList(v: unknown) {
  return Array.isArray(v) ? v.map((x) => str(x, 20)).filter(Boolean).slice(0, 10) : [];
}

/** 날짜를 비워 두면 다가오는 토요일(한국 시간)로 정한다. */
function nextSaturdayKst() {
  const kst = new Date(Date.now() + 9 * 3600e3);
  const add = (6 - kst.getUTCDay() + 7) % 7 || 7;
  return new Date(kst.getTime() + add * 864e5).toISOString().slice(0, 10);
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  const rawFriends = Array.isArray(body.friends) ? body.friends.slice(0, 12) : [];
  const friends: Friend[] = [];
  for (const f of rawFriends) {
    const o = (f ?? {}) as Record<string, unknown>;
    const name = str(o.name, 20);
    const st = findStation(str(o.station, 30));
    if (!name || !st) {
      return Response.json({ error: `${name || "이름 없는 친구"}님의 이름과 출발역을 확인해 주세요.` }, { status: 400 });
    }
    friends.push({
      id: randomUUID().slice(0, 8),
      name,
      origin: { station: st.name, name: stationLabel(st.name), lines: st.lines, lat: st.lat, lng: st.lng },
      noAlcohol: o.noAlcohol === true,
      dislikes: strList(o.dislikes),
    });
  }
  if (friends.length < 2) {
    return Response.json({ error: "친구를 2명 이상 입력해 주세요." }, { status: 400 });
  }

  const p = (body.prefs ?? {}) as Record<string, unknown>;
  const prefs: Prefs = {
    moods: strList(p.moods),
    drinks: strList(p.drinks),
    cuisines: strList(p.cuisines),
    budget: BUDGETS.includes(p.budget as Budget) ? (p.budget as Budget) : "any",
  };

  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(body.date)) ? str(body.date) : nextSaturdayKst();
  const time = /^\d{2}:\d{2}$/.test(str(body.time)) ? str(body.time) : "19:00";

  const { area } = await buildArea(friends, prefs, []);
  const meeting: Meeting = {
    id: randomBytes(6).toString("base64url"),
    adminToken: randomBytes(16).toString("base64url"),
    createdAt: new Date().toISOString(),
    title: str(body.title, 40) || "우리 모임",
    date,
    time,
    friends,
    prefs,
    excludedAreas: [],
    excludedRestaurants: [],
    area,
    status: "draft",
    votes: {},
  };
  await saveMeeting(meeting);
  return Response.json({ id: meeting.id, adminToken: meeting.adminToken, meeting: toView(meeting, meeting.adminToken) });
}
