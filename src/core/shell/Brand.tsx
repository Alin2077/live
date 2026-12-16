/**
 * 品牌标识：几何单线变体字标 LIVE + 脉冲徽标。
 *
 * 设计语言：统一 2.7 宽的单线笔画、方角端点，字母间距均等；
 * 「I」上方的点是一颗 live 指示灯（呼吸动效），徽标里 L 的底横长出一
 * 条上升的脉搏折线，把 Live / 生活 / 心跳三个意思收在同一组线条里。
 * 取色全部走 CSS 变量，自动适配明暗主题。
 */
export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg className={`brand-mark-svg ${className}`} viewBox="0 0 38 38" fill="none" aria-hidden="true">
      <path
        d="M11 8 V27 H20"
        stroke="currentColor" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter"
      />
      <path
        d="M20 27 L23.5 21 L26.5 24 L30 14"
        stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
        opacity=".92"
      />
    </svg>
  )
}

export function BrandWordmark({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`brand-wordmark ${className}`}
      viewBox="0 0 68 20"
      fill="none"
      role="img"
      aria-label="LIVE"
    >
      <g stroke="currentColor" strokeWidth="2.7" strokeLinecap="square" strokeLinejoin="miter">
        <path d="M2 2 V18 H14" />
        <path d="M22 7 V18" />
        <path d="M30 2 L36 18 L42 2" />
        <path d="M62 2 H50 V18 H62 M50 10 H59" />
      </g>
      <circle className="brand-dot" cx="22" cy="3" r="2.1" fill="var(--accent)" />
    </svg>
  )
}
