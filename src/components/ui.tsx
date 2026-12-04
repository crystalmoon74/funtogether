"use client";

import { useId, useMemo, useState } from "react";
import { LINE_COLOR, LINE_ORDER, searchStations, stationLabel, stationsOnLine, type Station } from "@/lib/stations";
import type { Area, Friend, Origin } from "@/lib/types";

export const btn = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-pine px-4 py-3 text-[15px] font-semibold text-paper transition hover:bg-pine-deep disabled:opacity-40",
  accent:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-holly px-4 py-3 text-[15px] font-semibold text-white transition hover:bg-holly-deep disabled:opacity-40",
  ghost:
    "inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-medium text-ink transition hover:border-faint disabled:opacity-40",
  link: "text-sm font-medium text-muted underline decoration-line underline-offset-4 hover:text-ink",
};

export const inputCls =
  "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none transition placeholder:text-faint focus:border-pine/40 focus:ring-4 focus:ring-ink/5";

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-white p-5 ${className}`}>{children}</section>;
}

export function Section({
  step,
  title,
  hint,
  children,
}: {
  step?: string;
  title: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-baseline gap-2.5">
        {step && <span className="rounded-full bg-holly-soft px-2 py-0.5 text-[11px] font-bold text-holly">{step}</span>}
        <h2 className="text-lg font-bold tracking-[-0.02em]">{title}</h2>
      </div>
      {hint && <div className="mt-1 text-sm leading-relaxed text-muted">{hint}</div>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

export function Chips({
  options,
  value,
  onChange,
  single,
}: {
  options: readonly string[];
  value: string[];
  onChange: (v: string[]) => void;
  single?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(single ? [o] : on ? value.filter((x) => x !== o) : [...value, o])}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition ${
              on ? "border-pine bg-pine text-paper" : "border-line bg-white text-ink/80 hover:border-faint"
            }`}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

const SHORT: Record<string, string> = {
  경의중앙선: "경의", 수인분당선: "수인", 신분당선: "신분", 공항철도: "공항", 경춘선: "경춘",
  우이신설선: "우이", 신림선: "신림", 서해선: "서해", 김포골드라인: "김포", "GTX-A": "A",
};

export function LineBadge({ line }: { line: string }) {
  const n = line.match(/^(\d)호선$/)?.[1];
  return (
    <span
      title={line}
      className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none text-white ${
        n ? "" : "tracking-tight"
      }`}
      style={{ backgroundColor: LINE_COLOR[line] ?? "#888" }}
    >
      {n ?? SHORT[line] ?? line}
    </span>
  );
}

export function StationName({ name, lines }: { name: string; lines: string[] }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span>{stationLabel(name)}</span>
      <span className="inline-flex gap-0.5">
        {lines.map((l) => (
          <LineBadge key={l} line={l} />
        ))}
      </span>
    </span>
  );
}

export const toOrigin = (s: Station): Origin => ({
  station: s.name,
  name: stationLabel(s.name),
  lines: s.lines,
  lat: s.lat,
  lng: s.lng,
});

/** 출발역 선택: 이름·초성 검색 또는 노선에서 고르기. 목록에 있는 역만 고를 수 있다. */
export function StationPicker({
  value,
  onPick,
  label,
}: {
  value: Origin | null;
  onPick: (o: Origin | null) => void;
  label: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [line, setLine] = useState<string | null>(null);
  const results = useMemo(() => searchStations(q, 8), [q]);
  const listId = useId();

  const pick = (s: Station) => {
    onPick(toOrigin(s));
    setQ("");
    setOpen(false);
    setLine(null);
  };

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-pine/30 bg-pine-soft px-3.5 py-2.5 text-[15px]">
        <StationName name={value.station} lines={value.lines} />
        <button type="button" onClick={() => onPick(null)} className="text-xs font-medium text-muted hover:text-ink">
          변경
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="flex gap-1.5">
        <input
          value={q}
          role="combobox"
          aria-controls={listId}
          aria-expanded={open && results.length > 0}
          aria-label={label}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!results.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(results[active]);
            }
          }}
          placeholder="출발역 검색 (예: 거여, ㄷㅊ)"
          className={inputCls}
        />
        <button
          type="button"
          onClick={() => setLine((l) => (l ? null : "5호선"))}
          aria-expanded={!!line}
          className="shrink-0 rounded-xl border border-line bg-white px-3 text-xs font-medium text-muted hover:text-ink"
        >
          노선별
        </button>
      </div>

      {open && q && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1.5 max-h-72 w-full overflow-auto rounded-xl border border-line bg-white p-1 shadow-[0_8px_30px_rgba(31,30,29,0.08)]"
        >
          {results.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted">
              서울 지하철역 중에 &lsquo;{q}&rsquo;이(가) 없어요. 가장 가까운 역을 골라 주세요.
            </li>
          ) : (
            results.map((s, i) => (
              <li key={s.name} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                    i === active ? "bg-sand" : "hover:bg-sand/60"
                  }`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(s)}
                >
                  <StationName name={s.name} lines={s.lines} />
                  {s.alt.length > 0 && <span className="text-xs text-faint">{s.alt.join(", ")}</span>}
                </button>
              </li>
            ))
          )}
        </ul>
      )}

      {line && (
        <div className="mt-2 rounded-xl border border-line bg-paper p-3">
          <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-2">
            {LINE_ORDER.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLine(l)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-xs ${
                  l === line ? "border-pine bg-white" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <LineBadge line={l} />
                {/^\d/.test(l) ? "" : l}
              </button>
            ))}
          </div>
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
            {stationsOnLine(line).map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => pick(s)}
                className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs hover:border-pine"
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** 친구 각자의 소요시간 막대(PRD F6). */
export function TimeBars({ area, friends, highlight }: { area: Area; friends: Friend[]; highlight?: string }) {
  const sorted = [...area.times].sort((a, b) => b.minutes - a.minutes);
  const scale = Math.max(30, ...area.times.map((t) => t.minutes));
  return (
    <ul className="space-y-2">
      {sorted.map((t) => {
        const f = friends.find((x) => x.id === t.friendId);
        const me = highlight === t.friendId;
        return (
          <li key={t.friendId} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-sm">
            <span className={`truncate ${me ? "font-semibold text-holly" : "text-ink/80"}`}>
              {f?.name ?? "?"}
              <span className="ml-1 text-xs text-faint">{f?.origin.station}</span>
            </span>
            <div className="h-1.5 rounded-full bg-sand">
              <div
                className={`h-1.5 rounded-full ${me ? "bg-holly" : "bg-pine/70"}`}
                style={{ width: `${Math.max(6, (t.minutes / scale) * 100)}%` }}
              />
            </div>
            <span className={`whitespace-nowrap text-right tabular-nums ${me ? "font-semibold" : "text-ink/80"}`}>
              {t.estimated ? "약 " : ""}
              {t.minutes}분
              {t.transfers ? <span className="ml-1 text-xs text-faint">환승 {t.transfers}</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "error" }) {
  return (
    <p
      role={tone === "error" ? "alert" : undefined}
      className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${
        tone === "error" ? "border-holly/30 bg-holly-soft text-holly-deep" : "border-line bg-sand/60 text-ink/80"
      }`}
    >
      {children}
    </p>
  );
}
