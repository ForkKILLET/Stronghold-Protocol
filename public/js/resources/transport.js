import { checkAbort } from './common.js';
import { resourceDirect } from './direct.js';
import { readTransportPack } from './archive.js';
import { isResourcePackUrl } from '../../../shared/resourcePackRoutes.js';

/** Try each mirror once, authenticate the complete ZIP, then allow cache import. */
export async function fetchTransportPack(pack, { signal, onProgress, selectedPaths,
  fetcher = globalThis.fetch, idleMs = 30000, timeoutMs = 180000, direct = resourceDirect } = {}) {
  const key = (url) => new URL(url, globalThis.location?.origin || 'https://resources.invalid').href;
  const fallback = key(pack.url);
  const seen = new Set([fallback]);
  const urls = [...(Array.isArray(pack.urls) ? pack.urls : []).filter((url) => {
    if (!isResourcePackUrl(url)) return false;
    const canonical = key(url);
    if (seen.has(canonical)) return false;
    seen.add(canonical);
    return true;
  }), pack.url];
  checkAbort(signal);
  const endpoint = await direct.discover();
  const dynamicUrl = direct.route(pack.url, endpoint);
  if (dynamicUrl) {
    const duplicate = urls.findIndex(url => key(url) === key(dynamicUrl));
    if (duplicate >= 0) urls.splice(duplicate, 1);
    urls.unshift(dynamicUrl);
  }
  let lastError, retryUrl = '';
  for (let index = 0; index < urls.length; index++) {
    const url = urls[index];
    checkAbort(signal);
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    let idleTimer;
    const touch = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => controller.abort(new Error('资源分包线路响应超时')), idleMs);
    };
    const deadline = setTimeout(() => controller.abort(new Error('资源分包线路下载超时')), timeoutMs);
    try {
      onProgress?.(0);
      touch();
      const response = await fetcher(url, { cache: 'no-store', signal: controller.signal,
        ...(dynamicUrl && (index === 0 || url === retryUrl) ? { credentials: 'omit', redirect: 'error' } : {}) });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error(`资源分包 HTTP ${response.status}`);
      }
      touch();
      return await readTransportPack(response, pack, { signal: controller.signal, selectedPaths,
        onProgress: (loaded) => { touch(); onProgress?.(loaded); } });
    } catch (error) {
      // User/combat/scope cancellation stops the entire run; only route failures advance.
      checkAbort(signal);
      lastError = controller.signal.aborted ? controller.signal.reason : error;
    } finally {
      clearTimeout(idleTimer);
      clearTimeout(deadline);
      signal?.removeEventListener('abort', abort);
      controller.abort();
    }
    if (index === 0 && dynamicUrl) {
      checkAbort(signal);
      retryUrl = direct.route(pack.url, await direct.refreshAfter(endpoint));
      if (retryUrl && !urls.includes(retryUrl)) urls.splice(1, 0, retryUrl);
    }
  }
  throw lastError;
}
