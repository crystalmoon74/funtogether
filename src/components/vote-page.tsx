"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AreaCard, FinalCard, PageHeader, RestaurantCard, SourceNote, useMeeting } from "@/components/meeting";
import { Card, Notice, btn } from "@/components/ui";

/** 친구 화면: 이름을 고르고 식당 1곳에 투표한다. 로그인·입력 없음. */
export default function VotePage() {
  const { id } = useParams<{ id: string }>();
  const { meeting, tally, error, setError, apply } = useMeeting(id, null);
  const [me, setMe] = useState("");
  const [pick, setPick] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    // 이 기기에서 전에 고른 이름을 기억한다.
    const stored = localStorage.getItem(`ft-me-${id}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored) setMe(stored);
  }, [id]);

  useEffect(() => {
    if (!meeting || !me) return;
    // 이미 투표했다면 내 선택을 다시 보여 준다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPick(meeting.votes[me]?.restaurantId);
  }, [meeting?.id, me]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !meeting) return <Notice tone="error">{error}</Notice>;
  if (!meeting) return <p className="text-sm text-muted">불러오는 중…</p>;

  const area = meeting.area;
  const voted = me && meeting.votes[me];
  const voters = Object.keys(meeting.votes).length;
  const top = Math.max(0, ...Object.values(tally));

  async function submit() {
    if (!me || !pick) return;
    setBusy(true);
    setError("");
    const res = await fetch(`/api/meetings/${id}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendId: me, restaurantId: pick }),
    });
    const body = await res.json();
    if (res.ok) {
      apply(body);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } else setError(body.error ?? "투표에 실패했어요.");
    setBusy(false);
  }

  const label = !me
    ? "먼저 이름을 골라 주세요"
    : !pick
      ? "식당을 하나 골라 주세요"
      : busy
        ? "저장 중…"
        : saved
          ? "투표했어요 ✓"
          : voted
            ? "투표 바꾸기"
            : "이 식당에 투표하기";

  return (
    <div className="space-y-4 pb-24">
      <PageHeader eyebrow="식당 투표" meeting={meeting} />

      {meeting.status === "closed" && <FinalCard meeting={meeting} />}
      {meeting.status === "draft" && <Notice>총무가 아직 투표를 열지 않았어요. 잠시 후 다시 열어 주세요.</Notice>}

      {meeting.status !== "draft" && area && (
        <>
          <Card>
            <label htmlFor="me" className="text-lg font-bold tracking-[-0.02em]">
              누구세요?
            </label>
            <select
              id="me"
              value={me}
              onChange={(e) => {
                setMe(e.target.value);
                localStorage.setItem(`ft-me-${id}`, e.target.value);
              }}
              className="mt-3 w-full rounded-xl border border-line bg-white px-3.5 py-3 text-[15px] outline-none focus:border-pine/40"
            >
              <option value="">이름을 골라 주세요</option>
              {meeting.friends.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {f.origin.name} 출발{meeting.votes[f.id] ? " · 투표함" : ""}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-faint">출발역이 다르면 총무에게 알려 주세요. 아래 막대에서 내 이동시간이 강조돼요.</p>
          </Card>

          <AreaCard area={area} meeting={meeting} highlight={me || undefined} />

          {error && <Notice tone="error">{error}</Notice>}

          <section className="pt-2">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-bold tracking-[-0.02em]">어디서 먹을까요?</h2>
              <span className="text-sm text-muted">
                {voters}/{meeting.friends.length}명 참여
              </span>
            </div>
            <ul className="space-y-3">
              {area.restaurants.map((r, i) => (
                <RestaurantCard
                  key={r.id}
                  r={r}
                  index={i}
                  area={area}
                  votes={tally[r.id] ?? 0}
                  total={voters}
                  winner={top > 0 && (tally[r.id] ?? 0) === top}
                  selected={meeting.status === "closed" ? meeting.final?.restaurantId === r.id : pick === r.id}
                  onSelect={meeting.status === "voting" ? () => setPick(r.id) : undefined}
                />
              ))}
            </ul>
            <div className="mt-3">
              <SourceNote area={area} />
            </div>
          </section>

          {meeting.status === "voting" && (
            <div className="fixed inset-x-0 bottom-0 border-t border-line bg-paper/90 p-3 backdrop-blur">
              <div className="mx-auto max-w-xl px-2">
                <button type="button" onClick={submit} disabled={!me || !pick || busy} className={`${btn.primary} w-full py-3.5`}>
                  {label}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
