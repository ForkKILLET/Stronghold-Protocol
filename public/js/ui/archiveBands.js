// Read-only strategy names for records spanning official versions; never install a gameplay content set.
import { useEffect, useState } from '../../vendor/hooks.module.js';
import { createDataStore, data } from '../data.js';
import { useStore } from '../store.js';
import { DEFAULT_VERSION, versionById, versionOfData } from '../../../shared/versions.js';
import { dataUrl } from '../../../shared/cdn.js';
import { DATA_CDN } from '../asset-cdn.js';

export function createArchiveBandCatalog({ fetch } = {}) {
  const catalogs = new Map();
  return async (ids, versions, exact = false) => {
    const found = {};
    for (const id of new Set(exact ? versions : [DEFAULT_VERSION, ...versions])) {
      const version = versionById(id);
      if (!version || ids.every(key => found[key])) continue;
      if (!catalogs.has(id)) catalogs.set(id, createDataStore({ fetch, base: dataUrl(`/data/${version.dir}`, DATA_CDN) }));
      const source = catalogs.get(id);
      await source.load('bands');
      for (const key of ids) {
        const band = source.lookup('bands', key);
        if (!found[key] && band) found[key] = band;
      }
    }
    return found;
  };
}

const loadBands = createArchiveBandCatalog();

export function useArchiveBands(ids, gd, version = null) {
  const offered = useStore(s => s.versions);
  const exact = !!version && version !== 'all';
  const scope = exact ? version : 'all';
  const versions = exact ? version : (offered || []).map(v => v.id).join('|');
  const matchesLoaded = !exact || versionOfData({ config: data.get('config') }) === version;
  const current = id => matchesLoaded ? gd.band(id) : null;
  const missing = [...new Set(ids.filter(id => id && !current(id)))].join('|');
  const [extra, setExtra] = useState({ scope: null, bands: {} });
  useEffect(() => {
    if (!missing) return;
    let active = true;
    loadBands(missing.split('|'), versions ? versions.split('|') : [], exact).then(bands => {
      if (active) setExtra({ scope, bands });
    });
    return () => { active = false; };
  }, [missing, versions, scope, exact]);
  return id => {
    const band = extra.scope === scope ? extra.bands[id] : null;
    return current(id) || (band ? { ...band, name: data.localeName(band.name) } : null);
  };
}
