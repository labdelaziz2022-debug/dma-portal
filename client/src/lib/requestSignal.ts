/** Combine query cancellation and a request deadline; always dispose in finally. */
export function requestSignal(timeoutMs: number, external?: AbortSignal): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort(external?.reason);
  if (external?.aborted) abort(); else external?.addEventListener('abort', abort, { once:true });
  const timer = setTimeout(() => controller.abort(new DOMException('The API request timed out.', 'TimeoutError')), timeoutMs);
  return { signal:controller.signal, dispose:() => { clearTimeout(timer);external?.removeEventListener('abort',abort); } };
}
