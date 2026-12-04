"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { Chips, Notice, Section, StationPicker, btn, inputCls } from "@/components/ui";
import { Gift, Snowflake, Tree } from "@/components/xmas";
import { CUISINE_OPTIONS, DRINK_OPTIONS, MOOD_OPTIONS } from "@/lib/options";
import type { Budget, Origin } from "@/lib/types";

type Row = { key: number; name: string; origin: Origin | null; noAlcohol: boolean; dislikes: string };

const BUDGET_LABEL: Record<Budget, string> = {
  any: "상관없음", "~2": "~2만", "2~4": "2~4만", "4~6": "4~6만", "6~": "6만+",
};

// iOS Safari의 날짜·시간 칸은 고유 최소 폭이 있어 칸을 넘친다: 폭을 칸에 맞추고 기본 모양을 끈다.
const dateCls = "block min-w-0 appearance-none h-[46px] text-left [&::-webkit-date-and-time-value]:text-left";

let seq = 0;
const emptyRow = (): Row => ({ key: ++seq, name: "", origin: null, noAlcohol: false, dislikes: "" });

export default function CreatePage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(""); // 비우면 서버가 다가오는 토요일로 채운다
  const [time, setTime] = useState("19:00");
  const [rows, setRows] = useState<Row[]>(() => [emptyRow(), emptyRow(), emptyRow()]);
  const [moods, setMoods] = useState<string[]>([]);
  const [drinks, setDrinks] = useState<string[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [budget, setBudget] = useState<Budget>("any");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const filled = rows.filter((r) => r.name.trim() || r.origin);
  const dirty =
    !!title || !!date || time !== "19:00" || rows.length !== 3 ||
    rows.some((r) => r.name || r.origin || r.noAlcohol || r.dislikes) ||
    moods.length + drinks.length + cuisines.length > 0 || budget !== "any";

  /** 입력한 내용을 모두 지우고 첫 화면 상태로 되돌린다. 새 줄 key로 역 검색 칸도 새로 그린다. */
  function reset() {
    if (!window.confirm("입력한 내용을 모두 지우고 처음부터 다시 할까요?")) return;
    clearForm();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function clearForm() {
    setTitle("");
    setDate("");
    setTime("19:00");
    setRows([emptyRow(), emptyRow(), emptyRow()]);
    setMoods([]);
    setDrinks([]);
    setCuisines([]);
    setBudget("any");
    setError("");
  }
  // 이 Next.js는 다른 화면으로 갈 때 이 페이지를 지우지 않고 숨겨 둔다(Activity, cacheComponents).
  // 그래서 '추천받기' 뒤 돌아오면 '이동시간 계산 중…'이 그대로 남아 있었다. 숨겨질 때 진행 상태를 풀고,
  // 모임을 이미 만들었으면 다음 모임을 위해 입력도 비운다.
  const created = useRef(false);
  useLayoutEffect(() => {
    return () => {
      setBusy(false);
      if (created.current) {
        created.current = false;
        clearForm();
      }
    };
  }, []);

  const ready = filled.length >= 2 && filled.every((r) => r.name.trim() && r.origin);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!ready) {
      setError("이름과 출발역을 모두 고른 친구가 2명 이상 필요해요.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          date,
          time,
          friends: filled.map((r) => ({
            name: r.name,
            station: r.origin!.station,
            noAlcohol: r.noAlcohol,
            dislikes: r.dislikes.split(/[,\s]+/).filter(Boolean),
          })),
          prefs: { moods, drinks, cuisines, budget },
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "추천에 실패했어요.");
      localStorage.setItem(`ft-admin-${body.id}`, body.adminToken);
      created.current = true;
      router.push(`/m/${body.id}?k=${body.adminToken}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "추천에 실패했어요.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <header className="mb-8">
        <div className="relative overflow-hidden rounded-3xl bg-pine px-6 pb-6 pt-7 text-paper">
          <Tree light className="pointer-events-none absolute -bottom-2 right-1 h-28 w-20 sm:right-6 sm:h-40 sm:w-32" />
          <Gift className="pointer-events-none absolute bottom-2 right-36 hidden h-9 w-9 sm:block" color="#c8312f" />
          <Snowflake className="absolute left-[58%] top-5 h-4 w-4 text-paper/30" />
          <Snowflake className="absolute left-[46%] top-16 h-3 w-3 text-paper/20" />
          <p className="inline-flex items-center gap-1.5 rounded-full bg-holly px-2.5 py-1 text-[11px] font-bold tracking-wide text-white">
            🎄 연말 모임, 어디서 볼까?
          </p>
          <h1 className="relative mt-4 max-w-[20rem] text-[28px] font-extrabold leading-[1.22] tracking-[-0.04em] sm:max-w-none">
            모두에게 비슷하게 걸리는
            <br />
            <span className="text-gold">한 곳</span>에서 만나요
          </h1>
          <p className="relative mt-3 max-w-[19rem] pr-16 text-[14px] leading-relaxed text-paper/80 sm:pr-0">
            출발역과 취향만 넣으면 이동시간이 가장 고른 지역 한 곳과 그 동네 식당 4곳을 골라 드려요.
          </p>
        </div>
        <ol className="mt-3 grid grid-cols-3 gap-2 text-center text-xs text-muted">
          {["출발역·취향 입력", "지역·식당 추천", "링크로 식당 투표"].map((t, i) => (
            <li key={t} className="rounded-xl border border-line bg-white px-2 py-2.5">
              <span className={`mx-auto mb-1 grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white ${["bg-holly", "bg-pine", "bg-gold"][i]}`}>
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>
      </header>

      <Section step="01" title="모임">
        <div className="grid gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="모임 이름 (예: 대학 동기 송년회)"
            className={inputCls}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-medium text-muted">날짜</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} ${dateCls}`} />
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-medium text-muted">시간</span>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${inputCls} ${dateCls}`} />
            </label>
          </div>
          <p className="text-xs text-faint">날짜를 비워 두면 다가오는 토요일로 잡아요.</p>
        </div>
      </Section>

      <Section
        step="02"
        title="친구와 출발역"
        hint={
          <>
            본인을 포함해 2~12명. 출발지는 <b className="font-medium text-ink">서울 지하철역 307곳</b> 중에서 골라요
            (1~9호선, 경의중앙, 수인분당, 신분당, 공항철도, 경춘, 우이신설, 신림선 등). 집이 역에서 멀다면 평소 타는 역을 고르면 돼요.
            이름 일부나 초성(ㄱㅇ → 거여)으로 찾거나 &lsquo;노선별&rsquo;에서 고를 수 있어요.
          </>
        }
      >
        <ul className="space-y-3">
          {rows.map((r, i) => (
            <li key={r.key} className="rounded-xl border border-line bg-paper p-3">
              <div className="flex items-center gap-2">
                <input
                  value={r.name}
                  onChange={(e) => update(r.key, { name: e.target.value })}
                  placeholder={`친구 ${i + 1}`}
                  aria-label={`친구 ${i + 1} 이름`}
                  className={`${inputCls} !w-28 shrink-0`}
                />
                <span className="text-xs text-faint">출발</span>
                {rows.length > 2 && (
                  <button
                    type="button"
                    aria-label={`친구 ${i + 1} 삭제`}
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                    className="ml-auto px-1 text-faint hover:text-ink"
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="mt-2">
                <StationPicker
                  label={`친구 ${i + 1} 출발역`}
                  value={r.origin}
                  onPick={(o) => update(r.key, { origin: o })}
                />
              </div>
              <div className="mt-2 flex items-center gap-3 text-sm">
                <label className="flex shrink-0 items-center gap-1.5 text-muted">
                  <input type="checkbox" checked={r.noAlcohol} onChange={(e) => update(r.key, { noAlcohol: e.target.checked })} />
                  술 안 마심
                </label>
                <input
                  value={r.dislikes}
                  onChange={(e) => update(r.key, { dislikes: e.target.value })}
                  placeholder="못 먹는 음식 (예: 회, 곱창)"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm outline-none placeholder:text-faint focus:border-pine/40"
                />
              </div>
            </li>
          ))}
        </ul>
        {rows.length < 12 && (
          <button
            type="button"
            onClick={() => setRows((rs) => [...rs, emptyRow()])}
            className="mt-3 w-full rounded-xl border border-dashed border-line py-2.5 text-sm text-muted hover:border-faint hover:text-ink"
          >
            + 친구 추가
          </button>
        )}
      </Section>

      <Section step="03" title="모임 취향" hint="고르지 않은 항목은 '상관없음'으로 봐요. 식당 4곳을 고를 때 반영돼요.">
        <div className="space-y-5">
          {[
            ["분위기", MOOD_OPTIONS, moods, setMoods],
            ["주종", DRINK_OPTIONS, drinks, setDrinks],
            ["음식 종류", CUISINE_OPTIONS, cuisines, setCuisines],
          ].map(([label, opts, val, set]) => (
            <div key={label as string}>
              <p className="mb-2 text-[13px] font-medium text-muted">{label as string}</p>
              <Chips
                options={opts as readonly string[]}
                value={val as string[]}
                onChange={set as (v: string[]) => void}
              />
            </div>
          ))}
          <div>
            <p className="mb-2 text-[13px] font-medium text-muted">1인 예산</p>
            <Chips
              options={Object.values(BUDGET_LABEL)}
              value={[BUDGET_LABEL[budget]]}
              single
              onChange={([label]) =>
                setBudget((Object.keys(BUDGET_LABEL) as Budget[]).find((k) => BUDGET_LABEL[k] === label) ?? "any")
              }
            />
          </div>
        </div>
      </Section>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="sticky bottom-4 flex gap-2 pt-2">
        {dirty && (
          <button
            type="button"
            onClick={reset}
            disabled={busy}
            className={`${btn.ghost} shrink-0 py-3.5 shadow-[0_10px_30px_rgba(31,30,29,0.12)]`}
          >
            <span aria-hidden>↺</span> 처음부터
          </button>
        )}
        <button type="submit" disabled={busy} className={`${btn.primary} min-w-0 flex-1 py-3.5 shadow-[0_10px_30px_rgba(31,30,29,0.18)]`}>
          {busy ? "이동시간 계산 중…" : "만남 지역 추천받기"}
          {!busy && <span aria-hidden>→</span>}
        </button>
      </div>
    </form>
  );
}
