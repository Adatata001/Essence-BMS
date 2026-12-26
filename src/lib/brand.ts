const DEFAULT_LOGO = '/essicon.png'
const DEFAULT_FAVICON = '/favicon.png?v=uploaded'

export function getBrandLogo(): string {
  return DEFAULT_LOGO
}

export function applyFavicon(): void {
  const link = document.getElementById('app-favicon') as HTMLLinkElement | null
  if (!link) return
  const logo = DEFAULT_FAVICON
  const path = logo.split('?')[0]
  link.href = logo
  link.type = logo.startsWith('data:image/png') || path.endsWith('.png')
    ? 'image/png'
    : path.endsWith('.svg')
      ? 'image/svg+xml'
      : 'image/jpeg'
}
