# Assets: sources, layout, manifest, credits

本分支可选干员皮肤见 [SKINS.md](SKINS.md)：部署端安装、观看者默认不启用、独立 `preloadSkins`，
未预载时按实际显示请求，不随必备或其他可选音频自动下载；安装后同步数据/素材 CDN 并更新 SW。

Owner: `tools/fetch-assets.mjs` and `tools/assets/*`. Research background: `docs/research/07-assets.md`.

All official game art, Spine models and audio are **downloaded at install time**. They are never committed; `public/assets/` is git-ignored.

Setup and explicit Forge imports also fetch official JSON tables on demand for plugin operators outside the shipped
roster (maintainer decision 2026-10-17, DESIGN §34.33): `character_table`, `skill_table`, `range_table`, `uniequip_table`,
`battle_equip_table`, `activity_table` (`.json`, about 50 MB uncompressed together). They share `cachedJson`,
`RAW.gamedata`, jsDelivr fallback, `MirrorPolicy` and source/proxy options with `audio_data` / `charword_table`.
Existing tables are reused unless `--refresh-index` is set. JSON, per-table shape and decoded-size checks precede
an atomic cache write under `.cache/gamedata/excel/`. Offline/no-network or setup's `--check` / `--no-assets` refuse
fetches; failures preserve the current local fallback. These tables are never requested by gameplay or served as
plugin assets. Setup's bounded plugin reference discovery runs before the W5/P10 gap checks; art extraction still
requires its existing consent. See [DEPLOY](DEPLOY.md#11-安装与首次启动) and [Forge import](PLUGINS.md#16-forge-import).

The UI sound `audio.sfx.ui.bondUp` is the official `ON_ACT1AUTOCHESS_ADD_BOND` bank's
`act1autochess_b_ui_buffup`. Live prep/battle layer gains use it as well as bond activation. Its bank settings are
`maxSoundAllowed: 1` and `popOldest: true`: one dedicated SFX channel, replacing the previous sound without an extra
cooldown. It respects the SFX/mute settings; a stale asynchronous decode cannot restart a replaced cue (#482).
All downloaded game assets the client needs are listed in **`data/assets.json`**. Game-art requests must use that manifest.
The original project icons below are shipped static files, not downloaded game assets.

Bond UI sprites are registered in `docs/research/07-assets.json` under `autochessUi` (`hudBondItem`,
`bondDetail`, `bondChar`) and `arts.bondBoardIcon`; the asset plan consumes these registrations.
After updating a checkout, run `npm run assets` to download them and regenerate the manifest. An older or incomplete
manifest keeps text stages and rarity badges, CSS discs, borders and badge backgrounds, and generic navigation arrows;
optional decoration disappears. The UI never guesses `/assets/ui/` paths for missing entries.

## Original project application icons (#413)

By the maintainer's revised decision of 2026-10-10, **沿用 0.2.x 的薄荷绿城堡并精修**.
`public/icons/app.svg` retains the existing mint rook's three battlements, inset tower and splayed base.
The selected refinement (B) narrows the tower, balances the battlements, reduces the base thickness and adds breathing
room. On the 512 px canvas the mark spans x=128–384 and y=88–424; the tower is 176 px wide and the base is 32 px thick.
The original colours remain mint `#4ed8af` and dark `#0c0f0e`, with no text, gradients, gloss or texture.

**Provenance / originality statement (2026-10-10):** this is a proportion refinement of this project's existing
`public/icons/app.svg` from before `ba5b998a`, expressed as basic rectangles and polygons.
No official logo, artwork, icon or font was used, downloaded, embedded, traced or redrawn for this refinement.
The vector and exports are project-owned work under the repository's GPL-3.0-or-later licence, separate from the
Hypergryph / Yostar game assets below. The castle mark does not assert official branding.

Rebuild offline with Python 3 and Pillow (the same image library used by local-extract):

```bash
python3 tools/export-app-icons.py
# Optional review export without replacing shipped files:
python3 tools/export-app-icons.py --out /tmp/stronghold-icons
```

The script reads only the master SVG's flat rectangle / polygon geometry, renders at 8× and downsamples; unsupported
SVG elements fail rather than silently disappearing. It needs no game art, fonts, browser or network.
ICO frames use the same native-size renders as the PNG favicons, with explicit 24-bit DIBs and opaque 1-bit masks
whose rows are padded to 4 bytes. This avoids malformed transparency masks in Pillow's RGB ICO export.

| Files in `public/icons/` | Use |
|---|---|
| `app-192.png`, `app-512.png` | Manifest `purpose: any`, 192 / 512 px |
| `app-maskable-192.png`, `app-maskable-512.png` | Manifest `purpose: maskable`, opaque full-bleed background |
| `favicon-16.png`, `favicon-32.png`, `favicon-48.png`, `favicon.ico` | Tab / legacy favicon; ICO contains 16 / 32 / 48 px frames |
| `apple-touch-icon.png` | 180 px home-screen icon |
| `app.svg` | Scalable favicon and editable source |

The maskable mark is scaled to 87.5% around the canvas centre. Its outermost vertex is about 36.1% of the canvas
width from that centre; even antialiased edge pixels stay inside the **40%-radius safe circle** specified by
[Web Application Manifest §2.3](https://www.w3.org/TR/appmanifest/#icon-masks).
The background remains opaque to every edge; launcher masks may remove the background outside the safe zone.
Normal icons and favicons retain the larger mark for readability. `public/index.html` links the SVG / ICO / PNG
favicons and Apple icon; `public/manifest.json` lists all four install icons. All these static files must be tracked
and included by the full and lite package allowlist; no changes to `data/assets.json` are needed.

`test/ui/pwa-install-023.test.js` checks decoded pixels, mask safety and references; `test/package.test.js` checks
packaging inclusion. The local handoff `claude-review-023/icon-v2/` holds the original and A/B/C SVGs, light/dark
256 px and 16/32/48/96 px comparisons, and phone-layout / mask previews with their render script.
These are offline review renders, not evidence of browser or native OS installation.

## CDN

To serve the art from a CDN (or any other static host) instead of the game server, set `SP_ASSETS_CDN`:

```bash
SP_ASSETS_CDN=https://cdn.example.com/stronghold npm start
```

The server rewrites every `/assets/…` URL of the two manifests it serves — `data/assets.json` and
`data/local-assets.json` — to `<SP_ASSETS_CDN>/assets/…` (images,
Spine skeletons/atlases, audio and the local-client extraction all follow the manifest). A same-origin prefix works too
(`SP_ASSETS_CDN=/cdn`). Leave it unset and the server serves `/assets/…` itself, exactly as before; when it is set, the
local copy still works, so you can roll back at any time. `GET /metrics` reports the active base as `assetsCdn`.

The CDN must mirror the `public/assets/` layout (upload the directory as-is) and must allow cross-origin reads: the
client fetches Spine `.skel` / `.atlas` files with `fetch` and loads images with `crossOrigin="anonymous"`, so send
`Access-Control-Allow-Origin` (the audio is played through `<audio>` and needs no CORS). Assets carry no content hash,
so a long `Cache-Control` is safe only if you invalidate on update — the server itself uses `max-age=86400` for
`/assets/`.

Game data can use a CDN: set `SP_DATA_CDN=https://cdn.example.com/stronghold` and upload the full `data/` directory.
All same-origin `/data/**/*.json` requests use runtime `DATA_CDN`, including game tables, `assets.json`,
`asset-hashes.json`, `local-assets.json`, `local-fx.json`, `resource-packs.json`, `resource-manifest.json`,
and `data/i18n/`. Game text files under `/packs/<id>/texts/` also use the data CDN; UI strings under `/i18n/`
and `/packs/<id>/` use `ASSETS_CDN`. `/packs/index.json`, `/js/asset-cdn.js`, and game-server API responses stay
on the origin. The server continues reading local `data/` for game logic and generated APIs; only browser requests move.

`bash scripts/sync-to-r2.sh` uploads assets, optional fonts/resource packs and data to an `rclone` R2 remote. It prepares
the generated `resource-manifest.json` in a temporary data tree, routes asset and pack URLs to the configured CDN bases,
then uploads it with the other JSON. Copy `config/r2-sync.example.json` to the ignored `config/r2-sync.json` and fill in
deployment credentials. With `--apply`, successful uploads are followed by a Cloudflare cache purge, scoped to CDN prefixes
by default in JSON config mode. Legacy environment mode purges the entire Zone. The API token needs Zone Cache Purge
permission. Without `--mirror` or `sync.mirror: true`, uploading never deletes remote files. See [R2_SYNC.md](R2_SYNC.md)
and [DEPLOY.md §3.2](DEPLOY.md#32-素材放-cdn).

The data CDN serves the uploaded static JSON while game-origin `/data/*.json` endpoints remain available for server and
legacy clients; Node does not redirect those responses. Configure CORS on the CDN. Rebuild the client for this upgrade;
subsequent CDN configuration changes only require a server restart and page refresh.

## Preload (optional asset preloading)

The resource manifest uses HTTP cache revalidation (`cache: 'no-cache'`): unchanged responses return 304 and the
browser supplies the cached JSON. Its ETag depends on the complete response content, so rebuilding the same manifest
or restarting the server keeps the validator; a changed manifest returns fresh JSON.

A player can have the client download the art ahead of time into the browser's Cache Storage, so entering a battle never
waits on a download: the files are served from the browser cache instead of being fetched again. It is **off by default** and
there is a way in without leaving the home screen: the title screen shows a compact 「预载资源」 pill in its bottom-right
corner, and 设置 ▸ 预载资源 provides the same entry. Both open a large resource manager (`ui/resourcePanel.js`) with
required/optional groups, file counts, sizes, progress and ZIP import/export. Opening it only checks the manifest/cache;
asset downloads start when the player checks 自动预载 or successfully imports a package. Closing the modal leaves downloads
running; unchecking 自动预载 stops bulk downloading while retaining saved resources. Combat pauses it temporarily and
resumes it afterwards. Checking and ZIP operations have a separate cancel action; cancelling also disables automatic
preload. Failed or manually paused work can be retried without discarding saved files.

- The list comes from the server: `GET /data/resource-manifest.json` is generated from the two manifests below and
  rewritten the same way, so a CDN install preloads *from the CDN* (`server/resources.js`). Every entry carries a
  `hash` — the first 12 hex of the SHA-1 of the file's bytes, written by `tools/asset-hashes.mjs` (fetched assets) and
  `tools/local-extract/extract.py` (local-client art) — plus a `tier`:
  **tier 1 (`essential`, 必备)** — maps and board meshes, operator/enemy/token pictures (including portraits), every
  base Spine model (skel/atlas/textures), board effects, fonts, UI and icons; **tier 2 (`optional`, 可选)** — character
  voices, official battle effects (`/assets/local/fx/`), UI themes, sound effects, background music and tutorial illustrations. Required files are preloaded by default; the
  同时预载 checkbox opts into optional files, persisted as `settings.preloadOptional` (default false, including old
  settings). Unselected optional files still load normally on demand. Sizes are included
  for the files this install has on disk; a CDN-only install omits them and the client reports progress in files
  instead of bytes. A file without a recorded hash falls back to a synthetic one derived from its source manifest, so
  such a manifest keeps the old "any rebuild invalidates the set" rule.
- **Updating is incremental.** All the files live in one cache (`stronghold-resources-v1-all`) and each entry's hash is
  recorded in an index entry inside it, so a new manifest re-downloads the files whose hash changed and keeps the rest:
  adding the local-client art to an install that already preloaded costs the new files, not the whole set. A cache of
  the older layout (named after a version, no hashes) is **migrated instead of discarded**: an existing entry with a
  valid non-negative integer `Content-Length` is moved into the new cache without reading or hashing its body.
  Entries without that header are fetched again. The panel says 「正在整理已保存的资源（无需重新下载）」 while that runs.
  The worker prefers the current cache when a URL exists in both. This is an explicit speed trade-off: a stale or corrupt
  legacy entry can be reused, and its length need not match the manifest or actual body. The ordinary indexed cache
  still rejects recorded fingerprints from another revision, so manifest updates remain incremental.
  With preload enabled, each page load revalidates the server resource manifest (ETag/304 unchanged), then reads
  the preload fingerprint index and the separate runtime URL index. A complete indexed selection avoids cache key
  enumeration and pruning during startup. This is a provisional snapshot (`cacheVerified: false`), not proof that
  the browser retained every file. Opening resource management also reads only indexes, even with preload disabled.
  After **15 seconds without input**, a visible title/home page may perform low-priority maintenance. Creation/join
  panels, queues, rooms, every preparation/game/result phase and spectating block full checks. Returning to the lobby
  starts a new idle interval. Pointer, keyboard, wheel or input activity interrupts automatic checking; closing the
  resource panel cancels its manual check. Normal on-demand resource requests and their SW cache remain available.
  Idle maintenance enumerates actual cache keys and trusts unchanged recorded content fingerprints for present files.
  Only unindexed/runtime entries require individual header reads. The manual 检查资源 action checks all saved headers
  and is available outside the game flow. Both paths use **one cancellable storage lane**; background loops yield in
  small batches. Abort signals reach header reads, oversized-enumeration fallback probes and cleanup: a Cache API
  call already in flight finishes, but no following item is queued after cancellation.
  Saved-resource inspection is not an integrity check: queried entries must carry a valid non-negative integer
  `Content-Length`, including zero. No saved body is read, cloned or hashed, and header lengths are not compared
  with body or manifest sizes. `cacheVerified: true` means actual presence and the appropriate indexed/header checks
  completed, not a fresh byte-integrity check. Missing or stale fingerprints still cause incremental replacement.
  Fresh downloads without a length header, or with content encoding, record their actual decoded byte length before
  storing; compressed wire lengths must never be reused. New-download fingerprint and ZIP body/CRC/digest checks
  remain intact. Downloads reuse indexed presence checks; ZIP completion and cancellation never trigger a redundant
  full header scan. Active jobs publish counters to the resource panel instead of launching another inspection.
  Full checks read cache keys and both metadata indexes in parallel. Ordinary in-flight snapshots of the same mode
  may be coalesced; cancelled signal-owned checks cannot be reused by a subsequent owner. No cache format changes.
- Deployment-generated transport packs (`data/resource-packs.json` plus `public/resource-packs/`) are an optional first-fill
  optimization. At most two ZIP requests run concurrently. The browser parses stored entries from each response stream as
  bytes arrive, shows aggregate download progress/speed plus cache-import progress, and lets the next package download
  overlap the preceding package's cache import. It authenticates the complete ZIP once against the pack index's full
  SHA-1, then checks the embedded manifest and each selected entry's URL, size and hash metadata against the index/current
  resource manifest. Trusted transport-pack payloads are not rehashed or CRC-checked per file; unselected payload bytes
  are consumed for the whole-package digest but not retained. This exception is only for server-indexed deployment packs.
  Manually imported/general ZIP files still receive the normal per-entry CRC, size and content-digest checks. Missing,
  invalid or mismatched transport packs fall back to the ordinary per-file fetch path.
  Manual ZIP import reads the saved indexes for provisional category counts, then verifies each package entry and
  any existing destination body before reuse, including unindexed runtime hits. Missing or invalid length headers
  cause a verified replacement. Completion waits for all writes and the final fingerprint flush, then publishes
  those counters directly; it does not repeat full-cache response scans before/after import or on cancellation.
  Counts outside the ZIP stay `cacheVerified: false` until the existing deferred full check detects eviction and
  repairs metadata. This avoids a long apparent stall at 100% in Firefox without weakening ZIP integrity checks.
- **Weak-network runtime art recovery.** Battle-time images, Spine files and official board sidecars use a shared
  request transport (`public/js/resourceNetwork.js`): identical URLs are coalesced, visible critical art is prioritized,
  runtime transfers are limited to four (two on `2g`/`3g`), transient HTTP failures retry with 1/3/8/20-second
  jittered backoff, and permanent 404s are not retried. A transfer must receive bytes within 30 seconds and finish
  within 180 seconds; receiving bytes resets only the idle deadline. The response stream is consumed once and is then
  decoded by the existing image/Pixi pipeline. A timeout aborts the old request before retrying, so it cannot duplicate
  a still-hung download. Failed art remains a placeholder rather than blocking the battle; `online`/visible recovery
  retries failed images and board packs, while a healthy pending Spine request remains shared. Preload and manual ZIP
  integrity paths are not routed through this transport.
  Runtime writes record a URL only after Cache.put succeeds; their separate index cannot overwrite the preload/ZIP
  hash index. Shared runtime resource locks and exclusive download/clear/repair locks prevent cleanup races; runtime
  index updates are serialized separately. Runtime registrations are deduplicated and coalesced: each batch flushes
  after 250 ms from its first registration or when it reaches 64 distinct URLs, whichever comes first. One batch
  reads/merges the index once and writes it only if it changed; an already-indexed URL does not cause a rewrite.
  Registrations arriving during I/O join a new serialized batch. Every fetch's `waitUntil` and shared resource lock
  cover its batch flush, so neither normal SW lifetime completion nor a successful clear can leave a delayed write.
  Failed metadata writes keep valid asset bytes; a later full inspection repairs missing metadata. Preload and ZIP
  retain their existing 64-resource/final-flush policy; full-check repair/prune still update metadata immediately.
  The client logs `[resources] preload check timings` with manifestMs,
  cacheKeysMs (zero on the fast path), indexReadMs, verified, background and total duration.
  These are standalone SW dependencies: rebuild/restart and update the worker on deployment.
  If the browser rejects aggregate `Cache.keys()` with `Operation too large`, full checks probe exact known
  manifest/index URLs with at most eight in-flight key lookups, without reading bodies or weakening fingerprint
  matching. Unenumerable unknown stale entries are retained rather than blocking resume or deleting valid art.
- **Voice preload scope.** The resource manager splits Chinese, Japanese, English and Korean voice categories and
  offers four independent checkboxes; unchecking all disables voice preload. `settings.preloadVoiceLang` is an ordered
  array of `cn`, `jp`, `en`, `kr`, persisted independently of playback `voiceLang` and per-operator overrides.
  Old `cn`/`jp` strings migrate to one-element arrays, `all` to `["cn", "jp"]` (its original scope), and `none` to `[]`.
  Old profiles without a valid scope use their saved playback dub once (Chinese by default).
  The 同时预载 checkbox must still be enabled for voice and official battle-effect downloads; SFX, music and guide
  images retain their existing behaviour. Language detection uses `/voice/cn/`, `/voice/jp/`, `/voice/en/` or
  `/voice/kr/` directory names, including CDN prefixes, not filenames (Japanese files may be
  named `cn_019.mp3`). Legacy/shared voice paths without a dub directory are shown separately and selected
  unless voice preload is disabled entirely. A language switch cancels the previous download scope, waits for
  in-flight work, and incrementally fills the latest selection; cached voices are never deleted by a switch.
  Category counts/bytes, progress and completion reflect only selected eligible files; unselected groups remain
  visible with cache counts and a 未选择 label. They cannot keep a selected preload incomplete. Category updates
  reuse short counters rather than re-tallying the full manifest on each download/UI progress event.
  ZIP validation/import/export remains unchanged: valid unselected voices in a package are retained and exported
  with other cached files; only missing network downloads after import are filtered by the selected dub.
  This touches standalone Service Worker dependencies: rebuild/restart and update SW on deployment. If UI language
  JSON is served from the assets CDN, sync `public/i18n/` and refresh the corresponding cache; `data/` is unchanged.
- **Official battle effects.** Files from `data/local-fx.json` appear as the separate optional 官方特效 group, including
  index/textures JSON, prefab/mesh JSON and textures. They are not required for essential-only completion, do not depend
  on selected voice languages or the playback/display settings, and still load on demand when unselected. Existing
  board `/assets/local/map/fx/` remains essential. ZIP JSON allowlists and per-file integrity checks are unchanged;
  the pack builder now separates `voice_en`, `voice_kr` and `fx`. Regenerate deployment manifests/ZIP packs after upgrading
  so the new categories and optional effect tier are reflected (old mismatched-tier packs safely fall back to files).
- Official UI themes under `/assets/local/themes/` are tier 2, including aliases from UI sections. Only the three
  installed theme IDs (`ac_n_initial`, `ac_n_iron`, `ac_s_closur`) permit `theme.json`, `layout.json`, `prefabs.json`, `card.json`, `shop.json` and `spine/*.json`
  as cacheable JSON resources. JS, category ZIPs and the Python delta builder share that boundary; themes do not
  increase the required-download total.
- The client (`public/js/resources/*`) downloads tier 1 first, then tier 2 only when selected: four lanes for small files
  and one for files above 4 MiB, skipping whatever is already cached. Two tabs of the same browser never download the
  same file twice: a Web Lock (`stronghold-resources-preload`, `ifAvailable`) makes one tab do the work while the others
  report what is already cached and re-check when the player returns to them. A single failure is collected and retried next
  time, a quota failure stops the run and says so, and a file above 24 MiB is skipped instead of cached. Downloads run
  in the page (plain `fetch` + `cache.put`, `cache: 'no-store'` so nothing is stored twice).
  Local board metadata is also required: `map/fx/materials.json`, `map/fx/prefab.json`,
  `map/autochess/materials.json` and `map/autochess/tiles.json` under `/assets/local/` are the only JSON sidecars
  accepted by preload and ZIP validation. The crop table is discovered beside a listed `TX_autochessi_D.png` atlas;
  it is included when installed locally or recorded in the server hash table. Its local contents are hashed on manifest
  rebuild and its size/mtime invalidate the manifest cache. `tools/asset-hashes.mjs` includes these board descriptions
  while excluding game-data/language JSON. Brackets in resource paths use `%5B`/`%5D` consistently for manifest URLs,
  cache keys and ZIP identities, matching renderer requests. Legacy ZIP paths and cached raw-bracket requests remain
  readable. After updating these Service Worker dependencies, update the browser's worker registration.
- **ZIP import/export.** 导出 ZIP packs currently cached files (partial preloads are supported) and
  `stronghold-resources.json` version 2, which records stable resource paths, sizes, full 40-hex `sha1` digests and their
  12-hex `hash` prefixes for the server fingerprint. Export computes SHA-1 once per resource and does not compute SHA-256.
  Import accepts both v2 and legacy v1 packages, including older resource versions. It checks the central-directory file counts,
  paths and manifest before writing. Local headers, data bounds and overlap are checked during each resource's single
  extraction, along with CRC, actual size and its version's digests; there is no separate all-file header scan before importing.
  Valid resources are immediately imported. A corrupt entry stops further work while preserving completed verified files. Only files matching
  the current server manifest's content fingerprint are imported; changed/removed files and files with only synthetic
  server hashes are skipped. The selected tiers are then completed using incremental downloads. Site/CDN prefix
  changes do not prevent reuse: validated bytes are stored under the current manifest's URLs. Code, data and package
  cache-index records are never imported. ZIP processing shares the download Web Lock, can be cancelled, and is loaded
  lazily via vendored zip.js (no extra CDN/worker dependency). Resources up to 256 KiB run in at most four concurrent
  slots, with at most 1 MiB of package payload buffers in flight. Larger or unknown-sized resources run alone. This overlaps
  file reads, checks and Cache Storage writes without retaining the whole ZIP, avoiding a
  second decompression pass, a staging cache and cloned response streams. Existing and incompatible package entries are
  still verified. Limits: 24 MiB per resource, 50,000 resource files, 32 MiB manifest, 2 GiB compressed/decompressed
  package. ZIP export uses stored entries because most assets are already compressed; imports also accept deflated
  entries. Cancelled imports or quota errors retain completed, verified files. Preloading assets does not provide
  offline multiplayer gameplay.
  Stored entries use zip.js to validate their local headers, descriptors, bounds and overlap, then read their payload
  directly into a byte buffer and verify CRC using zip.js's vendored Crc32 codec. This avoids Blob.stream and the
  general ZIP stream-copy pipeline. Deflated entries retain the bounded stream extraction path. Stored payloads up to
  16 MiB and their metadata share file blocks; returned bytes are independent copies. CRC, actual-size
  and package-digest checks remain mandatory before any cache write. Diagnostics split stored-entry read time into
  metadataMs, bodyReadMs and crcMs, and report storedFiles. These components are already included in readMs.
  File read-ahead uses two aligned 16 MiB blocks, up to 32 MiB in total, with LRU eviction. Concurrent requests for a
  block share one read; physical block reads are serialized. Reads crossing a block boundary concatenate the requested
  bytes in order. Larger reads bypass the block cache. This cache budget is separate from the small-resource pipeline's
  1 MiB payload budget and the exclusive large-resource buffer. Returned header and resource arrays are copied so
  retained entries cannot pin or mutate cached file blocks. Diagnostics report fileReadCalls, fileReadBytes, fileReadMs,
  maxReadAheadBytes and readCacheLimitBytes. After a successful import the preload setting
  is enabled and persisted, and only missing resources in the selected tiers download. Failed/cancelled imports do
  not enable a previously disabled preload.
  V2 package bytes are checked with one full SHA-1 digest; legacy v1 bytes still require SHA-1 and SHA-256, once each.
  The format version selects the required digests; v1 packages missing SHA-256 are rejected, not treated as v2.
  The cache writer reuses an opaque locally issued verification
  result bound to those bytes and the current fingerprint, so it does not repeat SHA-1 for newly imported files. ZIP
  metadata cannot fabricate this result; unverified inputs still require a digest check. An existing cache copy is a
  separate body and still receives its own SHA-1 check before being retained or repaired. Export uses BlobReader,
  avoiding the additional typed-array slicing of Uint8ArrayReader. Legacy packages need no re-export; clients must be
  updated to support v2 before importing newly exported packages.
  ZIP progress is displayed as a percentage and updates at most every 500 ms within each phase. During import, the
  category counts, sizes and progress bars refresh together, with the current category highlighted. Phase changes,
  completion, cancellation and errors update immediately; integrity checks and cache writes continue independently.
  Category counts are maintained incrementally per completed cache key; UI updates copy only the short category list.
  Parallel imports can complete out of package order. On failure/cancellation, already-started cache puts are awaited
  and successful writes indexed before releasing the download lock. Index writes are serialized.
  A valid existing runtime cache copy also receives its verified preload fingerprint even when no asset rewrite is
  needed, so subsequent metadata-only startup checks can count it. Index checkpoints flush after 64 changed records
  and at completion/failure/cancellation; unchanged repeat imports do not rewrite the index. The final flush includes
  writes that completed after another lane failed and retries a failed intermediate checkpoint.
  A console summary records read, hash and cache timings after completion or interruption; stage durations are sums of overlapping work,
  not CPU measurements or fractions of the total wall time. Diagnostics stay on the client.
  If a same-version package imports far fewer files than it exported, check the server hash table: run
  `node tools/asset-hashes.mjs` after downloading/updating local assets, then reload the receiving browser to fetch the
  refreshed manifest. An absent/incomplete `data/asset-hashes.json` leaves files with synthetic hashes, which cannot
  authorize ZIP imports. Existing ZIP packages already record actual content digests and need no re-export when their
  bytes still match. Ship the updated hash table with the deployment's data files.
- `public/resource-sw.js` (a module Service Worker, registered with `updateViaCache: 'none'`) answers `/assets/**`,
  `/fonts/**` and the extension-less `/media/**` audio route from that cache — byte ranges included, so audio can seek —
  and passes everything else (code, `/data/`, API, WebSocket) straight to the network. A `/media/bgm/act1` request is
  resolved to the `/assets/audio/bgm/act1.mp3` entry the manifest lists, trying the extensions in the server's order
  (`mediaCandidates`, `shared/media.js`); the manifest itself always names the real file, because a plain static host
  (the CDN) cannot resolve `/media/…`. It needs HTTPS (or localhost); on plain HTTP the switch says why it cannot be
  used instead of failing silently. `updateViaCache: 'none'` matters: it is what makes a new worker (and its module
  imports) reach the browser on the next reload instead of being served from the HTTP cache.
  The usual hit uses a single `CacheStorage.match` scoped to the current cache; only a miss enumerates older app caches.
  No Cache handles are retained, so clearing/replacing a cache takes effect immediately. Preloading stores file bytes;
  first-use Spine parsing, image decoding and GPU upload still happen when the scene needs each model.
- 「删除本机游戏资源」 is a danger action with confirmation: it first disables automatic preload, then deletes all versions
  of the app’s resource caches, including preloaded, ZIP-imported and runtime-saved assets. These need downloading or
  importing again; doctor profiles, match records and settings are retained. Turning the switch off alone keeps saved
  files available through the worker; runtime caching stays active independently of bulk preload. Once a run
  has brought the set up to date, the caches of earlier layouts and the entries the manifest no longer lists are
  dropped. The host therefore has to serve `/resource-sw.js` and never cache it at the edge.

### 离线分析与制作增量资源 ZIP

Deployment ZIP transport packs are documented in [RESOURCE_PACKS.md](RESOURCE_PACKS.md).
Main no longer ships the optional asset shrink/conversion tool; existing WebP/atlas and HTTP precompression
read compatibility remains. Generated art/hashes never enter source commits.

`tools/resource_delta.py` 使用 Python 3.10+ 标准库，对比两个由资源管理窗口导出的 ZIP，
无需安装依赖，也不将素材解压到磁盘。例如在仓库根目录运行：

```powershell
python tools/resource_delta.py `
  --base "artifacts/resources/baselines/全量资源包stronghold-resources-76a510f2c124.zip" `
  --target "artifacts/resources/baselines/stronghold-resources-fad149b815dd.zip" `
  --output "artifacts/resources/deltas/0.2.3/stronghold-resources-76a510f2c124-to-fad149b815dd-delta.zip"
```

- 先完整校验两个输入包的 CRC、实际大小和版本对应摘要；v1 必须通过 SHA-256 和 SHA-1 短指纹，
  v2 必须通过完整 SHA-1 和短指纹。随后按规范化资源路径、实际完整 SHA-1 和大小比较，
  不会因 v1/v2 清单格式变化或方括号路径编码变化重复打包。
- 增量 ZIP 只含新增和内容变化的完整文件，重新编号并生成标准 v2 `stronghold-resources.json`，
  保留目标 `resourceVersion`。输出完成后再次逐文件校验。不是二进制差分，也不是服务端发行更新包。
- 默认输出 `<目标包名>-delta.zip` 和同名 `.report.json`；可通过 `--report` 指定报告路径。
  `--analyze-only` 只校验、对比并写报告，不生成 ZIP。没有新增或变化时只写报告，不生成客户端拒绝的空包。
- 报告包含新增、变化、未变化、目标包中缺失的数量/字节数、新增/变化/缺失文件明细及增量目录统计。
  `absentFromTarget` 只表示目标 ZIP 没有该文件：导出包可能不完整，不能据此认定游戏删除了资源。
  不在增量 ZIP 中写入报告或删除指令。
- 两个原始 ZIP 不变，已有输出和报告拒绝覆盖。流式读写并校验，单次正文读取最多 1 MiB；
  保持 24 MiB 单文件、50,000 资源、32 MiB 清单及 2 GiB 包限制。失败时删除正在写入的不完整输出。
- 玩家应先导入旧全量包，再导入增量包。现有客户端按**当前服务器**清单指纹复用缓存，
  并继续下载所选范围内尚缺的资源；已有旧缓存不会因为缺失列表被删除。
  增量包不能替代首次安装的全量资源，服务端仍须同步部署当前素材和真实指纹表。

验证脚本及现有导入兼容性：

```powershell
python -m unittest discover -s test/resources -p resource_delta_test.py
node --test test/resources/delta-script.test.js test/resources/archive.test.js
```

## Running

```bash
npm install          # also vendors pixi / pixi-spine / preact / three (tools/vendor.mjs; three.js is fetched by
                     # browsers only when data/local-assets.json lists the board atlas — the 3D board, DESIGN §15)
npm run assets       # = node tools/vendor.mjs && node tools/fetch-assets.mjs
```

| Option | Effect |
|---|---|
| `--concurrency=N` | Parallel downloads (default 16). |
| `--force` | Re-download everything. |
| `--source-snapshot=PATH` | Verify raw upstream bytes against pinned Git trees; see "Source snapshot verification" below. |
| `--offline` | No network. Re-runs post-processing (atlas fixes, skeleton parsing, WOFF2) on what is already on disk, then rebuilds `data/assets.json`. |
| `--dry-run` | Print the plan (file and model counts, alias notes) and exit. |
| `--refresh-index` | Re-download the upstream indexes: `audio_data.json`, `charword_table.json` (the 干员战斗语音 slots) and `models_data.json`. |
| `--voice-lang=cn` | The dub of `audio.voice` (the 中文 voice setting): `cn` (default) | `jp` | `en` | `kr` — the same file names under `voice_cn/`, `voice/`, `voice_en/`, `voice_kr/`. `audio.voiceJp` (the 日本語 setting) is always the JP dub: every run plans both trees. |
| `--no-optional-voice` | Skip the English, Korean and own-language trees (`audio.voiceEn`, `audio.voiceKr`, `audio.voiceNative`, `audio.voiceNativeLangType`). A plain run plans them. |
| `--voice-all` | Plan every official voice slot, including the prep-only lines no battle plays (干员报到 / 编入队伍 / 任命队长 — 360 files, one per operator and slot). Off by default: nothing requests them, so planning them only makes every run download more. |
| `--prune` | Delete files under `public/assets/` that the manifest no longer references, for example after a mapping change. Without this flag they are only listed in the report. `public/assets/local/` (written by `tools/local-extract`) is never pruned. Implies `--allow-shrink`. |
| `--allow-shrink` | Write `data/assets.json` even when it loses entries the current one has (see "The manifest never shrinks by accident" below). |
| `--strict` | Exit 1 when a leaf was dropped for having no file on disk, instead of only reporting it (see "A dropped leaf is reported" below). The same as the environment variable `SP_ASSETS_STRICT=1` — for CI and packaging builds. |
| `--add-only` | For a checkout whose `public/assets/` and `public/fonts/` are shared with another one (a git worktree with symlinked asset folders): download only the files missing on disk and never re-download, rewrite or delete an existing file — atlases already on disk are left as they are, the fonts are not rebuilt (the manifest keeps its current `fonts`). Not with `--prune` / `--force`. |
| `--local-spines` | Rewrite `tools/assets/local-enemy-spines.json` and `tools/assets/local-token-spines.json` (the metadata of the enemy and token models only the local client has, see "Enemy aliases" and "Token models from the local client") from the models `tools/local-extract/extract.py` extracted to `public/assets/local/spine/enemy/` and `public/assets/local/spine/token/`. Run it after a game update changed them; without it the committed files are used and a differing extraction only gets a warning. |

### Source snapshot verification

`node tools/fetch-assets.mjs --source-snapshot=/path/to/sources.json` enables content verification for upstream
downloads and cached JSON indexes. Without it, the existing size/format reuse policy is unchanged.
The snapshot is supplied by the caller, with one entry for each source repository and branch used by the current plan:

```json
{
  "owner/repo@branch": {
    "commit": "1111111111111111111111111111111111111111",
    "tree": "2222222222222222222222222222222222222222"
  }
}
```

Both identifiers must be full 40-character hexadecimal Git SHAs. The caller must supply the root tree belonging to
that commit. Candidate URLs and their order still come from the generator, not from an old ledger. GitHub's tree API
resolves each candidate to a blob at the supplied tree; truncated recursive results are discarded and lookup walks
complete nonrecursive subtrees (at most 64 path segments). Complete trees are memoized within the run.
Failed nonrecursive lookups can retry on the next lookup; failed recursive probes remain cached and use the subtree fallback.
Payload requests use the pinned commit through the selected direct/mirror policy. A payload must pass both existing
format checks and `SHA1("blob " + byteLength + "\0" + rawBytes)` comparison with the authoritative blob. A same-size
stale mirror response is rejected and the next transport is tried. Matching untransformed local bytes are reused,
including across source revisions, and the ledger is updated even on a skip. Ledger URLs retain the logical source
branch for cache grouping and Spine page lookup, rather than the mirror or pinned transport URL.

JSON indexes are verified before parsing or planning. Missing snapshot entries, unsupported source URLs, malformed
API responses and API failures fail closed; they do not allow stale indexes to drive the plan. Failed asset replacements,
including confirmed source absence and HTTP 404/410, preserve existing bytes and ledger records. `--prune` protects
these paths across all consumers, even when an older ledger has no blob record. Preservation alone does not authorize
publication: only files matching the current source blob or revalidated against a previous ledger blob can enter the
rebuilt manifest. Legacy files without that proof remain on disk for retry, excluded from the manifest and post-processing.
When a transient error blocks later alternatives, `--prune` preserves their cached files without publication approval.
Unattempted cached alternatives cannot enter the rebuilt manifest. A verified run exits 1 on
download errors or font-generation errors; missing optional sources still follow the existing fallback/drop rules,
and `--strict` rejects dropped leaves. The manifest shrink guard remains in effect.

Mutable atlases are downloaded and verified in raw form on each verified run, then normalized by the existing Spine
pipeline. Atlas page discovery, normalization and skeleton parsing (including parse-cache reuse) require accepted inputs;
every texture page must also be accepted. A previously normalized atlas that no longer matches its raw blob is preserved
on failure but cannot be used until a verified raw replacement arrives. Pruning defers deletion within a failed model's
directory, preserving old extra pages without using a rejected atlas for page discovery.
Font originals use the same verifier and accepted file set. Accepted originals reuse matching WOFF2 outputs;
rejected originals keep existing WOFF2 files on disk but do not enter the new font manifest or generated CSS.
If no font is accepted, the existing `fonts.css` is left untouched and no CSS is published in the new manifest.
When accepted fonts generate CSS, replacement is atomic and includes only those fonts.
Local-client extraction overlays are not upstream downloads and are outside this check.

`--offline`, `--add-only` and `--local-spines` are incompatible with verification. `--dry-run` still verifies the indexes
needed to produce the plan, but does not verify asset payloads. `GH_TOKEN`, when set, authenticates only requests to
`api.github.com`; API redirects are rejected and the token is never sent to raw sources or mirrors.

### Manifest guards and default download policy

**The manifest never shrinks by accident.** An entry whose files are missing on this machine is left out of a rebuilt
manifest, so a run where some downloads failed (or whose upstream audio / model index lost them) would drop entries that
every other install still has from the committed `data/assets.json` (a pull request once carried such a manifest, 42
audio entries short — all 42 still resolve upstream; PR #7). When the rebuilt manifest lacks an entry of the current
one, the run keeps the current file, prints the entries it would drop (also in the report: `droppedEntries`,
`manifestWritten: false`) and exits 1. Re-run to retry the downloads, or pass `--allow-shrink` (or `--prune`) when the
smaller manifest is intended, for example after a mapping change. Build fields (`version`, `hash`, `generator`,
`stats`), new entries and a changed value are never a drop (`tools/assets/manifest.mjs droppedEntries`). A run whose
plan legitimately narrows — like the 干员战斗语音 default, which no longer plans the three prep-only slots (360 entries,
DESIGN §21.30) — reports exactly those entries and needs `--allow-shrink` once; the list it prints is the check.

**A dropped leaf is reported, never silent.** `resolveTemplate` leaves out every entry none of whose alternative files
is on disk — for a leaf that is an entry the client loses outright: a unit whose `attack` sound was never downloaded has
no `audio.sfx.units[charId].attack` at all, so the sound is simply missing (nothing falls back; there is no URL to
retry). That is a different thing from an entry whose *fallback* was used. The run therefore prints a summary naming at most eight such leaves
and records the complete list as `droppedLeaves` (a subset of `misses`, which also lists the
unresolved Spine models):

```
[assets] 1 leaf dropped: no alternative on disk (audio.sfx.units.some_char.attack)
```

A run with nothing dropped prints `[assets] no leaf dropped: every planned leaf has a file on disk`. This is only
observability: which files are planned, downloaded and written does not change. `--strict` (or `SP_ASSETS_STRICT=1`)
turns those drops into a failure (exit 1, the leaves named) so a CI or packaging run cannot ship a manifest with such
holes — the committed manifest's shrink guard cannot see them once the entry is already gone. The manifest may
already have been written before this check returns failure; strict mode does not roll it back.

The script is **idempotent**. A file on disk is kept, not re-downloaded, when any one of these holds:
- its size matches the ledger entry from a previous download (`.cache/assets-ledger.json`);
- its size matches the byte count recorded in research;
- no size is known, but the file passes format validation. Validation checks the PNG signature and `IEND`, the MP3 header, the sfnt header, the atlas page line, and that a skel is not an HTML error page.

Every download is written to a temp file, then renamed into place. A partial download therefore never reaches its final path.

How downloads are fetched:
- 16 connections at a time.
- Each source gets 3 attempts with exponential backoff.
- If `raw.githubusercontent.com` fails, the jsDelivr mirror (`cdn.jsdelivr.net/gh/…`) is tried.
- There is no mirror for the ArknightsAssets2 `voice` branch, because jsDelivr returns 404 for it.
- A manifest entry with fallbacks (for example an enemy icon that falls back to its base enemy's icon) only moves on to the next alternative after a **definitive 404**. When the primary fails transiently (network error, 5xx or an invalid payload after all retries), no fallback is fetched. The path is listed under `downloadErrors` in the report, and the next run retries the primary.
- A skeleton that fails to parse is deleted and removed from the ledger, so the next online run downloads it again.

The first run downloads about **548 MiB in 10,643 files** (`stats` of `data/assets.json` in 0.2.2: 574,449,900 bytes). The two 干员战斗语音 dubs are 2,674 files each, the twelve slots a battle plays for 191 operators: the Chinese one 65.6 MiB, the Japanese one 85.2 MiB (89,388,041 bytes; adding it took 107 s at about 1 MB/s from raw.githubusercontent.com). A re-run takes about 1 s. The three prep-only slots the official client uses elsewhere (干员报到 / 编入队伍 / 任命队长, 360 more files per dub, 18.4 MiB of them Chinese) are left out unless `--voice-all` is passed.

Outputs:
- `data/assets.json`: the manifest (committed).
- `public/assets/**`: art and audio (git-ignored).
- `public/fonts/*`: fonts and `fonts.css`.
- `.cache/assets-report.json`: misses, fallbacks, `droppedLeaves` (the leaves left out of the manifest for having no file
  on disk) and notes from the last run.
- `.cache/spine-info.json`: skeleton parse cache.

The run exits with code 1 if any pool operator is missing its avatar, its portrait or its Front Spine, and — with
`--strict` / `SP_ASSETS_STRICT=1` — if any leaf was dropped for having no file on disk.

Upstream indexes are cached under `.cache/`. They are downloaded when missing:
- `.cache/gamedata/excel/audio_data.json`, from `Kengxxiao/ArknightsGameData` (zh_CN).
- `.cache/ark-models/models_data.json`, from `isHarryh/Ark-Models`.

The research JSONs in `docs/research/` (03, 05, 07) define **which** ids are needed.

## What is downloaded

| Class | Source | Local path (under `public/assets/`) |
|---|---|---|
| Operator avatars, 180×180. Base, plus E2 when it exists. | yuanyan3060/ArknightsGameResource `avatar/` | `char/avatar/{charId}.png`, `char/avatar/{charId}_2.png` |
| Operator half-body portraits, 180×360 | yuanyan `portrait/` | `char/portrait/{charId}_1.png`, `_2.png` |
| Skill icons: every skill index of every planned operator (DESIGN §16 loadouts, 自选 picks) | yuanyan `skill/` | `skill/{iconId sanitized}.png` |
| Module type icons: the `typeIcon` of every module of `data/chess.json` and `data/backups.json` (the 干员调配 / 自选 module tiles when the local-client art lacks them) | AA2 `cn` `arts/ui/uniequiptype/{typeIcon}.png` (else its lower-case name: `WAH-Y` → `wah-y.png`) | `module/{typeIcon in lower case}.png` — one file per type: the official data spells one DEC X module `dec-X` and the others `dec-x`, and paths that differ only in case are one file on Windows / macOS and in a release zip |
| Enemy icons | yuanyan `enemy/`. Fallbacks: the handbook id, then the base id. | `enemy/icon/{enemyId}.png` |
| Token avatars | yuanyan `avatar/` | `token/avatar/{tokenId}.png` |
| Bond icons (the real autochess glyphs) | ArknightsAssets2 `cn` `ui/autochess/[uc]autochesscommon/arts/bondicon/`. Fallback: the camp logo. | `bond/{bondId}.png` |
| Shop item icons | AA2 `…/arts/shopitemicon/` | `item/{trapId}.png` |
| Band (strategy) icons | AA2 `…/arts/bandicon/` | `band/{bandId}.png` |
| Profession marks, sub-profession and battle-card icons | AA2 `arts/misc/profession_icons_v2_hub`, `arts/profession_hub`, `arts/ui/subprofessionicon`, `ui_battle_new/battlecard` | `prof/mark_{p}.png` (white-on-transparent sign used by 规程 shop cards), `prof/icon_{p}.png`, `prof/large_{p}.png`, `prof/battlecard_{p}.png`, `prof/sub/{subProfessionId}.png` |
| UI sprites (see below) | AA2 `ui/autochess/**`, `arts/**`, `activity/[uc]act2autochess/**`, `battle/[pack]common/sprites` | `ui/{group}/{key}.png` |
| Statistics artwork and fonts | [Official statistics template](https://ak-webview.hypergryph.com/autoChess/act1autochess) | `ui/statistics/`; fetched by asset setup, or separately with `node tools/fetch-stats-assets.mjs` |
| The 36 battle emotes and the 19 玩法说明 (tutorial) pages, which `tools/local-extract` also extracts (GitHub issue #42: without the local client a server showed default emote icons) | AA2 `cn` `ui/emoticon/theme/[uc]{themeId}/icon/{picId}.png` (`shared/constants.js EMOTE_CATALOG`) and `arts/guidebookpages/[pack]autochess/{key}.png` (1024², shown at 16:9 like the local copies) | `ui/emoticon/{dir}/{picId}.png`, `ui/guide/{key}.png` |
| Operator battle Spine (Front, Back) | fexli/ArknightsResource `spine/{id}/{id}/{Front,Back}/` | `spine/op/{charId}/{front,back}/{stem}.{skel,atlas,png}` |
| Token Spine | fexli: the default model, or else the first skin variant (`spine/{tokenId}/{variant}/Spine/`) | `spine/token/{tokenId}/{stem}.*` |
| Enemy Spine (PC build, premultiplied alpha) | isHarryh/Ark-Models `models_enemies/{key}/`, file names from `models_data.json` | `spine/enemy/{enemyId}/{stem}.*` |
| Enemy Spine that no dump carries (灼热源石虫 / 炽焰源石虫) | the local client only (`tools/local-extract/extract.py ENEMY_SPINES`, optional); never downloaded and never required: an overlay of the web alias (`enemies[id].spineLocal`) | `local/spine/enemy/{enemyId}/{stem}.*` (listed in `data/local-assets.json`) |
| Original token Spine overlays (40 summons: most 自选 summons, 凯瑟琳's 爬行号·防护单元, 凛御银灰's 风雪之眼, 香槟炸弹) | local-client extraction (`tools/local-extract/extract.py TOKEN_SPINES`, optional); the original overlay is preferred, with any listed web model retained as fallback | `local/spine/token/{tokenId}/{stem}.*` (listed in `data/local-assets.json`) |
| Pinned official in-match font faces (the canvas shop's Chinese faces: SourceHanSansCN-Bold / -Heavy, NotoSansHans-Medium; DESIGN §37.240) | the local client only (`tools/local-extract/fonts.py`): an optional local-extract group like `ui/cursor` — a full extraction attempts it, but a missing install's `Arknights_Data`, a face whose bytes fail the pinned SHA-256 or no listed face only warns and exits 0, and an absent `fonts` key is not a stale extraction. `--only font` (also `fonts`) runs the job over every pinned face; `--only font/<face>` (also `fonts/<face>`) writes that face alone, and an unknown face name exits 2. The group is rebuilt from every pinned face whose local bytes match the pinned size and SHA-256: a verified local face is kept and listed even when its source is missing or the run named another face, a local file with different bytes is never overwritten and is not listed, and non-pinned faces such as Novecento never enter it; a lone `--only font` is non-zero only when it neither wrote nor listed a face (with no `Arknights_Data` the job does not run at all). Never downloaded and never packaged (the staged release manifest drops the group, `dropStagedFonts`) | `local/fonts/{file}.otf\|ttf` (listed in `data/local-assets.json` group `fonts`, with `bytes` / `sha256` / `family` / `weight` / `kind: Font`) |
| Official trap models: 射击台 and 阻隔工事 (`trap_1105_accrate` = renderer `crate`, #663) | `arts/maps/common/trap/trap_110.ab`, `tools/local-extract/extract.py --only mesh/trap_110`; only `trap_1106_achplat` and `trap_1105_accrate`, their materials and textures. Crate: 636 vertices / 344 triangles, own UVs, 1024² DXT1 texture; battle prefab scale 0.01, X rotation −90°. Texture copies use lossy WebP quality 95. Without the crate mesh or texture the 3D board keeps `s_common_box_01` + atlas (procedural box if that mesh is absent); 2D keeps its atlas crops | `local/mesh/trap_110/{trap_1106_achplat,trap_1105_accrate}.obj`, `TX_*.png` / `.webp`, `materials.json`, `prefab.json` (listed in `data/local-assets.json`) |
| Official battlefield scenes (one per battlefield: meshes, lightmaps, albedo textures; DESIGN §15, DESIGN §30.21) | the scene bundles `scenes/activities/<season>/level_<stage>/…` (`tools/local-extract/extract.py --only scene`, optional). The client carries them only while the season runs; off season `tools/local-extract/fetch_scenes.py` downloads the bundles of the in-season version `26-04-13-12-31-42_e9b560` from the official CDN into `.cache/official-scenes/` (33 bundles, 22,801,308 bytes compressed on the Android list, md5-checked), and the materials / textures still come from the local client's theme bundles. The 0.2.5 full release zip includes the extracted files under `public/assets/local/scene/` when the maintainer extracted them before packaging; a lite zip and a source install may fetch and extract them (`node tools/setup.mjs --scenes`). The repository never stores the bundles or the extracted files. Normal, metallic-gloss and emission copies are lossless WebP (emission only when the material's `_EMISSION` keyword is on; lossy 4:2:0 was turning saturated lights grey); albedo and lightmaps stay lossy quality 95; `env` stays PNG. An extract whose manifest `scene` record is older than this version, including the previous lossless normal/gloss extract, is stale, and setup asks once. Answering yes on that version-only prompt runs `extract.py --only scene`, the same as a first extract; answering no is remembered. A partial set (some battlefields missing) still does not start that extract from a typed yes. Without a scene the 3D board draws its procedural metal tiles | `local/scene/{stageId}/scene.json`, `scene.bin`, `lm{i}.*`; `local/scene/tex/{texture}.*` (listed in `data/local-assets.json`) |
| Official battle effects (特效: the particle systems, meshes and textures of hits, projectiles, casts, status loops and skills; DESIGN §33) | the local client only (`tools/local-extract/extract.py --only fx --fx-set used`, opt-in: a plain extraction leaves them out); WebP quality 90 by default, optional `--fx-texture-format png` for lossless textures (§35.96); never downloaded; inclusion in full release zips follows `tools/package.mjs FULL_ZIP_FX` (currently on) | `local/fx/index.json`, `local/fx/textures.json`, `local/fx/prefabs/{key}.json`, `local/fx/tex/{key}.webp` or `.png` (and `tex/half/`), `local/fx/mesh/{key}.json` (listed in their own `data/local-fx.json`, not in `data/local-assets.json`) |
| BGM | AA2 `voice` branch `audio/sound_beta_2/music/**`. Top-level tracks are 第二期下半 (大厅/休整期 `act1autochess`, 开战 `act13side/m_bat_kazimierz2_{1,2}` — `_2` 无畏者 rounds 1–7, `_1` 骑士之日 from round 8). Every other season is `audio.seasons[<season>]`; a sub-version whose banks differ is `audio.seasons[<version id>]` (see BGM below) | `audio/bgm/{file}.mp3` |
| SFX (UI, battle, per unit) | AA2 `voice` `audio/sound_beta_2/**`, mapped from `audio_data.json` banks | `audio/sfx/{same sub-path}.mp3` |
| 干员战斗语音 | AA2 `voice` `audio/sound_beta_2/voice_cn/{charId}/cn_nn.mp3` (Chinese, `audio.voice`), `voice/{charId}/cn_nn.mp3` (Japanese, `audio.voiceJp`), `voice_en/` (English, `audio.voiceEn`), `voice_kr/` (Korean, `audio.voiceKr`) and `voice_custom/<wordkey lowercase>/` (the operator's own-language dub, `audio.voiceNative`: charword `voiceLangDict` entries whose `voiceLangTypeDict` `groupType` is `CUSTOM` — Italian, Russian, Spanish, Chinese dialect, German, French; the first such dub when there are several). Same file names. `--voice-lang=jp|en|kr` fills `audio.voice` from `voice/`, `voice_en/`, `voice_kr/` instead. `--no-optional-voice` skips the three extra trees. | `audio/voice/cn/{charId}/{cn_nn}.mp3`, `audio/voice/jp/…`, `audio/voice/en/…`, `audio/voice/kr/…`, `audio/voice/native/<wordkey>/{cn_nn}.mp3` |
| Fonts: Bender Regular and Light, Novecento Wide | TimWangZi/The-font-of-Arknights | `public/fonts/*.{otf,ttf,woff2}`, `public/fonts/fonts.css` |

### BGM

`audio.bgm` / `audio.bossBgm` stay 第二期下半, so an older client and an older manifest keep working. Every other season is `audio.seasons[<season>]` = `{ bgm: { lobby?, combatAlts?, unite? }, bossBgm: { [bossId]: { intro?, loop } } }`. A sub-version whose resolved banks differ from that season is its own key `audio.seasons[<version id>]` (规程 3.1.1 `act3autochess@V3_1_1` and 3.1.2 `act3autochess@V3_1_2`, the same banks); the season key keeps the earlier registry version (规程 3.1.0). `tools/assets/versions.mjs` `seasonMusicSpec` reads each non-default version's built `waves.json` `bgm` (the level's official `bgmEvent`) on its own, not from a hard-coded table: normal levels' `usedBy` rounds 1–7 and 8–13 (`combatAlts[1]` and `[0]`, the same index as `COMBAT_TRACK_SWITCH_ROUND`), boss and hidden levels by `bossId`, escaped levels as `unite`. Versions of one season whose resolved banks agree stay one season entry (both 第一期 versions). A note is only a disagreement inside one version, never between versions. The lobby bank is the activity's `sys.ON_ACTIVITY_LOADED.<season>` — never the version id — when the audio index has it. A split that does not hold inside one version is a plan note and that entry gets no `combatAlts`. Leaves use the same `bgmLeaf` / `flatBgm` path (`audio/bgm/<basename>`).

The client (`public/js/versions.js` `musicSeason`) returns the version id only when the loaded manifest lists `audio.seasons[<id>]`, otherwise the season, so an older manifest keeps reading season keys. `resolveBgm` / `uniteKeepsCombat` look up that id's table, then the season's (the id's text before `@`). A version-id table is the whole table: a boss it does not name falls through to the top-level chain, not to the season's other boss.

Current reading of the built waves (the manifest follows the data on the next asset run; until that run the committed `data/assets.json` has no version-id key):

| key | rounds 1–7 | rounds 8–13 | 联防 | lobby |
| --- | --- | --- | --- | --- |
| act2autochess (top-level, not under `seasons`) | `bat_kazimierz2_2` | `bat_kazimierz2_1` | `corrosion` | today's lobby (the activity-load bank is gone from the current audio index) |
| act1autochess | `bat_act35side_01` | `bat_act35side_02` | none (`unite: null`) | `sys.ON_ACTIVITY_LOADED.act1autochess` |
| act3autochess (规程 3.1.0) | `chernobog` | `act3mainss_bat2` | `corrosion` | `sys.ON_ACTIVITY_LOADED.act3autochess` |
| act3autochess@V3_1_1, act3autochess@V3_1_2 (规程 3.1.1, 3.1.2) | `act28side1` | `sandbox_2_bossbattle` | `m_bat_act12side_01` | `sys.ON_ACTIVITY_LOADED.act3autochess` (the activity, same file as 上半) |

第一期's leader ids use the same banks as 第二期 for the ids it has. 规程上半: `boss_1`–`boss_3` `bat_boss_ancestor`, `boss_4` `abyssalhunters`, `boss_6` `bat_boss_vtlionk`, `boss_7` `rl3boss1`, `boss_8`–`boss_10` `act2mainss_boss1` (hidden), `boss_11` / `12` / `13` / `17` `act3autochess_boss`, `boss_14` / `15` / `16` `act3autochess_hideBoss`. 规程下半: `boss_1`–`boss_4`, `boss_6`, `boss_7`, `boss_11` / `12` / `13` / `17` `act3autochess_boss`; `boss_8`–`boss_10` and `boss_14` / `15` / `16` `act3autochess_hideBoss`. Neither table has `boss_5`.

A key the chosen table does not name falls back to the top-level chain: `boss:<id>` → `bgm.boss`, `combat:<i>` → `bgm.combat`, `unite` → `bgm.combat`. `unite: null` does not fall back. [ASSUMED] 联防 then keeps that round's 开战 track — 第一期's escaped levels name no `bgmEvent`, and stopping would go silent. The title follows `musicSeason` / `startupVersion` (the stored lobby version, else 规程上半, the first regulation entry). The 盟约 entry film plays only for a 盟约 start and is timed to 盟约's lobby track; a 规程 start warms that version's lobby (`resolveBgm` of the id, else its season). Both 规程 versions share `m_sys_act3autochess_loop`. The player's own lobby file (`setLobbyTrack`) replaces the lobby track in every season. The same loop URL keeps playing, so 第一期 and 第二期's lobby (the same `m_sys_act1autochess` files) does not restart; 规程's lobby does.

The `stem` of a Spine model is the upstream file name. Two examples: `char_107_liskam` has the stem `char_107_liskarm`, and `enemy_9032_aclionk` uses `enemy_1559_vtlionk`. The skel and atlas of a model always share one stem. pixi-spine locates the atlas by swapping the extension, so this matters.

### Official operator art referenced by plugins (0.3.1)

`node tools/setup.mjs --local` also extracts official operators referenced by installed plugins but absent from
`data/chess.json` and `data/backups.json.units`. It reuses the bounded, JSON-only W5 discovery (`fx.unit`,
`origin.charId`, `art.ref`, `art.assets`, official-format ids/keys, including Forge-derived records), including
disabled plugins. Each id must also exist in `.cache/gamedata/excel/character_table.json`; a missing/unreadable
table discovers nothing. [ASSUMED] At most 256 distinct operators per installation/run, sorted by id after
deduplication and roster exclusion; the Python planner independently enforces the same cap. Other discovery limits
are documented in [PLUGINS.md](PLUGINS.md). Art-only `_1`/`_2` references resolve to the base character, as in the renderer; effect unit
ids retain exact matching. A normal startup/update setup offers a re-extraction when references or files are missing;
the answer defaults to **no**. Typed yes, `--local` or `--yes` authorizes it; `--check` and `--no-local` never extract.
A declined gap set is remembered; a changed set may ask again [ASSUMED].
The art gate runs before full extraction too: the ordinary default-yes local-client prompt does not authorize
plugin art. A direct `extract.py` full run excludes plugin art unless `--plugin-art` is passed; `--only plugin-art`
explicitly selects it. Setup adds `--plugin-art` only with the art authorization above.

The local client's `spritepack/ui_char_avatar_*.ab` supplies base/`_2` avatars; `spritepack/char_portrait_*.ab`
supplies `_1`/`_2` portraits. `chararts/<charId>.ab` supplies the `defaultskin.prefab` Front and Back renderers,
their skeletons, atlases and every page (the existing alpha merge and atlas normalization). The existing Spine
parser supplies animation roles, durations, hits and bounds. No building models, alternate skins, illustrations,
voices or gameplay records are extracted by this path.

Files go to ignored `public/assets/local/char/{avatar,portrait}/<charId>/` and
`public/assets/local/spine/char/<charId>/{front,back}/`. `data/local-assets.json` lists them in `groups` and adds
`chars[charId]` using the existing asset-record shape (`avatar`, `avatarE2`, `portrait`, `portraitE2`, `spine`).
The server merges these records into the **served** `/data/assets.json` before cosmetic layers apply. Shop cards,
details, 自选 and board models use the ordinary asset helpers; references can borrow the newly available art too.
Existing base slots win [ASSUMED]; room/personal plugin art keeps its usual priority. `data/assets.json` on disk,
gameplay data and all content hashes stay untouched. With no local operator art, the served content stays unchanged.
Registry checks and packing classify `assets.add`/`assets.override` against the original `data/assets.json`, while
resolving references against the merged manifest. Extracting an optional operator never adds an override requirement.

[ASSUMED] The gap check requires base pictures and both battle directions, plus E2 pictures when the cached official
table declares three phases; it checks the actual files too. Partial re-extraction retains earlier successful slots
and unrelated groups. Unavailable bundles leave gaps and existing fallbacks: a missing card picture or a generic
board marker if neither the plugin nor the installation supplies art. E2 helpers already fall back to base pictures.
Sprite read/decode/write failures are logged per object; later valid sprites in the same bundle are still extracted.
Restart/reload after extraction to refresh the page's cached manifest. A static host without the Node manifest view
does not merge these extra operator records.

For an isolated extraction (no writes to the installation), supply **both** output paths and an installation root
containing the plugin JSON and roster; `--only plugin-art/<charId>` narrows the discovered references:

```bash
.venv-extract/bin/python -B tools/local-extract/extract.py --only plugin-art \
  --plugin-root /tmp/operator-check/install --out /tmp/operator-check/art \
  --manifest /tmp/operator-check/local-assets.json
```

`--game <install dir or AB root>` selects a local game explicitly; otherwise the existing local-install detection applies.

### Re-extracting scenes after an update

Regulation has ten maps (`act3autochess_m01–m06`, `m09–m12`). The exporter writes the three original
MapGraphic prefabs intact as `sub_01`, `sub_02` and `sub_03` in a `pieces` scene. The regular view shows the
right-hand preview, 联防 shows its single native bench row, and Boss uses its own piece. The `arena` records
place each piece and its devices in the 19×21 client grid used for the battle.
Native concealment, infection and mire effects continue to follow the visible tile and its depth. MAP10
exports the cannon as an independent device model. The Regulation manifest record marks `layout: 'pieces'`
so setup can identify an installed composite extract and request the new assets. The metal board is used
until a compatible scene pack is available.

For an isolated single-map import (the output and manifest must both be outside the installation):

```sh
npm run check:local -- --small <extract-venv>/bin/python tools/local-extract/extract.py \
  --game '<current client install or AB root>' --only scene/act3autochess_m09 \
  --out .state/regulation-scenes/art --manifest .state/regulation-scenes/local-assets.json
```

Extraction is serial and bounded; do not run it alongside builds, simulations or browsers. The current client must
carry all three pieces and their dependencies. The archived `fetch_scenes.py` download still covers the old eleven
scenes, and does not supply missing Regulation prefabs. Shared `scene/tex` entries survive a single-map merge.
Exactly these ten new scene JSON paths are accepted by the standard resources / ZIP / fingerprints chain.

Scene extraction version **6** preserves opaque albedo RGB beneath zero alpha and includes native tile-depth metadata. The fork retains its version-2 composite layout; the renderer also understands upstream version-1 whole-piece packs. Version 4 removed exact redundant renderers (GitHub #684, DESIGN §34.24).
The official Android `26-04-13-12-31-42_e9b560` m03 scene contains both a base rock (renderer 2048) and its
`HIDDEN@1` copy (2193); static batching gives the base a different mesh buffer and lightmap UVs. **[ASSUMED]**
The maintainer's 2026-10-17 correction keeps the normal bake: all submeshes, oriented triangles, UV0, colours,
materials/textures, extra UV channels and other renderer state must agree; world matrices, positions, normals
and tangents use an absolute
`1e-6` tolerance for float32 baking. Partial overlaps and different objects stay. A surviving renderer must also
cover the removed copy's visibility (the same group or the always-visible base). Bake preference and stable-id
ties are described in §34.24; deletion is a remake art correction, not an official activation rule.

After updating, run `node tools/setup.mjs --scenes`, or answer a typed **yes** to setup's existing version-only
re-extraction prompt. Version-3 scenes still load but contain the redundant geometry; replacing code alone does
not repair already extracted files. A missing-scene/partial set retains the existing explicit `--scenes` / `--yes`
gate. Legacy `scene.json` remains version 1; Regulation composites use mesh version 2. Both use manifest `scene` record version 6.

For inspection without replacing installed assets, the local extractor already supports **both** output options:

```sh
.venv-extract/bin/python -I -B tools/local-extract/extract.py --only scene \
  --out /tmp/grok-r48-p2/scene-extract/local \
  --manifest /tmp/grok-r48-p2/scene-extract/local-assets.json
```

Use the project's existing extractor venv (on Windows, `.venv-extract/Scripts/python.exe`). `--game <install dir or AB root>`
overrides the local-install discovery (including the configured CrossOver Arknights bottle); `--scenes <AB root>`
overrides the archived scene-bundle search before `.cache/official-scenes/*`. **Both** `--out` and `--manifest`
must point into scratch: `--out` alone still writes the default `data/local-assets.json`. Each scene logs its
drop count, and every deletion names both renderer ids, object paths, groups and triangle count. These files
remain local; no official scene bytes belong in git or fixtures.

Client 2.8.01 names an AssetBundle `<stem>.<6 hex>.ab`. Older clients, including the iOS build, keep `<stem>.ab`. `tools/local-extract/bundle_paths.py` resolves every logical path and glob in the extractor, so both layouts open. When the requested path exists it is used. Otherwise the plain file wins when both names are present, and a plain-named client is read as before. When several hashed copies of one stem exist and the plain file does not, the lexicographically greatest 6-hex suffix wins. [ASSUMED] That suffix is a content hash, not a version number; a normal install has one file per stem. The CAB index (`.cache/ab-cab-index.json`, version 2) includes a fingerprint of the `.ab` names, so a renamed bundle is scanned again. Container indexes under `.cache/fx/` stay keyed by the actual relative path, size and mtime.

### In-match UI themes

The three official AUTOCHESS_SKIN themes — `ac_n_initial` 卫戍协议终端 (规程's default in-match look), `ac_n_iron` 乌萨斯齐心团 and `ac_s_closur` “全能的”可露希尔 — extract only with `tools/local-extract/extract.py --only theme` or `--only theme/<id>` (`tools/local-extract/autochess_themes.py`). The release packages carry `ac_n_initial` and `ac_n_iron`; `ac_s_closur` is held back and offered as an importable pack (`tools/package.mjs --theme-packs`; [THEMES.md](THEMES.md), history §37.232). A plain extract does not touch them, and they are not in `expected_local_groups`.

```sh
python tools/local-extract/extract.py --only theme \
  --themes <backup-or-ab-root> \
  --out <scratch> \
  --manifest <scratch>/local-assets.json
```

`--themes` is the bundle root with `ui/autochess/autochessvariantskin/[uc]<id>.ab`, the outer thumbnails in `[uc]autochessouter.ab`, and the voice packs (`audio/sound_beta_2/voice_cn|voice|voice_en|voice_kr/<id>.ab`, or `audio/autochess_skin_se/<id>.ab` for a theme whose one voice pack is a sound-effect bundle); it may be repeated, and the first root that has a bundle wins. Bundle names are matched without the content hash the 2.8 Windows client puts before `.ab` (`[uc]ac_s_closur.759d59.ab`; `autochess_themes.py` `bundle_key`). `--game` is only for a dependency the theme bundle does not carry. Both `--out` and `--manifest` must point outside the repo: official art is never committed. `--out` alone still writes the default manifest.

Each theme is `<out>/themes/<id>/`: `theme.json` (spTheme 1 — the 14 `skinColorDataDict` colours, restyled slot images, nine effect banners, voice lines by `placeType`, plus the hub slots and an optional `character`), `layout.json` (every prefab's RectTransform, Image, Text, CanvasGroup and animation clip names, plus the chess-frame, level-icon and shop-level hubs), `thumb.webp`, `preview.webp`, `sprites/*.webp` (lossless; PNG only if WebP fails; a tight mesh is padded back to the sprite rect), `voice/*.mp3` (the Chinese lines: `voice_cn/`, else the sound-effect bundle), `voice/<dub>/*.mp3` (every other dub the client holds — `jp` from `voice/`, `en`, `kr` — with the Chinese clip names, listed in `theme.json` `voiceLangs`; the CN client of 2026-11 has Japanese for `ac_s_closur` only, [THEMES.md](THEMES.md) "Dubs") and `spine/*` (text skeleton, atlas, page PNG). A slot whose prefab or sprite belongs to another theme is left out of `theme.json`. [ASSUMED] A prefab slot's image is a named plate when the slot lists one (countdown back, ready face, open shop button, HUD board), otherwise the largest background or frame, and a theme with no `skinSoundPreviewDict` reuses the clip-to-trigger rows of a theme whose voice ids match. Unity's sprite border (left, bottom, right, top) is written as a 9-slice `[top, right, bottom, left]`.


A `--only shopdocs` run also writes the skin's board trap (`skinTrapId`; only 可露希尔's `trap_2000_acclsr` so far) into `trap/` of the same group with `tools/local-extract/skin_trap.py`: `trap/trap.json` (format `sp-board-trap` 1 — files, facing groups, the Animator's state machine) and the prefab descriptor, meshes and textures in the FX format (DESIGN §33; THEMES.md 「The board trap」, §37.456). The trap's model sits in the hot-update tree (`arts/maps/common/trap/trap_200.ab`), which the shopdocs run's CAB index reaches; a plain `--only theme` run leaves `trap/` out. Like the rest of the group it stays out of the repository and the main zips.
Hub rows copied into `images`: `chess_frame_hub` → `chess_frame_normal`, `chess_frame_level_five`, `chess_frame_level_six`; `chess_level_icon_hub` → `chess_level_icon_1`–`6` (`chess_level_icon_0` is not a slot); `player_detail_shop_level_hub` → `shop_level_1`–`6` (the level card `.lvcard`). `shop_level_text_hub` is not copied. `shop_main` is omitted unless the shop prefab has a plate at least 480×150 that is not a shadow, deco strip, or the end-card character — the named sprites (`bg_open`, `btn_big_close`) are that ~200px card. [ASSUMED]

`character` is optional. `ac_n_iron` is `{ "image": "sprites/char_2.webp" }` (the unfolded `group_bg/char` portrait, 127×157). Two sprites are named `char`; `sprites/char.webp` is the other texture, not the portrait. `ac_n_initial` is the UI Spine `trap_1096_acshopup` with `anims.idle` `Idle` and no voice map. `ac_s_closur` is `ac_s_closur_spine` with `anims.voice` from `skinVoiceAnimDict`, clip stems lowercased (`cn_001`), and only when that animation is on the skeleton. Data version 79.2.0. `ac_s_closur`'s board character is `trap_2000_acclsr` (its shop trap); the pack includes the UI Spine shipped in the theme bundle, and does not extract that trap: it is a 3D prefab (meshes, a skinned mesh, an Animator and particle systems) in the battle token package `pkgrps/btl_pfb_tokens_*.ab`, not in the theme bundle. The official effect preview shows the trap as the theme bundle's picture `arts/effectpreview/special_desc_trap` (148×150), exported with the other sprites as `sprites/special_desc_trap.webp`; layout.json `spine.board.preview` names it, and the theme screen's 效果预览 draws it (§37.404).

### Official outfits and the picture gallery (§37.331, §37.351)

Two opt-in jobs of `tools/local-extract/extract.py` (`tools/local-extract/skins.py`, ported from PR #776 by @xcdoge).
Like `fx` and `theme`, a plain extraction leaves them out and `expected_local_groups` does not list them, so no
installation goes stale and setup never asks for them. Neither writes `data/local-assets.json`: the client loads none of
this by itself, and the served manifest and the predownload stay as they were. Both read the client as every other job
does: the LZ4AK decoder `aklz4.py` registers for its one compression flag, and a Windows client's hot update over its
packaged bundles (`bundles.client_bundles`).

```sh
.venv-extract/bin/python -I -B tools/local-extract/extract.py --only skins [--only skins/<charId>] \
  [--skin-table <skin_table.json>] [--limit N] [--out <dir>]
cp -R out/local-extract/skins/local-skins* plugins/    # each part is a cosmetic plugin; extract.py already packed it
.venv-extract/bin/python -I -B tools/local-extract/extract.py --only library [--only library/<kind>] [--limit N] [--out <dir>]
```

**Outfits** (`--only skins`). Every alternative outfit of an operator in the installation's `data/assets.json`
(`--plugin-root`), or of an operator that `--only skins/<charId>` names. An alternative outfit is a `skin_table.json`
`charSkins` id with `@`; the default outfits `#1` / `#2` and the patch forms' defaults (`char_1037_amiya3#2`) are the
operator's own art. `--skin-table` defaults to `.cache/gamedata/excel/skin_table.json`, which setup does not download:
put the official table there (Kengxxiao/ArknightsGameData `zh_CN/gamedata/excel/skin_table.json`) or pass the file. An
outfit dresses its `tmplId` when it has one, else its `charId`: 阿米娅's patch forms (`char_1037_amiya3@sale#13` dresses
`char_1037_amiya3`, the id of the remake's record and of `skinpack/char_1037_amiya3.ab`). Each outfit, by the official
fields:

| Record field | Official source | File in `<charId>/<outfit>/` |
|---|---|---|
| `avatar` | `avatarId`: that Sprite of `spritepack/ui_char_avatar_*.ab` | `avatar.png` |
| `portrait` | `portraitId`: that Sprite of `spritepack/char_portrait_*.ab` | `portrait.png` |
| `illust` | `illustId`: the UI Image of `arts/characters/<charId>/<illustId>.prefab` in `skinpack/<charId>.ab` (not `sp_illust_*` or the dynamic 立绘), padded back to its sprite rect; an `_AlphaTex` of the Image's material is merged in | `illust.webp`: lossy quality 90 with lossless alpha [ASSUMED, the guide pages' setting: 5.8 MB as PNG, 0.95 MB as WebP for one 2560² 立绘]; PNG without WebP support |
| `spine.front`, `spine.back` | `battleSkin.skinOrPrefabId`: the battle prefab `battle/prefabs/skins/character/<charId>/<id>.prefab` of the same pack, whose Spine renderers named `Front` and `Back` are the two faces (`prefab_spine_nodes`: the node decides, never the order, and both skeletons share one name); one renderer named `Spine` is the front of a one-sided model (浊心斯卡蒂's outfits) | `front.skel`, `front.atlas`, `front.png` (`front_2.png` …), `back.*`, by `write_spine`: straight pages with their `[alpha]` merged in and no `pma` (#668), the atlas's page lines rewritten to the files |

An outfit whose `battleSkin.skinOrPrefabId` is `DefaultSkin` gets pictures only: the picker's 「仅更换头像与立绘」, the
battle model staying the operator's own (docs/SKINS.md "Picture-only outfits"). [ASSUMED] An outfit whose official
model this client lacks is left out (logged), not worn as pictures only; a missing picture only leaves its field out.
`name` / `group` are `displaySkin.skinName` / `skinGroupName` (1–64 / 0–64 characters). The outfits keep
`displaySkin.sortId` order [ASSUMED], at most 64 per operator (docs/PLUGINS.md §9).

**Summons.** The same job writes the summon (token) outfits the selected outfits bring: the official
`charSkins[*].tokenSkinMap` of an outfit the run selected gives `tokens[<tokenId>].skins[<the owner's skin id>]` in the
same part's `skins.json`, with the model from the `tokenSkinId` prefab of `skinpack/<tokenId>.ab` (a `token_*` pack
whose file name is the token id; Front / Back by node name), the 180×180 avatar from `spritepack/ui_char_avatar_*.ab`
(a client without that Sprite leaves the `avatar` out and the summon's own is the fallback), and no voice slot; the
record's `name` / `group` are the owner outfit's. An appearance is written only for an owner outfit the run selected
(`--only skins/<charId>` includes that operator's summons, and `--limit N` counts operator outfits only), one summon
takes at most 64 (the first 64 in official order, warned). Two of the official appearances belong to units that have
no model by design: `token_10039_ulpia_block_epoque#48` is the 「[从不混淆的方向](https://prts.wiki/w/%E4%BB%8E%E4%B8%8D%E6%B7%B7%E6%B7%86%E7%9A%84%E6%96%B9%E5%90%91)」 that 乌尔比安's 「必须开辟的通路」 leaves on the original tile, and `token_10055_phatm2_mndclv_sightseer#4` is 酒神's 「[迷狂牢笼](https://prts.wiki/w/%E8%BF%B7%E7%8B%82%E7%89%A2%E7%AC%BC)」 from 「空剧场」. Their prefab has no
SkeletonData, so the run skips them by name; that is expected, not a missing extraction. 11 of the 59
summons are not among the 60 `token_*` entries of `data/assets.json`, so the parts ask for `assets.add`; the other 48
are `assets.override`. docs/SKINS.md "Summons follow their owner's outfit (token skins)"; DESIGN §37.351.

Both jobs write under `--out` when it is given, else under `out/local-extract/`: a scratch folder git ignores, which
the server neither serves nor hashes (everything under `public/assets/` is served to every player and hashed in the
background by `server/http/assetIndex.js`). They stage their files in a hidden `.staging-*` folder beside the
destination and rename them into place, so the files never pass through a RAM-backed `/tmp`; a stage an interrupted
run left is removed by the next run.

The output is `<out>/skins/local-skins/`, by default `out/local-extract/skins/local-skins/`: the source folder of a
cosmetic plugin. Its `plugin.json` (manifest 2, `scope: ["personal"]`) asks for `assets.override` when the operators
and summons are the installation's and `assets.add` for any other; its overlay is the file `skins.json`
(`chars[<charId>].skins[<skinId>]` and `tokens[<tokenId>].skins[<owner skin id>]`), not inline: the manifest reader takes
an inline `assets` text that ends like `.ext` for a file path, and official outfit names do (日晒 SS.SP, the series i.t).
Its description names the summon outfits when the part holds any, and a part that holds summons alone is packed and
checked like any other (docs/SKINS.md "Summons follow their owner's outfit").
An outfit's folder is the
part of its id after `@` with `@` `#` `+` turned into `_` (plugin file names, docs/PLUGINS.md §5); a second outfit of
one name gets `_2`. A later run keeps the folder an earlier run gave each outfit (a new outfit takes a free name), so
two outfits of one plugin-safe name (`a#1`, `a+1`) never swap folders when the official order changes. One plugin holds at most 200 MiB, 5000 files and 2000 folders, so an outfit that would take a part
past one of them goes to the next part with room or a new `local-skins-2`, `-3` … (the CN client of 2026-11-06: 342
outfits of 221 operators, 690 MiB in two parts, extracted in 4.5 minutes). A later run replaces the outfits it
extracts in their parts, keeps the others and rewrites the parts it changed. After writing every part's `plugin.json`
and `skins.json` the extractor runs `node tools/plugin.mjs pack` on each changed part (the lock and the check), reading
its output as UTF-8 whatever the locale's code page; a pack that does not run or fails is a warning with the command
to run by hand. To use the outfits, copy the part folders into `plugins/`
(or `pack --zip` and `install` them); each player then switches them on in 设置 → 外观插件.

**Gallery** (`--only library`): `<out>/library/opillust/` (the Image of every `illust_*` prefab of `chararts/*.ab` and
`skinpack/*.ab`, the default and the outfit 立绘, encoded as above), `opportrait/` (every Sprite of `char_portrait_*.ab`),
`opavatar/` (every Sprite of `ui_char_avatar_*.ab`, summons included) and `library/index.json`
`{ format: 1, kinds: { <kind>: { <official name>: { path, w, h } } } }`. Each kind has its own set of names: an avatar
and a portrait of one name are both written, a second copy of a name within a kind is not. File names are plugin-safe
and never collide (`illust_char_002_amiya_1+` becomes `illust_char_002_amiya_1_2` beside `illust_char_002_amiya_1`), and
a kind is replaced as a whole once it wrote a picture. Nothing reads it: it is a gallery for the server's owner, for
example for a cosmetic plugin made by hand.

Neither folder is committed (`/out/` and `public/assets/` are ignored) or shipped: no package reads `out/`, and when
`--out public/assets/local` puts them under the served art, `tools/package.mjs` `LOCAL_ONLY_ART_PREFIXES` holds
`public/assets/local/skins/` and `public/assets/local/library/` back from every package (`localOnly`). Official art
stays on the machine that extracted it.

### Id scope

Since 0.3.2, `tools/assets/versions.mjs` reads every installed official build in `shared/versions.js` and plans their
union by charId / enemyKey / iconId. A chess id is not an art identity: the same id can name different operators in
different seasons. Backups, DIY forms, summons, all skill icons, modules, items, bands and bonds participate too.
The required avatar / portrait / Front check covers the whole union. `--add-only` preserves existing manifest values
as well as files; only new entries, the content hash and statistics change. This keeps today's presentation stable
when filling an earlier season's gaps (history §35.109).

Renderer composites follow the same identity rule (§36.3): `ItemView` passes the resolved icon URL to
`itemTexture`, whose cache also includes image readiness and frame colour. Never use an item chess id for that
page-lifetime cache: `chess_item_2_07_e_a` names 迅捷作战粮 in 第一期下半 and 见钱眼开玩偶 in 第二期下半.
Equipped-item pips already use icon URLs; operator/enemy/summon diamonds include their picture URLs. Renderer
stand-in and DIY record caches validate their source chess/backups objects before reusing a composition.

To fill gaps from an installed official client without downloading art:

```bash
python tools/local-extract/extract.py --only versions --game <client-or-bundle-root>
python tools/local-extract/extract.py --only fx --fx-set used --fx-add-only --game <client-or-bundle-root>
node tools/fetch-assets.mjs --offline --add-only
node tools/assets/coverage.mjs --files --fx
```

`--only versions` stages missing portraits/avatars, default Front/Back models, enemy models and icons, skill/module
icons and strategy/item/bond icons; it copies only absent files into the shared asset tree. A full local extraction
also runs this job. The six earlier-only enemy models are part of the regular local enemy extraction and freshness
contract. FX discovery reads every version's roster. `--fx-add-only` crawls units absent from the existing index,
adds their missing effect prefabs and keeps the existing units/skills/projectiles/prefabs; it never prunes the set.
It can retain legacy projectile records beside current records (`rolesVersion: 1` marks newly extracted projectile
role metadata); the runtime continues to read legacy behaviours. `--fx-units <id1,id2>` (round 85) crawls units the
index already has again: their unit, skill and skin records are replaced, a projectile joins when the set lacks it,
and only the effect prefabs the set lacks are exported — how an index extracted before an extractor change gets the
change for a few units (`--fx-units char_4247_oxi`: 塔露拉 S3's projectile, which buff templates fire, history
§37.354). Both additive runs keep the set's generic keys and, run on a hand-staged bundle tree without its own
`hot_update_list.json`, the set's client label (docs/design/vfx-format.md §33.1). When working in a shared asset tree, stage the FX
output with copies of the manifest-selected FX index, texture index and `data/local-fx.json`, then publish absent
files. If shared indexes must also stay untouched, give the merged indexes new names (for example
`index-<sha256-prefix>.json` and `textures-<sha256-prefix>.json`) and point the worktree's `data/local-fx.json`
`groups.fx` entries to them. The browser, coverage tool and asset fetcher follow those manifest paths; legacy
installs without that manifest still use `fx/index.json`. The full package and asset pack read the resulting
three manifests normally. Keep the worktree's local manifests as regular ignored files when another checkout's
manifest is symlinked: publishing new art does not authorize rewriting the other checkout's manifest.

MAP10's `trap_196_cnnon` and eleven `trap_cnnon_*` prefabs are included in the sample/used selection (including the
independent landing marker `trap_cnnon_lockon`, confirmed by the supplied official clip). Explicit cannon
keys also crawl its bound mount points and four projectile records, preserving the prior index on a keys-only run.
The frame mesh is static; the separate attack FX carries its animation clip. Runtime registration and remaining
recording calibration are documented in [the cannon research](research/salt-cannon-20261119.md).
The Windows install root is accepted directly: `bundles.py` overlays downloaded hot-update bundles on packaged
StreamingAssets by the current client manifest. `--only versions` also fills missing audio clips from the same
version-aware sound plan, without replacing existing audio. Unavailable optional bundles are reported explicitly.
Review real clip differences before using `--local-spines` to replace committed enemy/token metadata.
On this repository's Linux development machine, run heavy extraction/build/browser commands through
`npm run check:local -- --small <command>`, use `--fx-jobs 1`, and keep them serial (see LOCAL_TESTING.md).

The official `character_table.skills[].overridePrefabKey` is recorded as a unit-local skill alias, so 万顷's shared
S1 skill id selects `skchr_wanqin_1` without replacing that shared skill for another operator.

`node tools/assets/coverage.mjs` checks declarations without requiring official files, suitable for CI.
`--files --fx` additionally checks local files and the extracted effect index. `--json=<file>` and
`--markdown=<file>` write the full per-record inventory. Documented current-version fallbacks (effect-only summons,
one-facing models, the `enemy_9016_acstmr` icon and escaped-stage shared boards) are explicitly labelled, not counted
as newly missing assets. Full illustrations and alternate outfits remain optional cosmetic-plugin art for every
version; base/E2 avatars and half-body portraits are mandatory where the data selects them.

Faction icons are included for every official version (`factions.json` → `assets.ui['enemyTypeIcon/<icon>']`),
including regulation's `critic_icon` and `reborn_icon` (致命／复苏). These two extend the older seven-icon research
catalogue through `UI_EXTRAS`. Missing local files are planned from the `autochessouter.ab` Sprite bundle by
`tools/assets/versions.mjs`, into the same `public/assets/ui/enemyTypeIcon/` paths used by the normal downloader.
They participate in the existing asset manifest, fingerprints, preload, ZIP and CDN handling; `coverage --files`
checks the actual files as well as their manifest entries. A file left only in an extraction sample or local/outer
does not satisfy the canonical faction URL.

Windows/CrossOver hot updates live at `Arknights_Data/PersistentData/Bundles/`, with the same relative names as
`StreamingAssets/AB/Windows/`. `extract.py` overlays the active `hot_update_list.json` and downloaded
`persistent_res_list.json` on the packaged index in a temporary linked tree. Matching resource `hash` values select
downloaded replacements or unchanged packaged dependencies; when a `hash` changed, the file's `md5` — the value the
client verifies a download against — decides, so a rebuilt or repacked bundle whose bytes are identical is still
read. File mtimes do not select a release. Removed bundles, stale cached copies and unavailable changed bundles are
excluded. The original install is never written. The November client is base `26-10-20-11-10-38-04170990` plus hot
update `26-11-06-12-42-25-70182449`.

- **Operators:** the pool, hidden chess, backups and DIY picks of all installed official versions, keyed by charId (`tools/assets/versions.mjs`). The installed five-version union has 269 operators, all with Front models and 264 with Back models; bards, 安洁莉娜 and “暴躁铁皮” (`char_618_acrbot`) use one facing. The plan supplies base/E2 avatars and half-body portraits, default battle Spine, every skill icon and skill sound, and sub-profession icons. Extra identities use the established `patternOperator` URL patterns.
- **Tokens:** the union of each version’s `tokens.json` and backup/DIY summons. The manifest has 60 `token_*` entries; char/enemy-backed summons resolve through those identity tables. Pictures and available default models come from the normal plan, supplemented by the official local-client overlay ("Token models from the local client"). Five effect/marker tokens have no separate Spine and keep that documented presentation.
- **Enemies:** 352 manifest identities across the five installed versions. 心烛 remains without an entry. The set is the union of:
  - the 07 enemy list;
  - every enemy in the `act1autochess_*` wave, boss and 联防 levels that act2 modes use (from `05-maps.json`; the tutorial is excluded);
  - the bosses (`boss_1..10`);
  - the closure of their summons (`randomEnemyAttribute` spawns and blackboard `enemy_key` references);
  - every key of the installed versions’ `enemies.json` (built by `tools/build-data.mjs`, when present), which adds for example the enemies swapped in by 机变 effects;
  - the bosses' handbook/model ids, such as `enemy_1559_vtlionk`;
  - enemy units spawned by operator kits (research 03 skills/talents). For example, 隐德来希's default S3 summons 心烛 `enemy_5601_entlec` through the talent key `take_extra_enemy_key`. 心烛 has no icon and no Spine in any dump, so it has no manifest entry: it is reported as a miss, and the client must draw a glyph.
- **Extra tokens:** any `token_*` key of an installed version’s `tokens.json` that research does not list gets the default avatar and Spine locations.
  - The non-token summons in that file (`enemy_9012_acloon` 炎佑, `char_605_cmedic`, `char_613_acmedc`) are found under `enemies` and `chars`.
- **Skill icons:** every skill index of every planned operator (the default one first; DESIGN §16 loadouts, the 自选 picks' three skills): 633 icons across the five installed versions.
- **UI:**
  - every group from `07-assets.json → autochessUi`: rarity, elite and chess-level sprites, the shop panel and cards, HUD, bond board, equip slot, round dialog, band choose, settlement, prepare backdrop;
  - `arts` (rarity stars, elite icons, the camp logos of pool nations, the loading illustrations used by the act2 modes, battle common sprites, act2 entry backdrops and season logo, item rarity frames);
  - extras (`tools/assets/plan.mjs UI_EXTRAS`): mode choice art, battle-ready backdrops, battle UI (speed, pause, HP slider, attack range, boss avatar frame, skill ready), `empty_skill`, the 机变 panel and cards, the equip-replace dialog, the bond detail dialog, the prep-ready panel, stage-info titles, the 36 battle emotes (`emoticon/{dir}/{picId}`) and the 19 玩法说明 pages (`guide/{key}`) — these two keyed by the group and name of `data/local-assets.json`.

## Post-processing

- **Atlases** (research 07 §5.3):
  - Insert `size: W,H` right after each page name. fexli atlases omit it; the value is read from the PNG header. An existing size that disagrees with the PNG is corrected.
  - Ark-Models enemy atlases get `pma: true`, because their textures are premultiplied. pixi-spine reads this and sets `ALPHA_MODES.PMA`.
  - Page names are sanitized to safe file names.
  - All of this is idempotent.
- **Skeletons:** every `.skel` (Spine 3.8.99 binary) is parsed in Node with `@pixi-spine/runtime-3.8`, the parser the client ships.
  - The parse extracts animation names and durations, event names, `OnAttack` times per animation, and bounds.
  - Attachment paths are checked against the atlas regions.
  - Then the animation-role resolver runs. See `tools/assets/anim-roles.mjs` and research 07 §5.4.
  - An operator's skills take their clips from the official client, not from the names (DESIGN §37.543):
    `tools/assets/operator-clips.json`, one row per skill of the 270 operators with a model, applied by
    `tools/assets/operator-clips.mjs` over the resolver. It holds names only. `tools/local-extract/skill_clips.py` writes
    it from a local client: the skill prefab (`battle/prefabs/[uc]skills*.ab`: the cast abilities' `_animKey`, a held
    begin / loop / end, the mode it switches to), that mode of the character prefab (`charpack/<id>.ab`: its attack's
    clips and the animator hooker's `_replaceAnimPairs`) and the skin's key → clip table (`chararts/<id>.ab`
    `_animations`, `_mixSettings`). Run it after a client update that adds operators, then `npm run assets`:

    ```bash
    .venv-extract/bin/python -I tools/local-extract/skill_clips.py --out tools/assets/operator-clips.json --casts tools/assets/operator-casts.json
    ```

    `--casts` writes how each skill that plays one clip once is timed (the ability's `_timeMode`: 1 its clip's length, 2 its `_cooldown`, 3 a number of the skill's; `_maxAnimScale`,
    `_selectTargetTiming`, `_additionalTimes`, `_waitAttackEventForAllAttacks`; DESIGN §37.548): the role carries it as
    `timing`, the data build turns it into `skillCasts` (DATA.md §2).

    The name rules stay for a skill without a row (seven whose prefab the client's bundles lack), for summons and for a
    plugin's operators; an outfit takes its operator's roles wherever its skeleton has the clips (`public/js/assets.js
    outfitEntry`; the client's tables of 350 outfits name the same clips but for four).
  - A web enemy model whose clip names mislead the resolver gets the roles of its official battle prefab
    (`tools/assets/spine.mjs PREFAB_SPINE_ROLES`, read from the local client's `battle/enm_pfb_*.ab`: the prefab's anim
    key → clip table and the clip its Spine starts on): 普通囚犯 / 老练囚犯 start on their grey `*3` set (【禁锢】), not
    the unnumbered red one (【解放】) the names point to. 盐风主教昆图斯, 假想敌：胄 (both records) and 阿利斯泰尔 get
    `skills` per data slot from their EnemySkill abilities' `_animKey` (fx/index.json `units.<key>.skills.*.abilities`):
    the resolver's "Skill_n = slot n−1" swapped 大潮 / 崩坍 and gave 死亡集群 `Skill_2` for `Skill_3` (0.3.2, history
    §35.19). The same table covers 泥岩 (its two slots swapped), “自在” (CrossAttack `Skill_01_02`), “斩胄之剑” / “破胄之锤”
    (`Launch_Begin` / `Back_End`), 锏 (`A_Skill2` / `B_Skill2`) and, as `strike` slots (an attack-class skill whose
    attack plays the clip, design/client.md §9), 杰斯顿·威廉姆斯 (`C1_Skill` / `C2_Skill`) and “碎铳之簧” (`Skill_b` /
    `Skill_c`) (history §35.48). 后兽 (矩兽's linked enemy in the handbook; the 规程 fight no longer fields it, history
    §37.392) maps Blink to `Skill_B`, Punishment to `Skill_A` and GlobalDoom to `Skill_2_A`; its switch names
    `Translate`, which is not a skeleton clip, so slot 0 keeps `Idle_A`
    [ASSUMED]. A single numbered clip is still a slot map: 无畏掷弹兵 and 马特奥的近卫 each name `Skill_1`.
    A slot whose ability names no clip keeps the resolved one, marked in the table
    ([ASSUMED] for 自在's 破桎而出). `test/enemy-skill-clips.test.js` compares every enemy slot the sim casts with the
    official animKey when the effects index is extracted. `applyRoleFix` checks every clip of a `skills` map; a fix naming
    a missing clip keeps the resolved roles.
- **Fonts:** OTF/TTF files are converted to WOFF2 by a built-in encoder (`tools/assets/woff2.mjs`: Brotli with null transforms).
  - Its output was verified lossless against Google's reference `woff2` decoder.
  - `fonts.css` lists WOFF2 first and falls back to the original file.
- The default fetch pipeline still produces PNG. The optional branch-wide shrink converter has been removed
  from main. Existing WebP/explicit `.webp.atlas` manifests and raw PNG/atlas URLs remain readable for deployed assets.
  The upstream local extractor is unchanged: `extract.py --webp` produces board/guide copies without the client
  (board color q95, normal/data maps lossless, local guide q90), and keeps PNGs for `tools/crop-board-atlas.mjs`.
  Do not manually reuse a PNG fingerprint for different WebP bytes.



## Manifest schema (`data/assets.json`)

All paths are URL paths relative to the site root, for example `/assets/char/avatar/char_002_amiya.png`. **Only entries whose files exist on disk are emitted.** When a key is missing, the client should use its fallback (research 07 §5.6).

```js
{
  version: 1,                       // schema version
  hash: 'a1b2c3d4e5f6',             // content hash (cache busting)
  generator: 'tools/fetch-assets.mjs',
  stats: { files, bytes, chars, charsWithBack, enemies, enemiesWithSpine, tokens, tokensWithSpine,
           spineModels, bonds, items, bands, skills, modules, ui, sfxUnits, voiceChars, voiceJpChars,
           voiceEnChars, voiceKrChars, voiceNativeChars },
           // voiceEnChars / voiceKrChars / voiceNativeChars count the extra dubs; 0 until those trees are fetched
  chars:   { [charId]: { avatar, avatarE2?, portrait, portraitE2?, illust?, spine: { front: Spine, back?: Spine },
                         skins?: { [skinId]: { name, group?, avatar?, avatarE2?, portrait?, portraitE2?, illust?,
                                               spine?: { front: Spine, back?: Spine },
                                               voice?, voiceJp?, voiceEn?, voiceKr?, voiceNative?: { …the slots of `voice` } } } } },
                         // voice…: the outfit's own lines by dub and slot, played while it is worn (docs/SKINS.md
                         // "Outfit voices", #733); a slot it lacks is the operator's line
                         // illust: the full illustration (立绘) a detail view shows; skins: one record per appearance,
                         // keyed by the installation's own skin id (char_4058_pepe@sightseer#2; a cosmetic plugin writes
                         // the same map, docs/PLUGINS.md §9). Neither is emitted today: the committed manifest has no
                         // such picture and no per-skin art, so a plugin's write and not a build fills them
  enemies: { [enemyId]: { icon, spine?: Spine, spineAliasOf?: enemyId,
                          spineLocal?: { group, skel, atlas, textures, …Spine } } },
                          // spineLocal: an optional local-client model; file names in a data/local-assets.json group,
                          // not URLs, and always emitted (independent of the disk) — "Enemy aliases" below
  tokens:  { [tokenId]: { owner: charId|null, avatar?, spine?: Spine, spineVariant?: string,
                          spineLocal?: { group, skel, atlas, textures, …Spine } } },
                          // spineLocal: as for enemies — "Token models from the local client" below
  bonds:   { [bondId]: url },       // white glyphs; tint in CSS/canvas
  items:   { [trapId]: url },
  bands:   { [bandId]: url },
  skills:  { [iconId]: url },       // iconId = skill_table iconId ?? skillId
  skillsById: { [skillId]: iconId },
  modules: { [typeIcon]: url },     // module type icon (uniequip typeIcon, e.g. 'sol-x'): public/js/screens/loadout.js
                                    // moduleIconOf after the local-client art
  ui:      { ['group/key']: url },  // e.g. 'hudPanel/icon_hp', 'shopCard/frame_lv1', 'loading/loading_ac_core';
                                    // 'emoticon/basic/pic_happy_battle', 'guide/autochess_home_1': the data/local-assets.json
                                    // group + name of the same picture (the client takes the local one first)
  prof:    { icon: {caster…warrior}, large: {…}, battlecard: {…, token}, sub: {[subProfessionId]: url} },
  audio: {
    bgm:     { lobby, prep, combat, combatAlts?: [{ intro?, loop }, …], unite?: { intro?, loop }, boss: { intro?, loop } },
             // intro then crossfade to loop (1 s); combatAlts = the 开战 tracks of the mode's own act, chosen by the
             // round, not drawn: [0] = m_bat_kazimierz2_1 骑士之日 (rounds 8–13), [1] = m_bat_kazimierz2_2 无畏者
             // (rounds 1–7) — audio.js combatTrackFor / bgmKeyFor 'combat:<i>', the same on every client;
             // `unite` = 联防's own track — the official escaped_single / escaped_multi levels declare
             // `bgmEvent = corrosion` (卡西米尔 act13d5d0), so the rescue phase does not reuse the 作战's track
             // (audio.js bgmKeyFor 'unite', falling back to `bgm.combat` for a manifest that lacks it)
    bossBgm: { [bossId]: { intro?, loop } },                   // per-boss track of its R14/R15 level
    seasons?: { [season]: { bgm: { lobby?, combatAlts?, unite? }, bossBgm: { [bossId]: { intro?, loop } } } },
             // every season but the default (act2autochess stays bgm / bossBgm). Source: that season's waves.json
             // `bgm` (the level's bgmEvent) plus sys.ON_ACTIVITY_LOADED.<season> for the lobby. combatAlts keeps the
             // index above. A missing slot falls back to the top-level chain. unite: null (第一期: escaped levels
             // name no bgmEvent) does not fall back. [ASSUMED] 联防 then keeps that round's 开战 track. The title
             // always uses the default season (the entry film is timed to 盟约's lobby track).
    voice:   { [charId]: { start, faceEnemy, select, place, skill1…skill4,
                           resultFour, resultThree, resultTwo, resultLose } },
                           // 干员战斗语音: an operator's official battle lines (charword_table.json placeType → slot,
                           // tools/assets/audio.mjs VOICE_SLOTS); a slot with several lines is an array and the client
                           // draws one (public/js/audio.js voice); a slot whose lines are all missing on disk is left
                           // out (an operator with none has no entry), never an empty array. Only these twelve ever play (DESIGN §21.30): the
                           // prep-only slots 干员报到 / 编入队伍 / 任命队长 are left out of the plan by default —
                           // nothing requests them and they cost 360 files (19.3 MB) per run — and `--voice-all` adds
                           // them (audio.mjs VOICE_PREP_SLOTS) for the complete official set
    voiceJp: { [charId]: { …the slots of `voice` } },
                           // the Japanese dub (0.2.2, the owner's request 「全套的日配语音」): the same slots, lines and file
                           // names as `voice`, under /assets/audio/voice/jp/ (AA2 `voice/`). The client plays it when the
                           // player picks 日本語 (settings 语音语言, not tied to the interface language) and falls back to
                           // `voice` for a slot it lacks or a file the host does not have (public/js/audio.js voiceLine);
                           // the full zip ships it unless tools/package.mjs FULL_ZIP_JP_VOICE is off
    voiceEn?: { [charId]: { …the slots of `voice` } },
    voiceKr?: { [charId]: { …the slots of `voice` } },
    voiceNative?: { [charId]: { …the slots of `voice` } },
                           // English (`voice_en/`), Korean (`voice_kr/`) and the operator's own-language dub
                           // (`voice_custom/<wordkey>/`, under /assets/audio/voice/native/). Same slots and file names.
                           // Optional until `fetch-assets` has downloaded them (`--no-optional-voice` leaves them out).
                           // A missing line falls back to the Chinese file of the same name (public/js/audio.js voiceLine).
                           // The full zip ships them unless tools/package.mjs FULL_ZIP_OPTIONAL_VOICE is off (default: on).
    voiceNativeLangType?: { [charId]: 'ITA' | 'GER' | 'RUS' | 'FRE' | 'SPA' | 'CN_TOPOLECT' },
                           // the official voiceLangType of that operator's own-language dub, only when voiceNative
                           // has the operator. The per-operator dropdown uses it as the option's name.
    sfx: {
      ui:     { click, back, confirm, tab, pick, drop, error, buy, sell, income, refresh, freeze, levelup,
                merge, equip, itemMerge, bondUp, artPlace, ready, timer, draft, yourTurn, yourTurnCircle,
                target, broadcast, danger, emote, roundStart, rest, battleStart, battleStartBoss,
                bossRoundTeam, bossRoundSingle, bossRoundSecret, killBoss, killBossAll, killBossNormal,
                defenceStart, defenceUnite, battleOverReduce, battleOverNoReduce, battleOverNormal, goFirst,
                disconnect, settlementSucceed, settlementFail, settlementTeam, settlementBossSign,
                goodEvaluation, load, start, matchSucceed, matchFail, matchCancel, joinRoom },
      battle: { deploy, tokenDeploy, charDie, enemyDie, enemyDieHeavy, enemyHit, heal, leak, win, lose, killCoin },
      units:  { [charId|tokenId|enemyId]: { attack?, hit?, skill?, skills?: {[skillIndex]: url}, attacks?: {[skillIndex]: url}, hits?: {[skillIndex]: url}, die?, born?,
                attackMix?: {[skillIndex]: {p?, vol?}}, hitMix?: {[skillIndex]: {p?, vol?}},
                mix?: { [attack|hit|die|born]: { p?, vol? } },
                pools?: { [attack|hit]: bankId }, attackPools?: {[skillIndex]: bankId}, hitPools?: {[skillIndex]: bankId} } },
      pools: { [bankId]: { maxSoundAllowed, popOldest,
                sounds: { [pathUnderSoundBeta2]: { minPitch, maxPitch, delay } } } }
    }
  },
  // units' mix (tools/assets/audio.mjs bankMix; community report #30): the official bank of a role's sound — `p` = the weight
  // of its sounds that have a file over all weights (an empty asset is a chance of silence: 猎狗pro / 深池侦察犬 0.2), `vol` =
  // the played file's volume (妖怪 0.7); only values other than 1. public/js/audio.js plays the role with chance p at its
  // base gain × min(1, vol)
  // units' attack / hit (tools/assets/audio.mjs pickUnitSfx): operators get normal-mode banks only — the plain
  // `attack` / `combat` ability first, never a bank holding a skill-mode file (`_d` / `_h` / `_s`; the normal attack's end
  // in `_n`) — with their own projectile banks (ON_PROJECTILE_BORN / _HIT.projectile_chr_<name>) as fallbacks
  // (DESIGN §18.4: 纯烬艾雅法拉's S3 impact used to be her `hit`); an operator with such a plain bank (its default mode is
  // the unsuffixed ability) never takes a numbered variant `attack.N` — a skill mode's, whatever its file name (银灰's S3
  // swing p_atk_silver_n, community report of 2026-10-06); one that numbers its default mode takes those banks (`attack.0`,
  // `attack.0.1` …, START before ON) before any other number, so a shallower skill bank never wins (弑君者's S3 `attack.3`
  // smoke impact was her normal one until 0.3.2, DESIGN §35.38); enemies and tokens take the first attack-like bank
  fonts: { css: '/fonts/fonts.css', faces: { [name]: { family, weight, woff2?, original } } }
}
```

Attack/hit pool metadata is generated by `tools/assets/audio.mjs indexAudio().poolOf` → `tools/assets/plan.mjs`
from `excel/audio_data.json soundFXBanks` (GitHub #680, DESIGN §34.25). Bank aliases retain the canonical bank id;
different banks sharing a file remain separate. `sounds` keys are lower-case paths under `sound_beta_2`, with `.mp3`,
not download URLs; the actual selected alternative supplies its pitch range and delay (seconds). Only
`data/assets.json` grows; no game media is added. The client uses the selected normal/mode reference, draws the
pitch in that range and schedules the delay on Web Audio's clock. Limits/takeover and the retained [ASSUMED]
remake anti-spam rules are specified in [design/client.md](design/client.md#skill-mode-sound-and-delayed-models-2817-2822).

### The `Spine` object

```js
{
  skel, atlas, textures: [url],       // load with PIXI.Assets.load(skel); atlas/png sit next to it
  pma: boolean,                       // true only for the fetched Ark-Models enemies; false for the extracted models,
                                      // whose straight pages carry no `pma` field
  anims: Roles,                       // resolved roles, below
  animations: { [name]: seconds },    // every animation with its duration
  events: [name],                     // e.g. ['OnAttack', 'OnStart']
  hits: { [animName]: [seconds] },    // OnAttack event times (apply damage / spawn projectile)
  bounds: { x, y, width, height } | null  // skeleton AABB (setup pose, skeleton units)
}
```

The enemies' attack clip lengths are also a data input: `tools/build-data.mjs` copies each enemy model's
`anims.attack.loop` length and first `hits` time into data/enemies.json `attackAnim` (the sim stands an unblocked
ranged enemy for that clip, GitHub #58, and strikes every enemy attack at that frame, 0.2.0; docs/DATA.md §9) — rebuild the data after a manifest change that touches them.

### Attack timing (`anims.timing`)

How the official client times a model's ordinary attacks — how far their clip is slowed down, begin clips, attacks without a clip of their own, when
the targets are picked, the projectile's speed (DESIGN §37.557, §37.558; docs/research/15) — comes from a committed table,
`tools/assets/attack-timing.json`: { prefab id: { mode: { attack?, blocked? } } }, mode `Default`, an operator's `S1` … `S3` (`S2~`: the stance of a carried
skill), an enemy's `1`, `2` …. It holds numbers and clip names only. `tools/assets/attack-timing.mjs addAttackTiming` puts the rows on the models as
`anims.timing` whenever the manifest is written (tools/fetch-assets.mjs); the data build copies them beside the clips (docs/DATA.md §2 `attackAnim`,
`skillAnims`), and the renderer paces the clips by them (`render/spine.js _how`). A local client writes the table (optional, host-side, never needed to
run or build the game):

    .venv-extract/bin/python -I tools/local-extract/attack_timing.py --out tools/assets/attack-timing.json

`skill_clips.py --restarts` writes `tools/assets/operator-restarts.json` the same way (the skill roles' `restart`, DESIGN §37.556).

### The `Roles` object

```js
Clip      = { begin: string|null, loop: string, end: string|null, via?: 'combat'|'attackAny'|'skill'|'idle'|'attack' }
SkillClip = Clip & { index: number /* 0-based skill index */, idle: string|null /* Skill_n_Idle */,
                     kind?: 'plain'|'cast'|'hold'|'attack' /* an operator's, by the client's own data: below */,
                     stay?: true, first?: string, last?: string, down?: string, closing?: string,
                     opening?: { begin, loop, end, seconds },
                     facing?: { begin?, loop?, down?, idle?, end?, opening? },
                     lead?: true, carried?: { attack?, idle? }, born?: string, again?: (string|null)[], die?: string,
                     strike?: true /* an enemy's attack-class slot: the attack it is cast in plays this clip */ }
Roles = {
  idle: string, deploy: string,
  attack: Clip,            // play begin once, loop per attack, end when stopping; `via:'idle'` ⇒ add a flash
  attackDown: Clip|null,   // _Down variants (target below the unit)
  skill: SkillClip|null,   // for the chess's default skill (primary index)
  skills?: { [index]: SkillClip },   // when the char is used with several default skills (backups); an enemy: every
                           //   numbered skill clip as slot n−1, including a single Skill_1 (the slot a sim `cast`
                           //   event names, PR #275) — or, from PREFAB_SPINE_ROLES, the clip of each data slot's
                           //   official ability (盐风主教昆图斯, 胄, 阿利斯泰尔, 泥岩, 自在, the 胄's hands, 锏,
                           //   杰斯顿, 碎铳之簧, 后兽 — history §35.48)
  die: string|null,        // null ⇒ a Back model gives way to the Front model's Die (DESIGN §22.1); any other
                           //   skeleton holds its idle's first frame while it fades out
  move: Clip|null,         // enemies: Move_Begin|Move_Start + Move_Loop|Move + Move_End → Run_*
  run?: Clip,              // the model's own Run cycle (Run_Begin/Loop/End): an enemy faster than moveSpeed 1 moves on it
  stun: Clip|null          // Stun | Stun_1 | Dizzy_Loop (+ *_Begin / *_End); null ⇒ freeze the track (timeScale 0)
}
```

`via` marks a fallback:

| `via` | The attack is actually… |
|---|---|
| `combat` | `Combat` |
| `attackAny` | a numbered attack such as `Attack_01`, possibly framed by `Attack_Begin`/`Attack_End` (`char_1045_svash2`) |
| `skill` | `Skill_1_Loop` (pure supporters) |
| `idle` | `Idle` (no attack animation at all) |

On a skill clip, `via: 'attack'` means the model has no skill animation, so the attack clip is reused.

`kind` says how the client uses an operator's skill clip (DESIGN §37.543; without it the renderer goes by the names):

| `kind` | `loop` is… |
|---|---|
| `plain` | the ordinary attack clip (`via: 'attack'`): the skill has no clip of its own |
| `cast` | played once as the skill is cast, after `begin` and with `end` right behind it (陈 S1); the attacks before and after it are ordinary ones; `down` in its place toward a target below |
| `hold` | held for the whole skill, between `begin` and `end` (`closing`, when it has one, plays before `end`: 歌蕾蒂娅 S3) |
| `attack` | the clip of its attacks; `idle` is the pose between them (null: the ordinary one), `begin` / `end` open and close the skill, `first` / `last` a volley of its attacks, `down` strikes a target below; `opening` is a pose held first, for `seconds` (泥岩 S3 asleep, 谬因 S3 charging, 古米 S2 cooking) |

`facing` holds the clips that take the place of these on an operator deployed facing down (莱伊 S2 is in the mode S2_Down then;
煌 S3's pose has a downward set).

`born` takes the place of the deploy clip while the skill is equipped (缄默德克萨斯 S2 / S3, 弑君者, 止颂 S2: they start with the
deployment), `again` that of the 1st, 2nd … redeployment inside the skill (贝洛内 S3 lands and returns), `die` that of the death
clip while the skill is on (耀骑士临光 S2).

`stage` marks a `begin` clip that is a unit mode of its own before the skill's (司霆惊蛰 S3 lands, 蒂比 takes off): only the attacks wait for it (data
`skillHolds`). `lead` marks a `begin` clip that is the skill's own start (the client's `_playSkillBeginAnim`): the skill runs from its end on, in the
simulation too (`skillLeads`, DESIGN §37.550). Any other `begin` belongs to the pose or the cast it leads into.

`carried` holds the clips of every ordinary attack and of the pose between them, where they are others than usual, as long as the
skill is the equipped one, on or not (引星棘刺 S3, 望 S2, 傀影 S2, 安洁莉娜 S2 / S3: the client's `_defaultModeIndex` puts the operator
in that mode from its deployment; 凯瑟琳 S1: a mode buff without an end).

A Back model may name a clip in another case or with `_Up` (老鲤, 灰毫); without the clip the unit turns to its Front model.

`stay` marks a `plain` or `cast` skill that leaves the operator in the default mode: its attack pool, downward and
first-attack clips are the default mode's (`render/attackVariety.js`).

A skill clip may also come from directional-only animations when a model has no undirected ones: for example `Skill_Right_Loop` (`char_279_excu`) or `Skill_Loop_Up` (the Back model of `char_431_ashlok`).

The resolver's full precedence list is in the header of `tools/assets/anim-roles.mjs`.

A role names one clip per state. The operators whose official prefab chooses among several swing clips (a random or
in-turn pool, or another blow while they block) get that choice from `public/js/render/attackVariety.js`, keyed by
character id, mode and the role clip it replaces; the manifest is unchanged (DESIGN §37.495).

The manifest roles describe a unit's first form. Units whose skeleton holds another form's clip set get it from
`public/js/render/units.js FORMS` (keyed by Spine id, switched by the `form` of the sim's 'phase' / 'ember' / 'revive'
/ 'telegraph' / 'stone' / 'liberate' / 'substitute' / 'swap' / 'dollEnd' fx — `shared/protocol.js fxForm`; no client stage drops these fx: the runner keeps them through
catch-up frames and hidden tabs (`keepsState`), the game screen's pre-entry buffer (`keepEarly`) and the render engine's
event queue (`render/interp.js isCosmeticEvent`) too — or, for a view built mid-battle, UnitInfo `form`, which `render/app/info.js renderInfo` passes to the view; a
`change` clip plays once first, an `end` clip is timed from the fx's `dur` to finish as that state ends, keeping the
current form's death clip until the next form's fx). A blocked or revealed 隐匿 enemy is drawn solid: the sim sends the
stealth bit only while its 隐匿 is on — and 假想敌：骨刺 changes model with that bit, not with an fx (`STEALTH_FORMS`, GitHub
#296, PR #365): the manifest's `*_A` (the three-headed snake) while the bit is on, its `*_B` set (form `revealed`) the
moment it is blocked or revealed, `*_A` again when its 隐匿 is back; no change clip, a running attack, stun or freeze
pose carried over (`render/spine.js syncFormPose`). The forms:
- 掠海漂移体's crawl (`Change`, then `*_02`);
- 假想敌：骨刺 (`*_A` / `*_B`, above);
- 转译基底·α's three forms (`A_Die_B` / `_C` / `_D`, 2 s each, then `B_*` 寻仇者, `C_*` 幽灵, `D_*` 特战术师);
- the 深池逐火 embers (`Die`, then `Idle_2` / `Move_2` / `Die_2`; `Revive` ends as it stands up) and 假想敌：再生's puppet
  (`A_Die`, then `B_*`; `B_Revive`);
- the leaders' 重生: 锏 (`Revive1`, `Revive2` held, `Revive3`, then `B_*`), 扎罗 (`A_revive_1` / `_2` / `_3`, then `B_*`),
  “复仇者” (`Revive_Begin` / `_Loop` / `_End`), 杰斯顿 (`C1_Die`, then `C2_*`);
- 守墓石像 (the statue on `Sleep` [ASSUMED by name], then the flyer's `*_2`).
- the 孤岛风云 prisoners, as their official prefabs' modes: confined on the manifest's grey set, `warning` (mode R, the
  warning before the last confined attack) on the blinking orange set, `liberty` (【解放】) on the red set — 普通囚犯 /
  老练囚犯 `Idle3` → `Idle2` → `Idle`, 强壮囚犯 `Idle` → `Idle2` → `Idle3`, 拳师囚犯 / 重犯 / 传奇重犯 `*_grey` → `*_orange` →
  `*_red` (Move / Attack / Die alike; no change clip).
- the 傀儡师 operators' <替身> (form `doll` of the sim's 'substitute' / 'swap' / 'dollEnd' fx, DESIGN §22.11; the `*_B`
  clips draw the 替身's own slots and hide the 本体's): 归溟幽灵鲨 `Start_B` (it fades in), `Idle_B`, `Die_B` over its last
  second (it breaks apart and fades), `Die_B_2` when it is knocked out (it collapses), and the 本体 back on `Start_2` (a
  form's `leave` clip); 风丸 `Start_B`, `Idle_B` / `Attack_B` / `Die_B`, the 本体 back on `Start`. Facing up, 归溟幽灵鲨's
  Back skeleton has only `Idle_B` and `Start_2`, 风丸's `Start_B`, `Idle_B` and `Attack_B`: the missing clips are skipped.
  Neither Back skeleton has the 替身's death clip, so a 替身 knocked out lies on the Front model (like every knocked-out
  operator facing up, DESIGN §22.1) with its `Die_B_2` / `Die_B`: the view keeps the form it died in for that model and
  for one rebuilt while it lies down, although the sim resets the form right after the knock-out.

Not mapped (clip names ambiguous): “自在”, “巨大的丑东西”, 主角阵营角色 and “余音” (`*_A` / `*_B`: which of its two forms is A
is not known) keep their manifest clips.

Other renderer rules from research 07 §5.4–5.5:
- **Choosing the model:** Front when the unit faces right or down; Front mirrored when facing left; Back when facing up — while it stands: a dead or knocked-out operator falls and lies with the Front model unless its Back skeleton has a Die clip of its own (131 of the 135 have none; DESIGN §22.1, GitHub issue #25). A cast follows the same reasoning when the skill's animation exists only on the Front skeleton (the Back model's role for it is `via: 'attack'`, borrowed from the attack triple): the Front model is shown while the skill runs and until its clip ends (10 of the 209 operators, 德克萨斯 S2 剑雨 among them; DESIGN §35.90; [ASSUMED] the official client's choice).
- **Attack speed:** set the attack `timeScale` to `duration / attackInterval`.
- **Model size:** every skeleton is drawn at one `UNIT.modelScale` (render/style.js, 320 skeleton units per tile), which stands for the official standard. The official client also scales each enemy model in its battle prefab: the Graphic / FaceSwitcher / Spine transforms multiply to 0.27 for most enemies and for the operators' battle skins, but not for all of them. For example, 威龙 is 0.16, 妖怪 0.20 and 青铜镜 0.6. The skeletons themselves carry no such scale, because every enemy SkeletonDataAsset uses 0.01. So an enemy is drawn × data/enemies.json `modelScale` (its prefab's product ÷ 0.27, see docs/DATA.md; user playtest #6: 威龙 used to be drawn 1.35× a 妖怪 instead of 1.08×), and its HP bar sits on that model: at its setup-pose bounds' height × the same factors, or, for a skeleton without bounds, at the chibi headroom × `modelScale` (bosses 2.2 tiles). `tools/local-extract/enemy_scales.py` reads the products from a local client, and `tools/build-data.mjs MODEL_SCALES` keeps them. Two prefab quirks on top (PR #211 by @xcdoge; the owner's decision of 2026-10-06; docs/research/12 §3.1): the two 帝国炮火先兆者 are stretched vertically (`modelScaleY` 1.263: their Graphic scale is (0.19, 0.24, 0.24)) and 木制瑞印 is mirrored (`mirrorX`: a negative Graphic X scale) — `tools/local-extract/enemy_model_offsets.py` reads them, `tools/build-data.mjs MODEL_STRETCH_Y` / `MIRRORED_PREFABS` keep them.
- **Flying units** hover `FLY_HOVER` = 1.3 tiles up (render/units.js; the client's single fly offset 0.35 in its character space, whose unit is the standard prefab scale 0.27 — docs/research/12) — an enemy flyer above the road whatever tile it crosses (a high-ground or forbidden block under it is no step, GitHub #277), an operator or summon above its tile: the body, its HP bar, damage numbers and hits ride the lift, the shadow stays on the ground tile (the block top under an enemy flyer crossing one), on the 2D and the 3D board alike (one camera drives both).
- **Enemy aliases:** `enemies[id].spineAliasOf` means the model belongs to another enemy. Two cases:
  - `_2` variants whose official prefab is the base one (鸭爵, 高普尼克, 流泪小子, 圆仔, 假想敌：胄, 假想敌：铳): the base model, as in the game.
  - an enemy whose own model no dump carries: 灼热源石虫 / 炽焰源石虫 (`enemy_1305_mhslim` / `_2`) use the plain 源石虫 on
    the web (`plan.mjs ENEMY_SPINE_ALIAS`). The reason is upstream: isHarryh/Ark-Models *indexes* `1305_mhslim` /
    `1305_mhslim_2` but with an **empty `assetList`** — registered, never uploaded — so `arkModel()` finds no files for
    them and the alias chain drops to `enemy_1007_slime`, a different enemy rather than a variant of it, which is why
    the renderer tints that alias toward the slug's own colours. Their official skeletons only exist in the client's
    enemy art bundles (`refs/arts/enm_art_*.ab`); the *mobile* build also ships them as
    `enemy_spine/<enemyId>/<enemyId>.{skel,atlas,png}` (straight-alpha pages: no `pma: true` line), but its only public
    mirror is a community wiki rather than a GitHub dump, so it is deliberately **not** an asset source — a third-party
    site is not added to `sources.mjs` for two models, and the tinted alias stays the web model until a GitHub dump
    carries them. The same official model from the local client is the optional **overlay**,
    `enemies[id].spineLocal` = `{ group, skel, atlas, textures, pma, anims, animations, events, hits, bounds }` (file
    names in the `data/local-assets.json` group `spine/enemy/{enemyId}`; the rest as a `spine` entry):
    - `tools/local-extract/extract.py` writes the model to `public/assets/local/spine/enemy/{enemyId}/` (page textures
      with their `[alpha]` texture merged in: straight RGBA, the main texture's RGB untouched; the atlas gets `size:` and
      no `pma` field) and lists its files in `data/local-assets.json`.
    - An extraction from before this change wrote premultiplied pages (`pma: true`, RGB clamped to A); the `min(RGB, A)`
      clamp lost colour and cannot be converted back. Re-extraction is still required for that reason, not because of the
      manifest: the loader reads the atlas's `pma`, not `spineLocal.pma` in `data/assets.json`, and an old page with its
      old atlas stays a matched pair — changing the manifest alone does not premultiply it again. Re-run
      `node tools/setup.mjs --local` once after upgrading (`--local` re-extracts even when the art is already there) and
      update the page and atlas as a set: a straight page with an atlas that carries no `pma`; never mix an old page or
      an old atlas. Refresh the metadata with `fetch-assets --local-spines` (and `data/assets.json`) and repackage the
      affected skin plugins. Legacy `pma: true` assets remain readable; the new extraction writes straight pages.
    - The metadata comes from the committed `tools/assets/local-enemy-spines.json` (`fetch-assets --local-spines`
      parses the extracted models into it), never from the disk: `data/assets.json` is byte-identical with or without
      the extraction, it has no `/assets/local/` URL, and setup / doctor / the manifest tests never miss these files.
    - The client (`assets.js spineEntry`, with `assets.local()`, which `createFieldView` awaits with the manifest) draws
      the official model when the local manifest lists every file of it; otherwise, or when it fails to load
      (`UnitView`: the entry's `fallback`), the web alias, tinted toward the slug's own lava colours
      (`render/units.js ALIAS_TINT`: 灼热 orange, 炽焰 red-orange; research 07 §5.6 "a hue shift", [ASSUMED] look) so a
      source install without the extraction still tells them from the plain 源石虫. A release bundle carries the
      models only when it is zipped from a checkout where the extraction ran with the `spine/enemy` job (an extraction
      made with 0.1.0 lacks it: `node tools/setup.mjs --local` again, then check that `data/local-assets.json` lists
      `spine/enemy/enemy_1305_mhslim` and `spine/enemy/enemy_1305_mhslim_2`).
    User feedback after 0.1.0 (D3: "所有特殊源石虫的模型全表现为普通源石虫"): the ELEMENT faction spawns up to ten of them a
    round. A 2026-10-03 audit of every enemy of `data/enemies.json` (249) against the client's battle prefabs (the
    skeleton each prefab's Spine renderer draws) found no other enemy drawn with another enemy's model; 伊利昂的木驮兽
    (`enemy_10159_mntrjn`) starts on its `Full` skin (five passengers) in the game and is drawn with the `default` one.
- **Token models from the local client** (0.2.0): no dump carries the battle Spine of most 自选 summons (fetch-assets:
  "missing skel"), nor of 凯瑟琳's 爬行号·防护单元 and 凛御银灰's 风雪之眼, so they were drawn as the avatar diamond. The
  local client has them in its battle token packs (`pkgrps/btl_pfb_tokens_*.ab`, the Windows build carries all of them;
  the iOS build lacks `btl_pfb_tokens_0` and has ASTC pages), the same overlay as the enemies above:
  - `tools/local-extract/extract.py TOKEN_SPINES` (40 ids; `--only spine/token`) reads each token's battle prefab
    (`dyn/battle/prefabs/[uc]tokens/<id>.prefab`), takes the skeleton of its Front renderer — a directional token has
    Front / Back (/ Down) renderers, each with its own skeleton of the same name; the web tokens use Front too — and
    writes it to `public/assets/local/spine/token/{tokenId}/` like an enemy model (skeleton, straight pages with the
    older tokens' `[alpha]` texture merged in, the newer RGBA pages kept with their own alpha, and an atlas with `size:`
    and no `pma` field).
  - `tokens[id].spineLocal` = `{ group: 'spine/token/{tokenId}', skel, atlas, textures, pma, anims, … }` from the
    committed `tools/assets/local-token-spines.json` (`fetch-assets --local-spines`), never from the disk;
    `assets.js spineEntry` draws the model when `data/local-assets.json` lists every file of it, else (or when it fails
    to load) the avatar diamond as before. The models are drawn like the web tokens: one `UNIT.modelScale`, no
    per-prefab factor (the official prefabs scale most tokens by the standard 0.27; W's 此面向敌 0.4, 令's “清平” 0.25 and
    “弦惊” 0.3, 傀影's 镜中虚影 0.26, 风雪之眼 and 淬羽赫默's 夜灯 0.25 — like the web tokens' 医疗探机 / 诅咒娃娃 0.4 and
    香槟炸弹 0.25).
  - Clip names the resolver cannot read are mapped in `tools/assets/spine.mjs LOCAL_SPINE_ROLES`: 电弧's 戴乌
    (`C_Skill1_*`, beside a 0 s `C_Default` pose), 酒神's 本能的召唤 (`Loop` / `End`) and 白铁's 多功能平台 (`End` as it
    goes) [ASSUMED: by the clip names], and 凯尔希·思衡托's 战术锚点, whose Start / Idle / Die clips hide its only
    attachment: it stays on its `Default` pose (a white anchor mark) [ASSUMED].
  - Not extracted: the tokens whose prefab draws nothing (an `EmptyAnimator` instead of a Spine renderer; no avatar in
    either install's asset index either): 乌尔比安's 从不混淆的方向, 圣聆初雪's 保护目标（冻结状态）, 酒神's 迷狂牢笼, 贝洛内's
    牵绊 and 予愿安洁莉娜's “一会儿见！” — the last three keep the token fallback picture (`tokenAvatarUrl`: no avatar, no
    owner in the manifest → the 召唤物 battle-card icon).

### Equipped item icons

`render/units.js` shows every carried item, including zero-slot equipment, in rows of at most three icons.
Rows are balanced (4 → 2+2, 5 → 3+2, 6 → 3+3), individually centred, and grow upward from a fixed bottom row.
Icon size stays unchanged; equipment progress stays below the icons, with extra clearance when zoomed out.
Empty capacity is not rendered. The detail panel continues to show the actual slot usage and capacity.

### Other fallbacks

- **Emotes and 玩法说明 pages** (`public/js/data.js artUrls / nextArtUrl`, `ui/guide.js guideStage`): the local-client picture (`data/local-assets.json`) first, then the mirror copy (`ui['emoticon/…']`, `ui['guide/…']`), each tried in turn when one fails to load; when none is left — none listed, or every copy failed (for example data/assets.json lists the downloaded pages but the files are not on disk yet: a `git pull` and restart without setup) — the neutral emote glyph, and for a page the official tips text (`config.tips`). The rest of the local-client art (the 3D board, the official HUD sprites, module type icons, the two enemy models and the 40 token models above) is not downloaded: the client looks it up in `data/local-assets.json` only (most of the HUD sprites are on the mirror too, DESIGN §22.5); docs/DEPLOY.md §6 lists what falls back without it.
- **Tokens:**
  - Without an avatar, use `chars[owner].avatar` with a 召唤物 badge, or `prof.battlecard.token` — except 圣聆初雪's 保护目标（冻结状态） (PRTS 无头像; the frozen gate), drawn as a procedural ice diamond (`render/units.js ICE_TOKENS`).
  - Without a Spine (and without its local-client model, "Token models from the local client"), draw the avatar sprite with a bob tween.
  - `spineVariant` names the skin-variant model that stands in for the missing default model.
- **Enemies without a spine** (for example `enemy_9016_acstmr`): draw `icon` in a diamond. Enemies with no manifest entry at all (`enemy_5601_entlec` 心烛): draw a procedural glyph.
- **Battle effects** (projectiles per kind, hit sparks and slashes, skill bursts and auras, 蕾缪安's lock reticles and shells, 回环射手 boomerangs — DESIGN §17.3) are procedural by default: the FX atlas is drawn at run time (`public/js/render/textures.js`), so they need no downloaded or local art. Since 0.3.0 the official battle effects can be extracted from the local client (`tools/local-extract/extract.py --only fx --fx-set used`, opt-in; the files under `public/assets/local/fx/` with their own file list `data/local-fx.json`, DESIGN §33). When the served list names effects, 设置「官方特效」 appears and the 3D board draws them in WebGL2 (`public/js/render/vfx/`, DESIGN §9 "Official battle effects"): normal attacks' casts, projectiles and hits (a multi-hit attack's hit groups, an enemy's blow on a blocker), heals, status loops, deaths and deploys, the operators' and summons' skills, passive ones included (their start, loop, end, ready and range effects, the skill attacks' casts, hit groups and projectiles, the buffs on their targets), the enemies' skills (the sim names each use), the units' talents and abilities (deploy, passive, toggled and 重生 effects) and 深靛's stored energies. They come from the server's files, so every player of that server sees them, whatever client they have. Effects the battle gives no moment for (a buff template's cast at an event the client never sees), a unit the effects' index does not list, the 2D and simplified boards, a browser without WebGL2 and an install without the files keep the procedural effects; a missing texture or mesh leaves that part of an effect undrawn. The older sprites of `battle/[pack]common.ab` (`projectile_arrow(_new)`, `projectile_crossbow(_new)`, `projectile_yuki`, `img_fx_light_01/02`, `trail_11`) are still not extracted: the sim's `arrow` also covers gun snipers.
- **Spine memory** (`public/js/assets.js`): skeletons are refcounted in an LRU with an idle budget (`SPINE_IDLE_BYTES`, 48 MB) and a 15 s grace; eviction runs `SPINE_EVICT_DELAY_MS` (1 s) after a release, the "no scene on screen" budget (0 bytes) applies after `SPINE_QUIET_DELAY_MS` (3 s) with nothing referenced, and a skeleton whose unload is still in flight is never handed out again — a new load waits for the unload (DESIGN §17.1; it used to leave operators invisible after a battle → prep switch).

### Looking up `data/chess.json` asset ids

`data/chess.json` stores asset **ids** in `chess[*].assets` (docs/DATA.md). They map onto this manifest as follows (checked for all 258 chess):

| `assets` field | Example id | Manifest URL |
|---|---|---|
| `avatar` | `char_498_inside` / `char_498_inside_2` | `chars[id].avatar` / `chars[id minus "_2"].avatarE2` |
| `portrait` | `char_498_inside_1` / `char_498_inside_2` | `chars[id minus "_1"].portrait` / `chars[id minus "_2"].portraitE2` |
| `spine` | `char_498_inside` | `chars[id].spine.front` (and `.back`) |
| `skillIcon` | `skchr_inside_2` | `skills[id]` (the id is the skill's `iconId`) |
| `subProfIcon` | `sub_fastshot_icon` | `prof.sub[id minus "sub_" and "_icon"]` |
- **Missing unit SFX:** use `audio.sfx.battle.enemyHit` or a WebAudio blip (research 07 §6.4).
- **Bond icons:** if the real glyph ever fails, the stored file is the nation camp logo.

## 多版本与外观插件

资源计划使用已安装官方版本的数据并集；同名素材仍使用普通路径，由本分支的 CDN、指纹索引及预载面板管理。
外观插件可提供模型或仅头像／立绘；仅图片的外观继续使用原模型，失败回退原素材。
本分支不接入主线的素材哈希路由、动态哈希清单和第二套完整素材下载／导入窗口。
详细的分支行为和验证记录见 [MERGE_MAINLINE_2026-11-05.md](MERGE_MAINLINE_2026-11-05.md)。
### 规程·序列Ⅰ（开发中）

三期继续加入现有多版本资源并集、预载、ZIP 与 CDN 管线，不增加第二套资源管理入口。普通路径、
个人头像及部署皮肤仍沿用原契约。动态拼装棋盘使用数据几何；没有烘焙 scene 文件不表示无法显示地图。
`enemy_9036_acweb` 使用效果绘制茧，没有独立 Spine 或图标，不能拿别的敌人冒充。
本轮固定来源、安装清单与覆盖验证见 [三期集成记录](MERGE_DEV_2026-11-11.md)。

三期新版地图模型需从 30 个 sub prefab 导出并按现有逻辑区域重组，不能只在旧整场景清单添加 ID。
本机 10 张地图的模型包已安装；图 9 的隐匿地块本轮先修复玩法与回退显示，模型导入尚未实施。
来源核对与分阶段方案见 [图 9 修复与地图模型导入](research/regulation-map09-20261112.md)。

## Verification

`node --test test/assets.test.js` covers the pure helpers: the resolver, the atlas normalizer, the format sniffers, WOFF2, audio banks, the plan id sets, the downloader against a fake network, and the self-heal of corrupt skeletons.
When `public/assets` exists, the same file also checks the generated output:
- Every manifest path exists on disk.
- Every pool operator has an avatar, a portrait and a Front model.
- Every atlas has `size:` lines, plus `pma: true` for the fetched Ark-Models enemies (their pages are premultiplied). An
  extracted page is straight and carries no `pma` field.
- Every Spine model loads the way the client loads it — the local-client enemy and token models too, when `data/local-assets.json` lists them. That means pixi-spine's atlas reader with real page sizes, where a region outside its page throws, then `SkeletonBinary` with `AtlasAttachmentLoader`, where a missing region throws. Every resolved role is then posed.

`test/feedback1d-models.test.js` (enemies) and `test/local-token-models.test.js` (tokens) check the local-client overlays: the plan, the committed metadata, the manifest without `/assets/local/` URLs, the client's choice of model; `test/local-extract.test.js` the extractor's job table and helpers.

The 2026-09-27 verification pass also checked:
- **PNG:** all 2,211 PNGs pass a full CRC and inflate check.
- **Audio:** all 467 MP3s decode with ffmpeg without errors.
- **Browser:** headless Chrome loads and animates all 529 Spine models with the vendored PixiJS 7.4.2 and pixi-spine 4.0.6, with no console errors. Chrome's font sanitizer also accepts the three WOFF2 files.
- **Official data:** 771 provenance checks against the official data (`activity_table`, `skill_table`, `models_data.json`) all match: avatars, portraits, E2 art, bond, band and item icons, and enemy skeleton files.

## Licensing and credits

The project's code is GPL-3.0-or-later (`LICENSE`); none of the items below is covered by it. Details: `NOTICE.md` (scope, non-commercial terms) and `THIRD-PARTY-NOTICES.md` (libraries, fonts, licence texts).

- **Game assets.** All images, Spine models, audio and game data are © **Hypergryph (上海鹰角网络)**. The overseas publisher is **Yostar**.
  - This is an **unofficial, non-commercial fan project**: no ads, donations or paywall.
  - Assets are fetched from public community dumps at install time and are not redistributed in this repository. The plug-and-play bundle attached to a GitHub release does carry them (with the local-client art) under the same non-commercial terms, with `NOTICE.md` inside.
  - Assets will be removed on request from the rights holders.
  - The client must show a credits screen: "Arknights © Hypergryph / Yostar. This is an unofficial fan project; all game assets belong to their owners."
- **Asset dumps and tools.** Credit to:
  - [yuanyan3060/ArknightsGameResource](https://github.com/yuanyan3060/ArknightsGameResource)
  - [fexli/ArknightsResource](https://github.com/fexli/ArknightsResource) (ArkResourceAutoUpdateBot)
  - [isHarryh/Ark-Models](https://github.com/isHarryh/Ark-Models) (ArkUnpacker). Not for commercial use.
  - [ArknightsAssets/ArknightsAssets2](https://github.com/ArknightsAssets/ArknightsAssets2) (ArknightsStudio)
  - [Kengxxiao/ArknightsGameData](https://github.com/Kengxxiao/ArknightsGameData)
- **Spine runtime.** pixi-spine is MIT-licensed. It embeds Spine Runtime code under the [Spine Runtimes License](http://esotericsoftware.com/spine-runtimes-license), which formally expects a Spine Editor licence. This is commonly tolerated for non-commercial fan tools, and the Spine Runtimes License must be credited (`THIRD-PARTY-NOTICES.md`). The project's GPL carries an additional permission (section 7) to combine it with the Spine Runtimes (`NOTICE.md`).
- **Fonts.**
  - **Bender:** © Jovanny Lemonad (Oleg Zhuravlev, Ivan Gladkikh). Free for personal and commercial use.
  - **Novecento Wide:** © Jan Tonellato / Synthview. Free licence.
  - Both are mirrored from TimWangZi/The-font-of-Arknights.
  - Noto Sans SC and Noto Serif SC (SIL OFL) are loaded from Google Fonts, not self-hosted.

### Skill attack banks (0.2.3, PR #410)

`pickModeAttacks` / `pickModeHits` still group a uniform d/h/s bank by filename letter. `assignSkillModeSfx` (#679) places
that bank on a skill from the operator's own mode list when `public/assets/local/fx/index.json` is present (a local
extract, not committed): the first number of the attack/combat key is the mode index, and `skills[id].mode` is the mode
that skill switches to. A mode named exactly `S<n>` that no skill switches to is skill n's bank instead of a differently
named link [ASSUMED]; a mode another skill already links is not taken (§34.3). It is not skill N−1 (银灰's `attack.2` is his S3 mode; 司霆惊蛰's keys are dotted). Without the
index, a skill's activation sound supplies the letter, and otherwise d/h/s = slots 1/2/3 is [ASSUMED]. Competing banks
prefer START over ON, then plain/numeric order; this is a deterministic approximation, not proof of every operator's
runtime ability graph. Mixed-letter banks are skipped, and so is a bank of plain `_n` files — except a numbered mode bank that plays a file the unit's
normal attack (the bare ability bank, or a numbered default `attack.0`) never does: 宴's S2 impact `p_imp_darksword_n` beside her
normal `p_imp_sword_n` is that mode's sound, while 银灰's S3 swing `p_atk_silver_n` (no plain swing bank to compare with) stays
out. Judged per kind (swing / impact), so a mode may keep the normal swing and only replace the impact. The normal files
are the bare bank and every mode 0 bank (`attack.0`, `combat.0.1`, …). Such a plain bank only fills a skill that no
lettered bank fills (假日威龙陈's START `p_atk_watergun_d_cast` never displaces her ON `p_atk_watergun_d`), and only for
the mode the skill itself links, never as a phase fill (乌尔比安's `S3_Respawn_A`). The rule reaches beyond 宴: on the
official banks it adds 26 swing / impact slots on 19 operators (DESIGN §35.38 lists them). Preserve `mixOf` for
each selected bank separately; `attacks`/`hits` and `attackMix`/`hitMix` use matching skill keys. Regenerate the current
manifest instead of importing an older PR's full JSON, preserving JP voices and current operators. See DESIGN §34.3.

The 40th local token model is the original champagne bomb (`token_10031_swire2_gdtrap`, §29.5), extracted from the official `btl_pfb_tokens_0.ab` through `TOKEN_SPINES`. Its web fallback is retained. Failed board-pack/image requests can retry after connectivity/visibility recovers; a failed three.js module gets at most two fresh-URL retries per page because browser module failures are cached. Successful resources remain cached.


## PRTS 骷髅手指光标

设置 → 个性化 →「骷髅手指光标」默认关闭，只保存本机偏好 `arknightsCursor`。
2026-11-12 用户允许改用单个 Canvas，替代此前原生 CSS cursor 逐帧换图及不增加跟随浮层的约定。Canvas 不参与输入或命中判定，保持点击坐标；文字、拖动、缩放、禁用、显式隐藏和其它自定义光标仍使用系统行为。

素材来自 Windows 客户端 `init/mouse/pc_mouse_mgr.ab` 默认 `mouseHandler` 的六块手部 Sprite、RectTransform 枢轴及 `mouse_click_in`／`mouse_click_out` 动画；旧教程 `sprite_pointer` 不再用作新版素材。离线组合 11 姿态到同一透明 PNG，单帧 151×172，记录原版原点、基础缩放 0.44、参考宽度 1280、按下约 66.7 ms／恢复约 166.7 ms 及来源摘要。

显示比例沿用 `0.44 × 视口宽度 / 1280 × 0.9`，最大边 128 CSS px；1920 宽视口为 90×102，热点同倍缩放，不受设置页面 UI 缩放影响。0.9 依据用户两张 3072×1920 截图：同一亮度阈值下官服可见主体约 110×127、本地约 122×142。它是实图标定值，不声称为官方设置的序列化默认值；PCMouseHandler.SetScaler 实际另乘 `0.75 + 0.5 × 设置值`。

图集仅解码一次，直接按姿态 drawImage 到设备像素比对应的 backing store（最多 4 倍），CSS 尺寸和热点不变；不再逐帧生成／解码 PNG，也不再切换原生 cursor URL。指针位置对齐设备像素以免合成时再次模糊，事件坐标不作修改。移动和动画共用单个按需 requestAnimationFrame，移动只改变 transform，姿态不变不重绘；空闲／按住稳定后无持续循环。原版零端点切线使用 smoothstep，连点从当前状态连续转向，减少动态效果时直接切换姿态。窗口及 resolution 变化复用已加载图集和同一 Canvas 更新分辨率。

Canvas 为 inert、aria-hidden、pointer-events:none，可用时以手动 popover 进入顶层；其 backdrop 也不拦截输入，不受页面入场 transform 裁剪。支持迁入全屏根，不能显示 DOM 子项的原生 canvas／video 等全屏元素则回退系统光标。普通区域和主题按钮共用唯一透明原生光标，动画和移动期间不再改动其图片；只有主题变量能实际隐藏原生光标时才绘制手形，避免同其它组件光标重叠。输入文字、抓取／缩放、禁用、显式 none 和主题外自定义光标均隐藏绘制手形并恢复对应原生语义。

真正离窗、失焦、页面隐藏、指针取消／锁定、原生拖放、上下文丢失或关闭设置会停止动画并恢复系统光标；迟到的解码结果不能重新启用。点击控件导致其 DOM 被移除时的 relatedTarget:null 不视为离窗，以免连点时反复隐藏。下载／解码／Canvas2D 失败保留系统回退，不在输入路径自动重试；关闭设置移除 Canvas 与监听器。旧版静态素材仍可绘制为单帧。

原生方案曾在预解码后仍收到闪烁反馈；Mozilla [2084967](https://bugzilla.mozilla.org/show_bug.cgi?id=2084967) 记录了 GTK/Wayland 更换图片光标时先清空导致的短暂偏移／消失，Canvas 方案绕开该逐帧路径。当前实现及新增定向测试尚未执行浏览器复验或测试，遵循用户暂缓验证的要求，不沿用旧原生方案的通过记录。

素材沿用 local-assets 的 `ui/cursor`、CDN、指纹、预载和 ZIP，不引入 Unity／Spine 运行时。源码开发（包括 --remote）复用统一的本机最新展示资源及开发缓存策略，见 [DEV_REMOTE.md](DEV_REMOTE.md)。安装了 UnityPy/Pillow 的环境可定向提取：

```sh
npm run check:local -- --small <venv>/bin/python tools/local-extract/extract.py --game '<Windows AB root>' --only ui/cursor
```

正常完整提取也尝试可选 PC 光标，不加入手机客户端的 `EXPECTED_LOCAL_GROUPS`。清单 `groups["ui/cursor"].prts_hand` 记录源包身份／文件名、各 Sprite 像素 SHA-256、源包及输出 SHA-256、帧布局、时间和提取版本 2；本次来源 `anon/f7bcd64480c4566f25d65d642f5fba95.bin`。二进制不入 Git，发布须同步实际文件及清单。Canvas 截图会包含实际手形，定向验证同时保留静止／按下像素与页面截图，并检查连续点击穿透、系统语义、DPR、全屏和 opt-out 清理。

## 原版个人头像库

个人头像目录来自 [PRTS 个人头像一览](https://prts.wiki/w/个人头像一览)，固定页面修订 441454；
196 个头像 ID，各保留静态 PNG（合计 6,271,951 字节）。八个动态头像从原版客户端的
`arts/dynavatars_0.ab` 提取，离线渲染为 192×192、约 30 fps 的循环无损 WebP；六个使用原始 Spine，猫／狗使用原始 Sprite 与 AnimationClip 时间轴。
不使用 PRTS 演示 GIF，避免录屏中的等级角标及头像外框。动态内容以原版背景方形为视口，不能按所有动画部件的外接框缩放，否则移出视口的图案会挤压头像。
列表中的可见头像、个人预览、公共档案、房间和局内名牌共用动画实现。
动画下载期间／失败、页面后台、头像移出可见区域及系统减少动态效果时使用静态图；恢复可见后重新播放。
客户端只需要原生图片播放，不新增 Pixi／Spine 首屏依赖。
`data/profile-avatars.json` 为可审阅目录与 SHA-256 清单；不复制获取条件、介绍等页面正文。
游戏图片版权仍归鹰角及相关权利人，PRTS 整理信息遵循其原站条款，参见 THIRD-PARTY-NOTICES.md。
二进制素材仍不进入 Git。

获取方式：

```sh
npm run assets                 # 标准 plan 包含头像，和其他素材一起获取／验证
npm run assets:avatars         # 仅补齐头像，更新 assets.json 和 asset-hashes.json
node tools/profile-avatars.mjs --refresh --revision 441454  # 维护时显式审阅当前页面修订并更新清单
```

普通获取只使用清单中的固定 `media.prts.wiki` 原图路径，不重新抓取页面。
刷新要求实际页面修订与参数一致；文件名／来源域名有白名单，PNG 完整性／尺寸受限；派生动画检查循环 WebP 容器、帧数和画布，限制 512×512、900 帧及 24 MiB，必须通过已记录的 SHA-256／大小校验。
页面包含模板，页面修订号相同也不代表模板内容未变；刷新时仍须审阅目录差异，本轮只为既有八个动态 ID 补动画，不扩充静态目录。
下载复用原 Downloader 的代理、重试、并发与原子写入（头像快速路径并发 2）；损坏／改变的图像不静默替换清单。

本地图片位于 `/assets/profile-avatars/`，`assets.json.profileAvatars` 的静态头像仍映射 ID 到 URL，有动画时映射到 `{url, animation}`（均为本站素材路径，可由 CDN 重写）。
目录中可选 `animation` 同样记录来源包与包 SHA-256、渲染器版本、文件、SHA-256 与大小；账户仍只保存原头像 ID，不增加用户数据格式。
既有资源清单会把该根节点分为可选资源（tier 2）；资源管理显示「个人头像」分类。
勾选「同时预载」即可预载，选择「不预载语音」不影响头像；未勾选时只按页面实际需要请求。
逐文件哈希、增量替换、暂停／继续、Cache Storage、CDN 路径重写和 ZIP 导入／导出沿用原实现。
更新 shared preload common 模块时同时改变 resource-sw.js，触发已有浏览器更新 Worker。
完整资源包也通过 assets.json 收集头像，不额外复制未列入清单的文件。

离线生成需要已有 UnityPy／Pillow 提取环境、Chrome、ffmpeg（libwebp_anim）及本地 Windows AB 根目录；这些不是游戏服务器的运行依赖。
Linux 本机仍须通过 OOM 保护，一次只跑一个提取／浏览器／构建任务：

```sh
npm run check:local -- --small env LP_NUM_THREADS=2 taskset -c 0,1 \
  node tools/profile-avatar-animations.mjs --game '<Windows AB root>' --python .venv-extract/bin/python
npm run check:local -- --small npm run assets:avatars
```

第一个命令只提取头像包，按原始时间轴离线渲染并更新可审阅动画收据；不修改账户、静态头像来源或其它素材。
第二个命令校验全部安装文件，更新素材清单和预载哈希。普通 `assets`／`assets:avatars` 不会自行寻找客户端或启动浏览器；
已安装的派生动画即使启用 GitHub 来源验证也按本清单的独立 SHA-256 校验，不伪造 Git blob 来源。
缺少动画文件时保留静态头像并明确报告，不能发布不存在的 URL；哈希不符时失败，不静默替换收据。

部署须先将生成的八个 `public/assets/profile-avatars/Avatar_dyn_*.webp` 复制进固定部署素材源，再更新镜像／资源包。
Docker 复用旧素材镜像时，在复制素材后、生成哈希前运行 `npm run assets:avatars`；日志应为 `8/8 local animations installed`。
仅拉取源码不会自动得到本地客户端提取的二进制，未安装时只能显示静态。二进制仍不提交 Git。

## 0.3.0 官方特效与分支素材管线

官方特效按需部署：`python tools/local-extract/extract.py --only fx --fx-set used --game <AB root>`，
使用安装了 UnityPy/Pillow 的提取环境。默认提取不加入特效；缺失时仍按上游渲染回退。
`data/local-fx.json` 独立于 `local-assets.json`，服务端资源索引同时观察它的更新时间，合入预载、CDN 与 ZIP 文件列表。
更新或重新提取后运行 `node tools/asset-hashes.mjs` 和原有分包生成流程，按实际文件字节生成 SHA-1 指纹，
先部署文件/ZIP，再更新清单。允许作为资源缓存的特效 JSON 限于 index、textures、prefabs/*.json、mesh/*.json。

0.3.0 的射击台使用 `mesh/trap_110` 模型；旧本地清单需重新提取该组，缺少时使用已有回退。
本分支不合入标题“导入素材包”及另起的缓存/SW/`package --assets`；原有资源管理 ZIP 导入/导出与多线路分包保留。
插件的 `/p/<id>/<hash>/…` 资源身份独立于普通素材 CDN/指纹，不引入上游普通素材的路径哈希改写。

### 本 Fork：战场声音生命周期

`AudioManager.stopFieldSounds()` 在换场／退出时取消待解码和已播放的战斗音效、干员语音及落地音，旧请求不能补播插件回退音效，重复结束只释放一次限流额度。保留现有 SfxLimiter，不引入主线新版音效池；UI 点击、BGM 和盟约提示仍有各自生命周期。`setFieldUnits()` 另外沿用原盟约提示清理。字幕播放事件及时置空，本机 `fieldRevision` 让悬停保留句随战场结束清除，不改变普通语音换句时的悬停行为。

### Variable-length scene-binary transport

Large scenes can declare an ordered, nonempty `scene.json.binParts` array of byte lengths, for example
`[15000000, 15000000, 2194384]`. The loader derives manifest keys `bin`, `bin1`, `bin2`, ... from array indices;
`binBytes` is the complete original mesh length. The format has variable part counts.
Each part is at most 15,000,000 bytes to fit deployments
with a 16,000,000-byte resource-pack cap, including ZIP framing and its manifest.

Loader/exporter policy is separate from the format: `sceneTransport.js` and `scene_transport.py` currently allow
60,000,000 total bytes and 256 parts. The total preserves the previous four-by-15-MB budget. The part-count budget
bounds request/metadata work while permitting smaller pieces; neither value is an official game or browser limit.
The Python writer accepts `part_bytes`, `max_bytes` and `max_parts` keyword budgets. **By default a scene stays one
`scene.bin`** (no `binParts`), as before: the release packages allow 256 MiB per file and one request is cheaper. A
deployment with a small per-file limit sets `SP_SCENE_PART_BYTES=15000000` (at most 15,000,000) while extracting, and
every scene above that size is written in parts; a later export with fewer parts removes the stale `sceneN.bin` files
and their manifest keys (`scene_transport.py` `write_scene_bins` / `record_scene_bins`). Existing single-file resources
keep their original loading path. An old client reads only `scene.bin`, so a split scene needs the matching page too.

The loader validates the complete declaration before allocating or requesting binary parts. It allocates the full
destination once, awaits each part, checks its exact size, writes it at the next offset and releases the temporary
reference before requesting the next. Missing, truncated, oversized or failed parts stop loading; incomplete bytes
never reach the mesh parser. Allocation failure keeps the procedural-board fallback. Chunk offsets and the scene
mesh version continue to address the completed byte-identical buffer.

The loader retains the destination plus the current part, rather than all part buffers plus a second full copy.
Network/cache storage and garbage-collection timing can add memory beyond these live references. Geometry is still
parsed after the complete binary is loaded; this transport change does not introduce progressive scene rendering.

The reporting fork's small-pack cap motivates the 15 MB piece size; upstream accepts 256 MiB per ZIP entry.
Actual unmodified #977 MAP05 / MAP10 / MAP12 binaries are 19,614,492 / 31,660,444 / 32,194,384 bytes. Validation
can repartition existing bytes without rerunning Unity extraction.

The fork extraction entry explicitly defaults `SP_SCENE_PART_BYTES` to `15000000` for its small resource ZIPs. The shared writer remains single-file by default; the native scene binaries are split at final publication. A shorter re-extraction removes obsolete segment files and manifest keys.
