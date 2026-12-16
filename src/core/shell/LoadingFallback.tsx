/** 按需加载页面时的统一占位 */
export function LoadingFallback() {
  return (
    <div className="loading-fallback" role="status" aria-live="polite">
      <span className="loading-spinner" />
      正在加载…
    </div>
  )
}
