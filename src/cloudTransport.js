// Both endpoints route to the same Supabase project. Keep the original body
// (including FormData) replayable without turning POSTs into upload streams.
export function routedFetch(primaryUrl, alternateUrl, fetcher = globalThis.fetch) {
  const primary = primaryUrl.replace(/\/$/, '');
  const alternate = alternateUrl.replace(/\/$/, '');
  let preferAlternate = false;
  return async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url ?? input.href;
    if (!url.startsWith(primary + '/')) return fetcher(input, init);
    const path = url.slice(primary.length);
    const first = preferAlternate ? alternate : primary;
    const second = preferAlternate ? primary : alternate;
    const timeout = path.startsWith('/storage/v1/object/') ? 60000 : 10000;
    const signal = init.signal ?? input.signal;
    const send = async base => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      const abort = () => controller.abort();
      signal?.throwIfAborted();
      signal?.addEventListener('abort', abort);
      try {
        const target = input instanceof Request ? new Request(base + path, input.clone()) : base + path;
        const response = await fetcher(target, { ...init, signal: controller.signal });
        if (response.headers.get('content-type')?.includes('text/html')) throw new TypeError('Unexpected HTML from API');
        return response;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    };
    if (primary === alternate) return send(first);
    try {
      const response = await send(first);
      if (![502, 503, 504, 522, 523, 524].includes(response.status)) return response;
    } catch (error) {
      if (signal?.aborted || !['TypeError', 'TimeoutError', 'AbortError'].includes(error.name)) throw error;
    }
    const response = await send(second);
    if (response.ok) preferAlternate = second === alternate;
    return response;
  };
}
