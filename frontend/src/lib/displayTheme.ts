export function setPortalTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function readPortalTheme() {
  try { return localStorage.getItem('dma.ui.theme') === 'dark'; }
  catch { return false; }
}
