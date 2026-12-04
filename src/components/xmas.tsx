// 크리스마스 장식(직접 그린 SVG). 장식일 뿐이라 화면 낭독기에서는 숨긴다.

const RED = "#c8312f";
const RED_DEEP = "#a32421";
const GREEN = "#1f5c3f";
const GREEN_LIGHT = "#2f7a55";
const GOLD = "#d9a441";

/** 방울 하나: 금색 고리 + 몸통 + 하이라이트 */
function Ball({ cx, cy, r, color, string = 0, sway = false }: { cx: number; cy: number; r: number; color: string; string?: number; sway?: boolean }) {
  return (
    <g className={sway ? "sway" : undefined}>
      {string > 0 && <line x1={cx} y1={cy - r - string} x2={cx} y2={cy - r} stroke="#b9a98a" strokeWidth="1" />}
      <rect x={cx - r * 0.32} y={cy - r - r * 0.32} width={r * 0.64} height={r * 0.38} rx={r * 0.1} fill={GOLD} />
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <path d={`M${cx - r} ${cy} Q${cx} ${cy + r * 0.35} ${cx + r} ${cy}`} fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth={r * 0.14} />
      <circle cx={cx - r * 0.38} cy={cy - r * 0.38} r={r * 0.22} fill="#fff" fillOpacity="0.55" />
    </g>
  );
}

/** 로고용 작은 방울 */
export function BaubleIcon({ size = 24 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24">
      <Ball cx={12} cy={14} r={8} color={RED} />
      <path d="M12 2.5c1.6 0 2.6 1 2.6 2.1" fill="none" stroke={GOLD} strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** 페이지 맨 위에 걸리는 가랜드: 늘어진 줄 + 흔들리는 방울 */
export function Garland() {
  const balls = [
    { x: 40, y: 34, c: RED },
    { x: 115, y: 44, c: GOLD },
    { x: 190, y: 48, c: GREEN_LIGHT },
    { x: 265, y: 46, c: RED },
    { x: 340, y: 46, c: GOLD },
    { x: 415, y: 48, c: GREEN_LIGHT },
    { x: 490, y: 44, c: RED },
    { x: 565, y: 34, c: GOLD },
  ];
  return (
    <svg aria-hidden viewBox="0 0 600 70" className="pointer-events-none block h-auto w-full">
      <path d="M0 6 Q150 40 300 34 T600 6" fill="none" stroke={GREEN} strokeWidth="5" strokeLinecap="round" />
      <path d="M0 6 Q150 40 300 34 T600 6" fill="none" stroke={GREEN_LIGHT} strokeWidth="2" strokeDasharray="2 7" strokeLinecap="round" />
      {balls.map((b, i) => (
        <Ball key={i} cx={b.x} cy={b.y + 12} r={i % 2 ? 7 : 9} color={b.c} string={10} sway />
      ))}
    </svg>
  );
}

/** 별이 달린 트리: 전구가 은은하게 반짝인다 */
export function Tree({ className = "", light = false }: { className?: string; light?: boolean }) {
  const body = light ? "#4a9d70" : GREEN;
  const shade = light ? "#6cbf8f" : GREEN_LIGHT;
  const lights = [
    { x: 52, y: 58, c: GOLD, k: "twinkle" },
    { x: 70, y: 66, c: "#fff3c4", k: "twinkle-2" },
    { x: 44, y: 86, c: "#fff3c4", k: "twinkle-3" },
    { x: 78, y: 96, c: GOLD, k: "twinkle" },
    { x: 36, y: 118, c: GOLD, k: "twinkle-2" },
    { x: 62, y: 124, c: "#fff3c4", k: "twinkle-3" },
    { x: 88, y: 116, c: "#fff3c4", k: "twinkle" },
  ];
  return (
    <svg aria-hidden viewBox="0 0 120 160" className={className}>
      <ellipse cx="60" cy="152" rx="44" ry="5" fill={light ? "#000" : GREEN} fillOpacity="0.12" />
      <rect x="53" y="132" width="14" height="18" rx="2" fill="#7a4b2a" />
      <path d="M60 22 L92 64 H78 L104 100 H86 L114 136 H6 L34 100 H16 L42 64 H28 Z" fill={body} />
      <path d="M60 22 L92 64 H78 L104 100 H86 L114 136 H60 Z" fill={shade} fillOpacity="0.55" />
      <path d="M36 70 Q62 82 86 66 M28 106 Q62 120 96 102" fill="none" stroke={GOLD} strokeWidth="2" strokeLinecap="round" strokeOpacity="0.8" />
      {lights.map((l, i) => (
        <circle key={i} className={l.k} cx={l.x} cy={l.y} r="2.6" fill={l.c} />
      ))}
      <Ball cx={46} cy={96} r={5.5} color={RED} />
      <Ball cx={74} cy={80} r={4.5} color={GOLD} />
      <Ball cx={82} cy={126} r={5.5} color={RED} />
      <Ball cx={50} cy={128} r={4.5} color={RED_DEEP} />
      <path
        className="twinkle-2"
        d="M60 6 L63.5 15 L73 15.5 L65.6 21.4 L68.2 30.6 L60 25.3 L51.8 30.6 L54.4 21.4 L47 15.5 L56.5 15 Z"
        fill={GOLD}
      />
    </svg>
  );
}

/** 선물 상자 */
export function Gift({ className = "", color = RED }: { className?: string; color?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 40 40" className={className}>
      <rect x="5" y="15" width="30" height="21" rx="2" fill={color} />
      <rect x="3" y="10" width="34" height="8" rx="2" fill={color} />
      <rect x="17.5" y="10" width="5" height="26" fill={GOLD} />
      <path d="M20 10 C14 2 8 6 12 10 M20 10 C26 2 32 6 28 10" fill="none" stroke={GOLD} strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** 작은 눈송이 */
export function Snowflake({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.5 3.8L12 6l2.5-2.2M9.5 20.2L12 18l2.5 2.2" />
    </svg>
  );
}
