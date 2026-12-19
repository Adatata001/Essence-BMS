const LOGO_KEY = 'essence-brand-logo'
const DEFAULT_LOGO = '/essicon.png'

export function getBrandLogo(): string {
  return localStorage.getItem(LOGO_KEY) || DEFAULT_LOGO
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

export function saveBrandLogo(dataUrl: string): void {
  localStorage.setItem(LOGO_KEY, dataUrl)
  applyFavicon()
  window.dispatchEvent(new Event('brand-logo-updated'))
}

export function clearBrandLogo(): void {
  localStorage.removeItem(LOGO_KEY)
  applyFavicon()
  window.dispatchEvent(new Event('brand-logo-updated'))
}
