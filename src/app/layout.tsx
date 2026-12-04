import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { BaubleIcon, Garland, Snowflake } from "@/components/xmas";
import "./globals.css";

export const metadata: Metadata = {
  title: "FunTogether · 공평한 중간지점 & 맛집",
  description: "친구들의 이동시간이 비슷한 만남 장소와 취향 맞는 식당을 추천하고, 링크로 투표해 정해요.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1f5c3f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full">
      <body className="min-h-full bg-paper text-ink">
        <div className="h-1.5 bg-[repeating-linear-gradient(135deg,#c8312f_0_14px,#fbf8f2_14px_22px,#1f5c3f_22px_36px,#fbf8f2_36px_44px)]" />
        <div className="mx-auto w-full max-w-xl px-5 pb-20">
          <Garland />
          <nav className="-mt-2 mb-8 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-1.5 text-[16px] font-extrabold tracking-[-0.03em] text-pine">
              <BaubleIcon size={22} />
              FunTogether
            </Link>
            <span className="flex items-center gap-1 text-xs font-medium text-muted">
              <Snowflake className="h-3.5 w-3.5 text-pine/60" />
              연말 모임 시즌
            </span>
          </nav>
          {children}
          <footer className="mt-16 border-t border-line pt-4 text-[11px] leading-relaxed text-faint">
            역·식당 위치 데이터 © OpenStreetMap contributors (ODbL). 이동시간은 별도 표시가 없으면 추정치예요.
          </footer>
        </div>
      </body>
    </html>
  );
}
