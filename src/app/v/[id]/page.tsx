import { Suspense } from "react";
import VotePage from "@/components/vote-page";

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-stone-500">불러오는 중…</p>}>
      <VotePage />
    </Suspense>
  );
}
