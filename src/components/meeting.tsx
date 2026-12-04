"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Card, StationName, TimeBars } from "@/components/ui";
import { Tree } from "@/components/xmas";
import { findStation } from "@/lib/stations";
import type { Area, MeetingView, Restaurant } from "@/lib/types";

export type Tally = Record<string, number>;

/** 모임 데이터를 불러오고, 투표 중에는 10초마다 새로고침한다. */
export function useMeeting(id: string, adminKey: string | null) {
  const [meeting, setMeeting] = useState<MeetingView | null>(null);
  const [tally, setTally] = useState<Tally>({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const qs = adminKey ? `?k=${encodeURIComponent(adminKey)}` : "";
    const res = await fetch(`/api/meetings/${id}${qs}`, { cache: "no-store" });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error ?? "불러오지 못했어요.");
      return;
    }
    setMeeting(body.meeting);
    setTally(body.tally);
  }, [id, adminKey]);

  useEffect(() => {
    // 마운트 시 서버에서 모임을 불러온다(외부 시스템과 동기화).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    if (meeting?.status !== "voting") return;
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [meeting?.status, load]);

  const apply = (body: { meeting: MeetingView; tally: Tally }) => {
    setMeeting(body.meeting);
    setTally(body.tally);
  };
  return { meeting, tally, error, setError, reload: load, apply };
}

export function formatWhen(m: MeetingView) {
  const d = new Date(`${m.date}T${m.time}:00+09:00`);
  const day = ["일", "월", "화", "수", "목", "금", "토"][d.getDay()];
  return `${Number(m.date.slice(5, 7))}월 ${Number(m.date.slice(8, 10))}일 (${day}) ${m.time}`;
}

export function PageHeader({ eyebrow, meeting }: { eyebrow: string; meeting: MeetingView }) {
  return (
    <header className="mb-6">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-[-0.03em]">{meeting.title}</h1>
      <p className="mt-2 text-sm text-muted">
        {formatWhen(meeting)} · {meeting.friends.length}명
      </p>
    </header>
  );
}

/** 추천 지역 1곳: 이름, 공평 지표, 친구별 이동시간. */
export function AreaCard({
  area,
  meeting,
  highlight,
  action,
}: {
  area: Area;
  meeting: MeetingView;
  highlight?: string;
  action?: React.ReactNode;
}) {
  const st = findStation(area.station);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">만남 지역</p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-[-0.02em]">{area.name}</h2>
          {st && (
            <p className="mt-1 text-sm text-muted">
              <StationName name={st.name} lines={st.lines} />
            </p>
          )}
        </div>
        {action}
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-center">
        <div className="bg-paper px-3 py-2.5">
          <dt className="text-xs text-muted">가장 오래 걸리는 친구</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{area.maxMinutes}분</dd>
        </div>
        <div className="bg-paper px-3 py-2.5">
          <dt className="text-xs text-muted">친구 간 차이</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{area.maxMinutes - area.minMinutes}분</dd>
        </div>
      </dl>
      <div className="mt-5">
        <TimeBars area={area} friends={meeting.friends} highlight={highlight} />
      </div>
    </Card>
  );
}

export function kakaoSearchUrl(q: string) {
  return `https://map.kakao.com/?q=${encodeURIComponent(q)}`;
}

const BADGE = ["bg-holly", "bg-pine", "bg-gold", "bg-holly-deep"];

/** 투표 후보 식당 카드. */
export function RestaurantCard({
  r,
  index,
  area,
  votes,
  total,
  selected,
  winner,
  onSelect,
  action,
}: {
  r: Restaurant;
  index: number;
  area: Area;
  votes?: number;
  total?: number;
  selected?: boolean;
  winner?: boolean;
  onSelect?: () => void;
  action?: React.ReactNode;
}) {
  const share = total ? (votes ?? 0) / total : 0;
  const body = (
    <>
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white ${
            selected ? "bg-holly ring-4 ring-holly/15" : BADGE[index % BADGE.length]
          }`}
        >
          {selected ? "✓" : index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <h3 className="mr-0.5 text-[17px] font-bold tracking-[-0.02em]">{r.name}</h3>
            {r.kinds.map((k) => (
              <span key={k} className="rounded-full bg-pine-soft px-2 py-0.5 text-[11px] font-semibold text-pine">
                {k}
              </span>
            ))}
            <span className="text-[11px] text-faint">· 도보 {Math.max(1, Math.round(r.distanceM / 70))}분</span>
            {r.openVerified && area.restaurantSource === "osm" && (
              <span className="text-[11px] font-medium text-pine" title="행정안전부 인허가 데이터에서 영업 중으로 확인">
                · 영업 확인
              </span>
            )}
            {winner && (
              <span className="rounded-full bg-holly px-2 py-0.5 text-[11px] font-bold text-white">1위</span>
            )}
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{r.reasons.slice(0, -1).join(" · ") || "무난한 선택"}</p>
        </div>
      </div>
      {votes !== undefined && (
        <div className="mt-2.5 flex items-center gap-2 pl-10">
          <div className="h-1 flex-1 rounded-full bg-sand">
            <div className="h-1 rounded-full bg-holly transition-all" style={{ width: `${share * 100}%` }} />
          </div>
          <span className="w-10 text-right text-xs tabular-nums text-muted">{votes}표</span>
        </div>
      )}
    </>
  );
  return (
    <li
      className={`rounded-2xl border bg-white transition ${
        selected ? "border-holly ring-4 ring-holly/10" : "border-line"
      }`}
    >
      {onSelect ? (
        <button type="button" onClick={onSelect} aria-pressed={selected} className="block w-full p-4 text-left">
          {body}
        </button>
      ) : (
        <div className="p-4">{body}</div>
      )}
      <div className="flex items-center gap-3 border-t border-dashed border-line px-4 py-2 pl-14 text-xs">
        <a href={r.url} target="_blank" rel="noreferrer" className="font-medium text-ink/80 hover:text-ink">
          {area.restaurantSource === "kakao" ? "카카오맵 상세" : "지도에서 위치"} ↗
        </a>
        {area.restaurantSource === "osm" && (
          <a
            href={kakaoSearchUrl(`${area.station}역 ${r.name}`)}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-ink/80 hover:text-ink"
          >
            후기 검색 ↗
          </a>
        )}
        <span className="ml-auto">{action}</span>
      </div>
    </li>
  );
}

export function SourceNote({ area }: { area: Area }) {
  return (
    <p className="text-xs leading-relaxed text-faint">
      {area.restaurantSource === "osm"
        ? `식당은 OpenStreetMap에 등록된 곳 중 상호명·업종으로 취향을 추정해 골랐어요.${
            area.openCheckedAt
              ? ` ${area.openCheckedAt.slice(0, 4)}년 ${Number(area.openCheckedAt.slice(5, 7))}월 ${Number(area.openCheckedAt.slice(8, 10))}일 행정안전부 인허가 정보로 폐업한 곳은 뺐고, '영업 확인'은 영업 중으로 등록된 곳이에요.`
              : ""
          } 평점·영업시간 정보가 없으니 '후기 검색'으로 확인해 보세요.`
        : "식당은 카카오 로컬 검색 결과(지금 영업 중인 곳)를 취향 일치도와 역까지 거리로 골랐어요."}
      {area.times.some((t) => t.estimated) && " 이동시간 앞의 '약'은 역 간 거리로 계산한 추정치예요."}
    </p>
  );
}

export function FinalCard({ meeting }: { meeting: MeetingView }) {
  const area = meeting.area;
  const r = area?.restaurants.find((x) => x.id === meeting.final?.restaurantId);
  if (!area || !r) return null;
  return (
    <>
    <section className="relative overflow-hidden rounded-3xl bg-pine text-paper">
      <Tree light className="pointer-events-none absolute -bottom-3 right-1 h-32 w-24 opacity-90" />
      <div className="relative p-5 pr-28">
        <p className="inline-flex rounded-full bg-holly px-2.5 py-1 text-[11px] font-bold text-white">확정됐어요 🎉</p>
        <h2 className="mt-2 text-[26px] font-extrabold leading-tight tracking-[-0.03em]">{r.name}</h2>
        <p className="mt-2 text-sm text-paper/70">
          {formatWhen(meeting)} · {area.name}
        </p>
        {r.address && <p className="mt-0.5 text-sm text-paper/70">{r.address}</p>}
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <a href={r.url} target="_blank" rel="noreferrer" className="rounded-lg bg-paper px-3.5 py-2 font-medium text-ink">
            지도 보기
          </a>
          <a
            href={kakaoSearchUrl(`${area.station}역 ${r.name}`)}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-paper/30 px-3.5 py-2 font-medium"
          >
            카카오맵에서 예약·후기
          </a>
        </div>
      </div>
    </section>
    <Link
      href="/"
      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-white py-3 text-sm font-semibold text-pine transition hover:border-pine/40"
    >
      <span aria-hidden>＋</span> 새 모임 만들기
    </Link>
    </>
  );
}
