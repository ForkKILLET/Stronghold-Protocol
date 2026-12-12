// Static board descriptions are asset metadata, separate from game data, language packs and executable code.
export function isBoardResourceJson(url) {
  let pathname;
  try { pathname = new URL(String(url), 'https://resources.invalid').pathname; } catch { return false; }
  if (pathname.startsWith('/build/')) return false;
  return /\/assets\/local\/ui\/season\/act3autochess\/entry\/prefabs\.json$/.test(pathname)
    || /\/assets\/local\/themes\/(?:ac_n_initial|ac_n_iron|ac_s_closur)\/(?:theme|layout|prefabs|card|shop|spine\/[A-Za-z0-9_.-]+)\.json$/.test(pathname)
    || /\/assets\/local\/map\/(?:fx\/(?:materials|prefab)|autochess\/(?:materials|tiles))\.json$/.test(pathname)
    || /\/assets\/local\/mesh\/trap_110\/(?:materials|prefab)\.json$/.test(pathname)
    || /\/assets\/local\/fx\/(?:(?:index|textures)|prefabs\/[A-Za-z0-9_.-]+|mesh\/[A-Za-z0-9_.-]+)\.json$/.test(pathname)
    || /\/assets\/local\/scene\/(?:act1autochess_m0[1-7]|act2autochess_m0[1-4]|act3autochess_m(?:0[1-6]|09|1[0-2]))\/scene\.json$/.test(pathname);
}

/** Match the renderer's encodeURI paths without changing CDN hosts or double-encoding existing escapes. */
export function canonicalResourceUrl(url) {
  const value = String(url);
  if (!value.startsWith('/') && !/^https?:\/\//i.test(value)) return value.replace(/\[/g, '%5B').replace(/\]/g, '%5D');
  try {
    const parsed = new URL(value, 'https://resources.invalid');
    parsed.pathname = parsed.pathname.replace(/\[/g, '%5B').replace(/\]/g, '%5D');
    return value.startsWith('/') && !value.startsWith('//') ? parsed.pathname + parsed.search + parsed.hash : parsed.href;
  } catch { return value; }
}
