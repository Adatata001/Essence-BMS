export function Loader({ fullPage, label = 'Loading' }: { fullPage?: boolean; label?: string }) {
  return (
    <div className={fullPage ? 'loader loader-page' : 'loader'} role="status">
      <span className="loader-spinner" />
      <span>{label}...</span>
    </div>
  )
}
