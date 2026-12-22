const DEFAULT_LOGO = '/essicon.png'

export function getBrandLogo(): string {
  return DEFAULT_LOGO
}

export function applyFavicon(): void {
  const link = document.getElementById('app-favicon') as HTMLLinkElement | null
  if (!link) return
  const logo = getBrandLogo()
  link.href = logo
  link.type = logo.startsWith('data:image/png')
    ? 'image/png'
    : logo.endsWith('.png')
      ? 'image/png'
    : logo.endsWith('.svg')
      ? 'image/svg+xml'
      : 'image/jpeg'
}
