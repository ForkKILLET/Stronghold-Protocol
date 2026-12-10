// Dynamic transport for same-origin public resources. The manifest and cache keys
// remain on the game origin: a WAN address change is not an asset version change.
import { RESOURCE_DISCOVERY_URL } from '../asset-cdn.js';

const DISCOVERY_TTL = 60_000;
const FAILURE_TTL = 5_000;

/** @param {{ discoveryUrl?: string, fetcher?: typeof fetch, now?: () => number, origin?: string }} [options] */
export function createResourceDirect({ discoveryUrl = RESOURCE_DISCOVERY_URL, fetcher = globalThis.fetch?.bind(globalThis),
  now = Date.now, origin = globalThis.location?.origin } = {}) {
  let base = '', expires = 0, pending = null;
  async function discover() {
    if (!discoveryUrl || !origin) return '';
    if (pending) return pending;
    if (now() < expires) return base;
    pending = (async () => {
      try {
        const res = await fetcher(discoveryUrl, { credentials: 'omit', cache: 'no-store',
          redirect: 'error', signal: AbortSignal.timeout(5000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const info = await res.json();
        const url = new URL(info.baseUrl);
        const discovery = new URL(discoveryUrl);
        if (info.version !== 1 || url.protocol !== discovery.protocol || !['https:', 'http:'].includes(url.protocol)
          || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.origin === origin) {
          throw new Error('invalid resource discovery response');
        }
        base = url.origin;
        expires = now() + DISCOVERY_TTL;
      } catch (error) {
        base = '';
        expires = now() + FAILURE_TTL;
        console.warn('[resources] discovery unavailable', error);
      } finally { pending = null; }
      return base;
    })();
    return pending;
  }

  /** Refresh once for concurrent failures of the same endpoint. */
  async function refreshAfter(failedBase) {
    if (base === failedBase && expires - now() > FAILURE_TTL) expires = 0;
    const next = await discover();
    if (next === failedBase) {
      // Do not send every queued file to a known failed address while the
      // publisher is waiting for DNS and HTTPS to become ready.
      base = '';
      expires = now() + FAILURE_TTL;
      return '';
    }
    return next;
  }

  function route(value, endpoint) {
    if (!endpoint || !origin) return '';
    const url = new URL(value, origin);
    if (url.origin !== origin || !/^\/(?:assets|fonts|media|resource-packs)\//.test(url.pathname)) return '';
    return endpoint + url.pathname + url.search;
  }

  /** Route network misses, not cache hits. Only the Range header is forwarded;
   * game credentials, arbitrary request headers and redirects never cross origins. */
  async function fetchResource(request, network = fetcher) {
    const url = typeof request === 'string' ? request : request.url;
    if (!discoveryUrl || !route(url, 'https://resource.invalid')) return network(request);
    let endpoint = await discover();
    for (let attempt = 0; endpoint && attempt < 2; attempt++) {
      try {
        const headers = new Headers();
        const range = typeof request === 'string' ? null : request.headers.get('Range');
        if (range) headers.set('Range', range);
        const signal = typeof request === 'string' ? undefined : request.signal;
        signal?.throwIfAborted();
        const timeout = new AbortController();
        const timer = setTimeout(() => timeout.abort(), 8000);
        const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
        const response = await network(route(url, endpoint), {
          mode: 'cors', credentials: 'omit', redirect: 'error', headers, signal: combined,
          cache: typeof request === 'string' ? 'default' : request.cache,
        }).finally(() => clearTimeout(timer));
        if (response.ok) {
          // A same-origin synthetic response preserves the canonical URL for
          // images, fonts, relative atlas dependencies and Cache Storage.
          return new Response(response.body, { status: response.status, headers: response.headers });
        }
        await response.body?.cancel();
      } catch (error) {
        if (typeof request !== 'string' && request.signal.aborted) throw error;
        console.warn('[resources] direct request failed', error);
      }
      if (!attempt) endpoint = await refreshAfter(endpoint);
    }
    return network(request);
  }

  return { discover, refreshAfter, route, fetchResource };
}

export const resourceDirect = createResourceDirect();
