/** Cancel the browser's default notification navigation before opening the SPA route. */
export function openNotificationRoute(event: Event, path: string, navigate: (path: string) => void, close: () => void): void {
  event.preventDefault();
  window.focus();
  navigate(path);
  close();
}
