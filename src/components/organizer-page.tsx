"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AreaCard,
  FinalCard,
  PageHeader,
  RestaurantCard,
  SourceNote,
  formatWhen,
  useMeeting,
} from "@/components/meeting";
import { Notice, Section, btn, inputCls } from "@/components/ui";

/** 총무 화면: 추천 지역·식당 확인 → 재추천/교체 → 투표 링크 공유 → 마감·확정. */
export default function OrganizerPage() {
  const { id } = useParams<{ id: string }>();
  const [key, setKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("k");
    const stored = localStorage.getItem(`ft-admin-${id}`);
    const k = fromUrl ?? stored;
    if (fromUrl) localStorage.setItem(`ft-admin-${id}`, fromUrl);
    // 브라우저 저장소에서 총무 키를 읽어 온다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKey(k);
    setReady(true);
  }, [id]);

  if (!ready) return null;
  return <Organizer id={id} adminKey={key} />;
}

const smallAction = "text-xs font-medium text-muted hover:text-holly disabled:opacity-40";

function Organizer({ id, adminKey }: { id: string; adminKey: string | null }) {
  const { meeting, tally, error, setError, apply } = useMeeting(id, adminKey);
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState(false);

  if (error && !meeting) return <Notice tone="error">{error}</Notice>;
  if (!meeting) return <p className="text-sm text-muted">불러오는 중…</p>;
  if (!meeting.isAdmin) {
    return (
      <Notice tone="error">
        총무 링크가 아니에요. 투표하려면{" "}
        <Link className="underline" href={`/v/${id}`}>
          투표 페이지
        </Link>
        로 가 주세요.
      </Notice>
    );
  }

  const voteUrl = typeof window !== "undefined" ? `${window.location.origin}/v/${id}` : `/v/${id}`;
  const voters = Object.keys(meeting.votes).length;
  const area = meeting.area;
  const top = Math.max(0, ...Object.values(tally));

  async function act(action: string, extra: Record<string, string | undefined> = {}) {
    setBusy(action + (extra.restaurantId ?? ""));
    setError("");
    const res = await fetch(`/api/meetings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ k: adminKey, action, ...extra }),
    });
    const body = await res.json();
    if (res.ok) apply(body);
    else setError(body.error ?? "실패했어요.");
    setBusy("");
  }

  async function share() {
    const text = `${meeting!.title} (${formatWhen(meeting!)}) ${area?.name ?? ""} 식당 투표해 줘!`;
    if (navigator.share) {
      try {
        await navigator.share({ title: meeting!.title, text, url: voteUrl });
        return;
      } catch {
        // 공유 창을 닫으면 복사로 넘어간다.
      }
    }
    await navigator.clipboard.writeText(`${text}\n${voteUrl}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="총무 화면" meeting={meeting} />

      {meeting.status === "closed" && (
        <>
          <FinalCard meeting={meeting} />
          <button type="button" onClick={() => act("reopen")} disabled={!!busy} className={btn.link}>
            투표 다시 열기
          </button>
        </>
      )}

      {!area && <Notice tone="error">조건에 맞는 지역을 찾지 못했어요. 새 모임을 만들어 조건을 줄여 보세요.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {area && (
        <AreaCard
          area={area}
          meeting={meeting}
          action={
            meeting.status === "draft" ? (
              <button type="button" onClick={() => act("rerollArea")} disabled={!!busy} className={`${btn.ghost} shrink-0`}>
                {busy === "rerollArea" ? "찾는 중…" : "↻ 다른 지역"}
              </button>
            ) : undefined
          }
        />
      )}

      {area && meeting.status === "draft" && (
        <Notice>
          이동시간이 가장 고른 지역을 골랐어요. 지역이 마음에 들지 않으면 &lsquo;다른 지역&rsquo;을, 식당이 별로면 식당마다
          &lsquo;교체&rsquo;를 눌러 주세요. 준비되면 아래에서 투표 링크를 만들어요.
        </Notice>
      )}

      {area && (
        <section className="pt-2">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-bold tracking-[-0.02em]">투표할 식당 {area.restaurants.length}곳</h2>
            {meeting.status !== "draft" && (
              <span className="text-sm text-muted">
                {voters}/{meeting.friends.length}명 참여
              </span>
            )}
          </div>
          <ul className="space-y-3">
            {area.restaurants.map((r, i) => (
              <RestaurantCard
                key={r.id}
                r={r}
                index={i}
                area={area}
                votes={meeting.status === "draft" ? undefined : (tally[r.id] ?? 0)}
                total={voters}
                winner={meeting.status !== "draft" && top > 0 && (tally[r.id] ?? 0) === top}
                selected={meeting.final?.restaurantId === r.id}
                action={
                  meeting.status === "draft" ? (
                    <button
                      type="button"
                      onClick={() => act("swapRestaurant", { restaurantId: r.id })}
                      disabled={!!busy}
                      className={smallAction}
                    >
                      {busy === "swapRestaurant" + r.id ? "바꾸는 중…" : "↻ 교체"}
                    </button>
                  ) : meeting.status === "voting" ? (
                    <button
                      type="button"
                      onClick={() => act("close", { restaurantId: r.id })}
                      disabled={!!busy}
                      className={smallAction}
                    >
                      여기로 확정
                    </button>
                  ) : undefined
                }
              />
            ))}
          </ul>
          <div className="mt-3">
            <SourceNote area={area} />
          </div>
        </section>
      )}

      {area && meeting.status === "draft" && (
        <div className="sticky bottom-4 pt-2">
          <button
            type="button"
            onClick={() => act("startVote")}
            disabled={!!busy}
            className={`${btn.primary} w-full py-3.5 shadow-[0_10px_30px_rgba(31,30,29,0.18)]`}
          >
            {busy === "startVote" ? "여는 중…" : "이 후보로 투표 링크 만들기 →"}
          </button>
        </div>
      )}

      {meeting.status === "voting" && (
        <Section
          title="친구들에게 링크 보내기"
          hint="단톡방에 보내 주세요. 친구들은 로그인 없이 자기 이름을 골라 식당 1곳에 투표해요."
        >
          <div className="flex gap-2">
            <input readOnly value={voteUrl} aria-label="투표 링크" className={`${inputCls} min-w-0 flex-1 bg-paper text-sm`} />
            <button type="button" onClick={share} className={`${btn.accent} shrink-0 px-5 py-2.5 text-sm`}>
              {copied ? "복사됨" : "공유"}
            </button>
          </div>
          <ul className="mt-4 flex flex-wrap gap-1.5 text-xs">
            {meeting.friends.map((f) => (
              <li
                key={f.id}
                className={`rounded-full border px-2.5 py-1 ${
                  meeting.votes[f.id] ? "border-pine/30 bg-pine-soft text-pine" : "border-line text-faint"
                }`}
              >
                {f.name} {meeting.votes[f.id] ? "✓" : ""}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => act("close")}
            disabled={!!busy || voters === 0}
            className={`${btn.primary} mt-4 w-full`}
          >
            {busy === "close" ? "확정 중…" : "투표 마감하고 1위로 확정"}
          </button>
          <p className="mt-2 text-xs text-faint">동률이면 식당 카드의 &lsquo;여기로 확정&rsquo;으로 직접 골라 주세요.</p>
        </Section>
      )}
    </div>
  );
}
