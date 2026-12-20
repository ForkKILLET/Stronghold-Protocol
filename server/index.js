// server/index.js — process entry & boot (DESIGN §1, §2). Native HTTP(S) + ws, no framework: startServer() below
// wires the modules under server/http/, in this order —
//
//   http/config.js     ROOT, the served directories, the environment (PORT 3000, HOST '::' dual-stack, TRUST_PROXY auto, DEBUG),
//                      which startServer() options go to net.js / lobby.js, the console logger, the official versions
//                      this server offers (SP_VERSIONS / SP_VERSION_DEFAULT / SP_MAX_VERSION_HOSTS — versions.js below)
//   versions.js        the official versions (DESIGN §35.23, M1): each enabled one's cs, data, manifest
//                      (/cs/<cs16>/index.json) and data directory (/data/versions/<slug>/); their matches run in match
//                      hosts of their own (match/host/, kind 'version') — the pool exists when another version is
//                      enabled (the default: all four) and forks a process on the first match of one, never at boot;
//                      none when only 第二期下半 is enabled
//   http/websocket.js  session wiring (SessionRegistry → Lobby → Network) and the WebSocket at /ws (maxPayload 64 KB,
//                      permessage-deflate from 1 KB; refused at upgrade with 404 / 429 per network / 503)
//   http/static.js     the static mounts (/ → public/, /data/, /shared/, /sim/ `.js` only), the /data.js browser stand-in,
//                      the language packs (/packs/index.json, /packs/<id>/<file>), the plugin catalogue
//                      (/plugins/index.json — the registry is plugins/registry.js), the vanilla content set's manifest
//                      (/cs/<cs16>/index.json — plugins/identity.js: the content hash `cs`, DESIGN §32), the visual sets
//                      of cosmetic plugins (/vs/<vs16>/…, plugins/visualSet.js) and their files (/p/<id>/<hash8>/…),
//                      the content sets of gameplay plugins (/cs/<cs16>/…, plugins/contentSets.js — DESIGN §32.6; the
//                      server owner's plugins/config.json: plugins/policy.js; a room's plugins: plugins/roomSets.js; its
//                      match then runs in that set's worker: match/host/)
//   http/media.js      /media/bgm/act1 → public/assets/audio/bgm/act1.mp3 (audio addressed without its extension)
//   http/files.js      one file → response: MIME, brotli / gzip + memory cache, ETag / Last-Modified / 304, Cache-Control, ranges
//   http/buildTag.js   the build tag of the served browser runtime (/healthz `build`, public/js/ui/buildGuard.js)
//   http/routes.js     the request listener: security headers, 414 / 400, the plugin studio (/studio/, studio/index.js —
//                      this machine and the local network only), 405, GET /healthz → JSON status, else static
//   http/traffic.js    the traffic counters: bytes sent per category (assets / audio / code / data) and on the
//                      WebSocket, since the start (GET /healthz?traffic=1)
//   http/common.js     what every answer shares: security headers, URL split, error page, JSON replies, bare 400
//   http/boot.js       banner (Local / LAN / tunnel URLs), port-in-use hint, graceful shutdown on SIGINT / SIGTERM
//
// Per-network limits for internet clients (see net.js clientAddress; local/LAN peers are exempt): open sockets
// (maxConnectionsPerAddr, refused at upgrade with 429), rooms and running matches (lobby.js).
//
// Programmatic use (tests): `const srv = await startServer({ port: 0, quiet: true }); … await srv.close();`
// The server only auto-listens when this file is the process entry point.

import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import {openUserStore} from './users/store.js';
import {createDailyActivity} from './users/activity.js';
import {createUserApi} from './users/http.js';
import {telemetryToken,startTelemetry} from './admin/telemetry.js';
import { nameModerationFromEnv } from './nameModeration.js';
import {resolveServerConfig} from './runtimeConfig.js';
import { createNameModerationRoute } from './http/nameModeration.js';
import path from 'node:path';
import { parseAssetCdn, parseEnvLimit, parseWsCompression, parseWsUrl } from './http/config.js';
import { openStoreFromEnv } from './redis.js';
import { Persister, restoreServer, SAVE_MS } from './persist.js';
import { SimulationPool, workerSettings } from './workers/pool.js';
import { RoomWorkerPool } from './workers/roomPool.js';
import { MatchWorkerPool } from './workers/matchPool.js';
import { Announcements } from './announcements.js';
import { createPublicApi } from './publicApi.js';
import { sendJson, sendError } from './http/common.js';
export { parseAssetCdn, parseEnvLimit, parseWsCompression } from './http/config.js';
export { WS_DEFLATE_THRESHOLD } from './http/websocket.js';
export { rewriteAssetPaths } from '../shared/cdn.js';

import { getData, loadData } from './data.js';
import { getBotStrategy } from './match/botStrategies.js';
import { noteLlmIgnored, releaseIgnoresExternalAi, validateExternalConfig } from './match/llmGate.js';
import { ROOT, tlsPaths, TlsConfigError, listenAddress, bindCandidates, serveDirs, makeLogger, parseTrustProxy, versionsFrom, parseRoomCode } from './http/config.js';
import { WS_MAX_PAYLOAD, createSessionStack, attachWebSocket } from './http/websocket.js';
import { DATA_SHIM_JS, createStaticHandler } from './http/static.js';
import { createDevResources } from './http/devResources.js';
import { parseResourcePackRoutes } from '../shared/resourcePackRoutes.js';
import { createPluginRegistry } from './plugins/registry.js';
import { computeVanillaContent } from './plugins/identity.js';
import { createVisualSets } from './plugins/visualSet.js';
import { createContentSets } from './plugins/contentSets.js';
import { createPluginPolicy } from './plugins/policy.js';
import { createRoomSets } from './plugins/roomSets.js';
import { createMatchHosts } from './match/host/index.js';
import { createVersionSets } from './versions.js';
import { versionById } from '../shared/versions.js';
import { t } from '../shared/i18n.js';
import { createTrustedRuntime } from './plugins/trustedRuntime.js';
import { trustedHostAllowed } from './plugins/trusted.js';
import { createStudio } from './studio/index.js';
import { MIME, COMPRESSIBLE, acceptsGzip, pickEncoding, parseRange } from './http/files.js';
import { BUILD_INPUTS, computeBuildTag, buildTag, resetBuildTag } from './http/buildTag.js';
import { createRequestHandler } from './http/routes.js';
import { createTrafficCounter } from './http/traffic.js';
import { answerClientError } from './http/common.js';
import { createEventLoopMonitor } from './health/eventLoop.js';
import { lanUrls, displayHost, isProcessEntry, runMain } from './http/boot.js';

function createHttpsServer({ cert, key }) {
  // Filesystem exceptions include the supplied path. Never echo operator input in boot logs.
  try {
    return https.createServer({ cert: readFileSync(cert), key: readFileSync(key) });
  } catch (e) {
    throw new TlsConfigError(`请检查 SP_TLS_CERT 和 SP_TLS_KEY 文件是否可读、证书与未加密私钥是否匹配（${e.code || 'TLS'}）。`);
  }
}

// The public API of this module (tests and tools import it from here); the code lives in ./http/.
export {
  ROOT, WS_MAX_PAYLOAD, DATA_SHIM_JS, MIME, COMPRESSIBLE, BUILD_INPUTS, computeBuildTag, buildTag, resetBuildTag,
  acceptsGzip, pickEncoding, parseRange, createStaticHandler, lanUrls, parseTrustProxy,
};

/**
 * Build and start the HTTP/WS or HTTPS/WSS server.
 * @param {{
 *   serverConfigFile?: string | null | false, shutdownTimeoutMs?: number, maxSessions?: number,
 *   userFile?: string, replayLimit?: number, replayMaxBytes?: number, adminToken?: string | null, adminPort?: number, adminHost?: string,
 *   nameModeration?: { check: Function, close?: Function } | null,
 *   port?: number, host?: string, quiet?: boolean, log?: object,
 *   publicDir?: string, dataDir?: string, sharedDir?: string, packsDir?: string, pluginsDir?: string,
 *   MatchClass?: Function, seedFn?: () => number,
 *   lobbyGraceMs?: number, matchmakingTickMs?: number, reconnectWindowMs?: number, heartbeatMs?: number, helloTimeoutMs?: number,
 *   ratePerSec?: number, rateBurst?: number, maxConnections?: number, maxRooms?: number,
 *   maxConnectionsPerAddr?: number, maxPendingConnections?: number, capacityReconnectMs?: number, maxRoomsPerAddr?: number, maxMatchesPerAddr?: number, resyncMinGapMs?: number,
 *   heavyPerSec?: number, heavyBurst?: number, trustProxy?: 'auto' | boolean, soloReconnectWindowMs?: number,
 *   store?: object | null, resume?: boolean, saveMs?: number, checkpointConcurrency?: number, checkpointWaitMs?: number, assetsCdn?: string, dataCdn?: string, resourcePackRoutes?: string[] | string, resourceDiscoveryUrl?: string, studio?: boolean, matchHost?: object,
 *   workers?: number, roomWorkers?: number, matchWorkers?: number, workerQueue?: number, workerTimeoutMs?: number, workerPool?: SimulationPool | null,
 *   announcementsFile?: string | null, serverMessageFile?: string | null, announcementPollMs?: number, wsCompression?: boolean, wsUrl?: string, clientBuild?: boolean, developmentResources?: boolean,
 *   versionVoteMs?: number, versionRetryMs?: number, hotReload?: boolean,
 *   roomCode?: string | null,
 *   versions?: { enabled?: 'all' | string[], default?: string, maxHosts?: number },
 * }} [opts]
 *   studio: the plugin studio at /studio/ (default on for this machine and the local network — SP_STUDIO=local|off;
 *   false: none);
 *   matchHost: options of the match hosts (server/match/host/index.js — watchdogMs, matchOptions …; tests) — the
 *   version hosts' too; versions: the official versions this server offers (http/config.js versionsFrom; DESIGN §35.23);
 *   versionVoteMs / versionRetryMs: the version vote's answer window and the guard after a declined or expired vote (tests;
 *   server/lobby.js header "Official versions")
 *   roomCode: a fixed alliance key for every new room (--room-code; four letters or digits — config.js parseRoomCode);
 * @returns {Promise<{ port: number, host: string, url: string, server: http.Server | https.Server, wss: import('ws').WebSocketServer,
 *                     lobby: import('./lobby.js').Lobby, network: import('./net.js').Network,
 *                     registry: import('./net.js').SessionRegistry, packs: ReturnType<typeof createPluginRegistry>,
 *                     content: import('./plugins/identity.js').VanillaContent, visual: ReturnType<typeof createVisualSets>,
 *                     contents: ReturnType<typeof createContentSets>, hosts: ReturnType<typeof createMatchHosts>,
 *                     versions: ReturnType<typeof createVersionSets>, versionHosts: ReturnType<typeof createMatchHosts> | null,
 *                     traffic: ReturnType<typeof createTrafficCounter>, runtimeConfig: object,
 *                     studio: ReturnType<typeof createStudio> | null,
 *                     close: () => Promise<void> }>}
 */
export async function startServer(opts = {}) {
  // A release ignores external-AI settings (one log line) and keeps the built-in bot (§35.66).
  // An unknown strategy id still fails here, before data is loaded or the port is opened.
  const log = opts.log || makeLogger(!!opts.quiet);
  // Validate the operator's PEM pair before starting workers or timers. Never fall back on a TLS error.
  const tls = tlsPaths();
  const server = tls ? createHttpsServer(tls) : http.createServer();
  const resolved = resolveServerConfig(opts, {log});
  opts = resolved.options;
  const runtimeConfig = resolved.config;
  log.info(`[config] file: ${runtimeConfig.file || '(none)'}; restart required to reload`);
  const administratorToken = telemetryToken(opts.adminToken);
  const nameModeration = opts.nameModeration !== undefined ? opts.nameModeration : nameModerationFromEnv();
  if (releaseIgnoresExternalAi()) noteLlmIgnored(log);
  try {
    const strategy = getBotStrategy(process.env.SP_BOT_STRATEGY);
    if (strategy.id === 'external') validateExternalConfig();
  } catch (cause) {
    throw new Error(`Invalid SP_BOT_STRATEGY: ${cause.message}. Unset SP_BOT_STRATEGY to use the original bot (legacy).`, { cause });
  }
  const { port, host } = listenAddress(opts);
  const { publicDir, dataDir, sharedDir, packsDir, pluginsDir } = serveDirs(opts);
  const simDir = path.join(ROOT, 'server', 'sim');

  const clientBuild = opts.clientBuild ?? !process.argv.includes('--source-client');
  const hotReload = !clientBuild && (opts.hotReload ?? process.argv.includes('--hot'));
  const rawWsUrl = opts.wsUrl ?? process.env.SP_WS_URL;
  const wsUrl = parseWsUrl(rawWsUrl);
  if (String(rawWsUrl ?? '').trim() && !wsUrl) {
    log.warn('[http] SP_WS_URL ignored: a complete ws(s):// URL without credentials or fragments is required (docs/DEPLOY.md)');
  }
  const resourcePackRoutes = parseResourcePackRoutes(opts.resourcePackRoutes ?? process.env.SP_RESOURCE_PACK_ROUTES);
  // assets CDN: a serving-time rewrite of the two manifests (docs/DEPLOY.md §3.2)
  const rawCdn = opts.assetsCdn != null ? opts.assetsCdn : (process.env.SP_ASSETS_CDN ?? process.env.ASSETS_CDN);
  const assetsCdn = parseAssetCdn(rawCdn);
  if (String(rawCdn ?? '').trim() && !assetsCdn) {
    log.warn(`[http] SP_ASSETS_CDN=${String(rawCdn).trim()} ignored: an http(s):// URL or a /path is required (docs/DEPLOY.md §3.2)`);
  }
  const rawDataCdn = opts.dataCdn != null ? opts.dataCdn : process.env.SP_DATA_CDN;
  const dataCdn = parseAssetCdn(rawDataCdn);
  if (String(rawDataCdn ?? '').trim() && !dataCdn) {
    log.warn(`[http] SP_DATA_CDN=${String(rawDataCdn).trim()} ignored: an http(s):// URL or a /path is required (docs/DEPLOY.md §3.2)`);
  }
  // Redis is optional: no SP_REDIS_URL / REDIS_URL and the server is exactly what it always was (in memory only)
  const store = opts.store !== undefined ? opts.store : openStoreFromEnv({ log });
  const saveMs = Number.isFinite(opts.saveMs) ? Number(opts.saveMs) : Number(process.env.SP_REDIS_SAVE_MS) || SAVE_MS;

  // The process-wide singleton serves the default data dir; a custom dir (tests) gets its own copy.
  const data = opts.dataDir ? loadData(dataDir, { log }) : getData({ dir: dataDir, log });
  // the vanilla content hash `cs` (DESIGN §32): the bytes of the served sim, shared code and game data, read once now —
  // like the data the matches use and the build tag below
  const content = computeVanillaContent({ simDir, sharedDir, dataDir, shim: DATA_SHIM_JS, log });
  log.info(`[content] vanilla ${content.cs.slice(0, 16)} (${Object.keys(content.simFiles).length} code files, ${Object.keys(content.data).length} data files)`);
  // language packs and plugins (docs/PACKS.md, docs/PLUGINS.md): scanned now — the start log names them — and again
  // whenever their folders change
  const scriptMode = process.env.SP_PLUGIN_SCRIPTS;
  const packs = createPluginRegistry({ publicDir, dataDir, packsDir, pluginsDir }, { log, scriptHost:host, scriptMode, background: true });
  await packs.refresh(true);
  // the visual sets of the cosmetic plugins (DESIGN §32 P1a): what a room's host switches on, served at /vs/ and /p/
  const visual = createVisualSets({ registry: packs, log });
  // the server owner's policy (plugins/config.json), the content sets of the gameplay plugins (served at /cs/<cs16>/…),
  // what a room's plugins make of both, and the match hosts a room with gameplay plugins plays in (DESIGN §32.6)
  const versionCfg = versionsFrom(opts, log);
  const versions = createVersionSets({ enabled: versionCfg.enabled, defaultId: versionCfg.default, dataDir, vanilla: content, defaultData: data, log });
  const policy = createPluginPolicy({ pluginsDir, log });
  const contents = createContentSets({ registry: packs, vanillaData: data, versions, log, maxSets: () => policy.get().maxSets });
  const roomSets = createRoomSets({ registry: packs, visual, contents, policy });
  // a child process per content set; SP_MATCH_HOST=worker asks for a worker thread instead (match/host/index.js header:
  // an out-of-memory abort in a worker thread ends the whole server)
  const transport = String(process.env.SP_MATCH_HOST || '').trim().toLowerCase() === 'worker' ? 'worker' : 'process';
  const hosts = createMatchHosts({ contents, log, options: { transport, maxWorkers: Math.max(1, policy.get().maxSets), ...(opts.matchHost || {}) } });
  // the official versions (DESIGN §35.23, M1): which ones (the option, else SP_VERSIONS …), their content, and — only
  // when one beyond 第二期下半 is enabled — the match hosts their rooms play in (counted apart from the plugin hosts)
  // (the test options of matchHost apply to both pools, but never the version pool's kind or its own SP_MAX_VERSION_HOSTS)
  const versionHosts = versions.nonDefault.length
    ? createMatchHosts({ contents: versions, log, options: { transport, ...(opts.matchHost || {}), kind: 'version', maxWorkers: Math.max(1, versionCfg.maxHosts) } })
    : null;
  log.info(`[versions] enabled: ${versions.ids.map((id) => `${id} (${t(/** @type {any} */ (versionById(id)).label)}${id === versions.defaultId ? ', default' : ''})`).join(', ')}`);
  const workerConfig = workerSettings();
  for (const [option, key] of [['workers', 'size'], ['workerQueue', 'maxQueue'], ['workerTimeoutMs', 'timeoutMs']]) {
    if (opts[option] != null) workerConfig[key] = opts[option];
  }
  const ownsWorkerPool = opts.workerPool === undefined;
  if (!Number.isInteger(workerConfig.size) || workerConfig.size < 0 || workerConfig.size > 32) {
    throw new RangeError('workers must be 0..32');
  }
  const rawRoomWorkers = opts.roomWorkers ?? process.env.SP_ROOM_WORKERS;
  const roomWorkers = rawRoomWorkers == null || String(rawRoomWorkers).trim() === '' ? 0 : Number(rawRoomWorkers);
  if (!Number.isInteger(roomWorkers) || roomWorkers < 0 || roomWorkers > 32) throw new RangeError('roomWorkers must be 0..32');
  if (roomWorkers > workerConfig.size) throw new RangeError('roomWorkers cannot exceed workers');
  const workerPool = ownsWorkerPool
    ? (workerConfig.size > 0
      ? (roomWorkers > 0
        ? new RoomWorkerPool({ data, lanes: roomWorkers, totalWorkers: workerConfig.size, maxQueue: workerConfig.maxQueue, timeoutMs: workerConfig.timeoutMs })
        : new SimulationPool({ data, ...workerConfig }))
      : null)
      : opts.workerPool;
  const rawMatchWorkers = opts.matchWorkers ?? process.env.SP_MATCH_WORKERS;
  const matchWorkers = rawMatchWorkers == null || String(rawMatchWorkers).trim() === '' ? 0 : Number(rawMatchWorkers);
  if (!Number.isInteger(matchWorkers) || matchWorkers < 0 || matchWorkers > 32) throw new RangeError('matchWorkers must be 0..32');
  const ownsMatchWorkerPool = opts.matchWorkerPool === undefined;
  const matchWorkerPool = ownsMatchWorkerPool && matchWorkers > 0
    ? new MatchWorkerPool({ data, lanes: matchWorkers, log, timeoutMs: workerConfig.timeoutMs })
    : opts.matchWorkerPool || null;
  const { registry, lobby, network } = createSessionStack({ ...opts, nameModeration }, { data, log, workerPool, matchWorkerPool, content, plugins: roomSets, hosts, versions, versionHosts, simPool: workerPool });
  const simPool = workerPool;
  // Main-thread event-loop delay sampling (server/health/eventLoop.js): opt-in with SP_LOOP_SAMPLE=1, no worker pool involved, and a
  // LOCAL log line per window (`[loop] p50=… p95=… p99=… max=… cpu=… mem=… rooms=… humans=… phase=…`) — deliberately not
  // part of /healthz. This is what tells an operator whether a stall is the rehearsal / battle slice or something else.
  const eventLoop = createEventLoopMonitor({
    log,
    windowMs: opts.loopSample?.windowMs,
    counts: () => {
      const s = lobby.stats();
      const phases = new Set();
      let rehearsals = 0;
      for (const room of lobby.rooms.values()) {
        if (room.match?.phase) phases.add(room.match.phase);
        rehearsals += room.match?._rehearsalTasks?.size || 0;
      }
      return { rooms: s.rooms, matches: s.matches, humans: s.humans, spectators: s.spectators,
        phase: [...phases].sort().join('+') || 'idle', rehearsals };
    },
  });
  const userFile=opts.userFile ?? process.env.SP_USER_DB;
  let users=null;
  try{users=userFile?await openUserStore(userFile,{log,replays:{perUser:opts.replayLimit,maxBytes:opts.replayMaxBytes},hiddenBondsByVersion:Object.fromEntries(versions.ids.map(id=>[id,Object.values(versions.data(id)?.bonds || {}).filter(b=>b.noStack).map(b=>b.bondId)])),hiddenBonds:Object.values(data.bonds || {}).filter(b=>b.noStack).map(b=>b.bondId)}):null;}
  catch(e){network.close();if(ownsWorkerPool)await workerPool?.close();if(ownsMatchWorkerPool)await matchWorkerPool?.close();nameModeration?.close?.();await packs.close();await store?.close();throw e;}
  lobby.users=users;
  lobby.replayMaxBytes=users&&opts.replayLimit>0?opts.replayMaxBytes:0;
  network.onProfileName=(id,name)=>{if(users)users.call('rename',{id,name}).catch(()=>log.warn('[users] nickname save failed'));};
  const dailyActivity=createDailyActivity({users,log});
  network.onProfileActivity=(id,at,session)=>dailyActivity.record(id,at,lobby.hasActiveMatch(session));
  const previousMatchStarted=lobby.onMatchStarted;
  lobby.onMatchStarted=item=>{
    for(const session of registry.all())if(session.connected&&lobby.activeMatchOf(session)?.match===item.match&&lobby.hasActiveMatch(session))
      dailyActivity.record(session.userId,Date.now(),true);
    previousMatchStarted?.(item);
  };
  // Resume the last state before listening: every reconnecting client is recognized by its token right away.
  const persister = store ? new Persister({ store, registry, lobby, log, now: opts.now, saveMs,
    checkpointConcurrency: opts.checkpointConcurrency, checkpointWaitMs: opts.checkpointWaitMs }) : null;
  if (store && opts.resume !== false) {
    try {
      const doc = await store.load();
      if (doc) {
        const initialStats = restoreServer({ doc, registry, lobby, log, now: Date.now() });
        const stats = initialStats.ready ? await initialStats.ready : initialStats;
        if (stats.ok) {
          await persister.seed(doc);
          log.info(`[persist] state loaded (${stats.sessions} session(s), ${stats.rooms} room(s), ${stats.matches} match(es), ${stats.expired} expired${stats.droppedSeats ? `, ${stats.droppedSeats} seat(s) dropped` : ''}${stats.deferredMatches ? `, ${stats.deferredMatches} checkpoint(s) retained` : ''})`);
        } else {
          persister.deferLoad();
          log.warn(`[persist] saved state could not be interpreted (${stats.reason}); writes deferred to preserve it`);
        }
      } else {
        if (['unavailable', 'invalid'].includes(store.loadState)) {
          persister.deferLoad();
          log.warn(`[persist] saved state ${store.loadState}; reads will be retried before any write`);
        } else log.info('[persist] no saved state in Redis — starting fresh');
      }
    } catch (e) {
      persister.deferLoad();
      log.warn('[persist] could not load the saved state; writes deferred until recovery can be retried', e);
    }
  }
  const wsCompression = opts.wsCompression != null ? !!opts.wsCompression : parseWsCompression(process.env.SP_WS_COMPRESSION);
  const announcementFile = opts.announcementsFile !== undefined ? opts.announcementsFile
    : (process.env.SP_ANNOUNCEMENTS_FILE || path.join(ROOT, 'config', 'announcements.json'));
  const messageFile=opts.serverMessageFile !== undefined ? opts.serverMessageFile
    : process.env.SP_SERVER_MESSAGE_FILE || (userFile && userFile!==':memory:' ? userFile+'.server-message.json' : null);
  lobby.loadMaintenance(messageFile ? path.resolve(messageFile + '.maintenance.json') : null);
  const announcements = new Announcements({ messageFile:messageFile ? path.resolve(messageFile) : null, file: announcementFile ? path.resolve(announcementFile) : null,
    broadcast: (msg) => network.broadcast(msg), log, pollMs: opts.announcementPollMs });
  await announcements.start();
  const servePublicApi = createPublicApi({ lobby, announcements, trustProxy: network.opts.trustProxy, sendJson, sendError });

  const serveNameReview = createNameModerationRoute({ moderation: nameModeration, trustProxy: network.opts.trustProxy });
  const serveUserApi=createUserApi({users,registry,lobby,data,content,versions,moderation:nameModeration,trustProxy:network.opts.trustProxy,log,network});
  const serveApi = async (req, res, pathname) => await serveUserApi(req,res,pathname) || await serveNameReview(req, res, pathname) || await servePublicApi(req, res, pathname);

  const serveStatic = createStaticHandler({ publicDir, dataDir, sharedDir, simDir, packsDir, pluginsDir, packs, content, log, visual, contents, cdnBase: assetsCdn, dataCdnBase: dataCdn, wsUrl, resourcePackRoutes, resourceDiscoveryUrl: opts.resourceDiscoveryUrl ?? process.env.SP_RESOURCE_DISCOVERY_URL, clientBuild, versions });
  const devResources = !clientBuild && opts.developmentResources === true
    ? await createDevResources({ publicDir, dataDir, log }) : null;
  // the plugin studio (DESIGN §32.9): its page and API for this machine and the local network; it watches plugins/ only
  // once it is used (hot reload), and rooms whose host is the author or alone follow a plugin's changes by themselves
  const studio = opts.studio === false ? null : createStudio({ publicDir, pluginsDir, dataDir, registry: packs, lobby, sessions: registry, log, fetch: opts.fetch, versions });
  const trustedRuntime = await createTrustedRuntime({registry:packs,log});
  lobby.trustedRuntime = trustedRuntime;
  lobby.onUserResultStaged=()=>{persister?.flush('user-result').catch(()=>{});};
  lobby.flushUserResults();
  const userRetry=users?setInterval(()=>lobby.flushUserResults(),30000):null;userRetry?.unref();
  const startedAt = Date.now();
  // The tag is per process (see buildTag): read the browser runtime once, here, not on every /healthz.
  resetBuildTag();
  buildTag(ROOT, { clientBuild, servedVersionDirs: versions.servedDirs() });

  const traffic = createTrafficCounter();
  const health = { startedAt, network, registry, lobby, traffic, content, trusted: trustedRuntime?.health, versions, versionHosts };
  const diagnostics = { persister, workerPool, matchWorkerPool, announcements, wsCompression, assetsCdn, dataCdn, serveStatic };
  let admin=null, devReload=null;
  server.on('request', createRequestHandler({ serveStatic, studio, trustedRuntime, health, serveApi,
    diagnostics, log, trustProxy: network.opts.trustProxy, serveDev: devResources || hotReload ? async (...args) =>
      await devResources?.(...args) || await devReload?.handle(...args) : null }));
  server.on('clientError', answerClientError);
  const wss = attachWebSocket(server, { network, log, wsCompression, announcements, traffic, users });

  // The address actually bound. The default may fall back to IPv4; the returned host and url follow that.
  let boundHost;
  try {
    admin=await startTelemetry({token:administratorToken,health,diagnostics,data,users,log,
      port:opts.adminPort ?? Number(process.env.SP_ADMIN_PORT || 8001),
      host:opts.adminHost ?? process.env.SP_ADMIN_HOST ?? '127.0.0.1'});
    // A host with IPv6 switched off refuses '::'. Fall back to IPv4 rather than not booting. Only the default is
    // retried: an explicit HOST is literal (server/http/config.js bindCandidates).
    let bound = null;
    let lastError = null;
    const candidates = bindCandidates(host);
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      try {
        await new Promise((resolve, reject) => {
          const onError = (e) => { server.off('listening', onListening); reject(e); };
          const onListening = () => { server.off('error', onError); resolve(); };
          server.once('error', onError);
          server.once('listening', onListening);
          server.listen(port, candidate);
        });
        bound = candidate;
        break;
      } catch (e) {
        lastError = e;
        const retry = ['EAFNOSUPPORT', 'EADDRNOTAVAIL', 'EINVAL'].includes(e.code) && i < candidates.length - 1;
        if (!retry) break;
        log.warn(`[boot] cannot bind ${candidate} (${e.code}) — falling back to IPv4 only`);
      }
    }
    if (bound === null) throw lastError;
    boundHost = bound;
    // Check the kernel's address too: aliases/DNS and bind fallback cannot weaken the owner gate.
    const actual = server.address();
    const scriptHost = actual && typeof actual === 'object' ? actual.address : '';
    await packs.setScriptHost(scriptHost);
    const testGate = lobby.setTestHost(scriptHost);
    if (testGate.warn) log.warn(`[test-mode] ${testGate.warn}`);
    else if (testGate.enabled) log.info('[test-mode] test rooms enabled');
    if (!trustedHostAllowed(scriptHost, scriptMode)) {
      lobby.trustedRuntime = null;
      await trustedRuntime?.close();
    }
    if (hotReload) {
      const { createDevReload } = await import('./http/devReload.js');
      devReload = createDevReload({ publicDir, sharedDir, simDir, log });
      log.info('[dev] CSS hot replacement; JS/HTML auto reload enabled');
    }
  } catch (e) {
    devReload?.close();
    clearInterval(userRetry);
    await dailyActivity.close();
    await users?.close();
    await store?.close();
    await announcements.stop();
    nameModeration?.close?.();
    network.close(); // stop heartbeat/sweep timers of the half-built server
    persister?.stop();
    await persister?.encoder.close();
    lobby.shutdown('shutdown');
    if (ownsWorkerPool) await workerPool?.close();
    if (ownsMatchWorkerPool) await matchWorkerPool?.close();
    hosts.close();
    versionHosts?.close();
    studio?.close();
    await admin?.close();
    await packs.close();
    await devResources?.close();
    await serveStatic.close?.();
    eventLoop?.close();
    await trustedRuntime?.close();
    throw e;
  }
  server.on('error', (e) => log.error('[http] server error', e));
  persister?.start();
  eventLoop?.start();

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `${tls ? 'https' : 'http'}://${displayHost(boundHost)}:${actualPort}`;

  let closing = null;
  async function close() {
    if (closing) return closing;
    closing = (async () => {
      devReload?.close();
      await admin?.close();
      clearInterval(userRetry);
      network.beginShutdown();
      nameModeration?.close?.();
      lobby.stopMatchmaking();
      await announcements.stop();
      // the state (match checkpoints included) is written while the rooms still exist, then the rooms are disposed
      // (room.closed) and only then are the sockets closed (1001: clients should not auto-reconnect)
      if (persister) {
        const ok = await persister.shutdown('shutdown');
        log.info?.(`[persist] final state ${ok ? 'saved' : 'NOT saved (Redis unavailable)'}`);
      }
      try { lobby.shutdown('shutdown'); } catch (e) { log.error('[shutdown] lobby', e); }
      try { hosts.close(); } catch (e) { log.error('[shutdown] match hosts', e); }
      try { versionHosts?.close(); } catch (e) { log.error('[shutdown] version hosts', e); }
      // after the lobby: every room is gone, so no rehearsal can still be waiting on a thread
      eventLoop?.close();
      network.close();
      if (ownsWorkerPool) await workerPool?.close();
      if (ownsMatchWorkerPool) await matchWorkerPool?.close();
      studio?.close();
      await packs.close();
      await devResources?.close();
      await serveStatic.close?.();
      await trustedRuntime?.close();
      await new Promise((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections?.();
        setTimeout(() => { server.closeAllConnections?.(); }, 500).unref();
      });
      try { wss.close(); } catch { /* ignore */ }
      await Promise.allSettled([...(lobby.userWrites || [])]);
      await dailyActivity.close();
      await users?.close();
      try { await store?.close(); } catch { /* ignore */ }
    })();
    return closing;
  }

  return { port: actualPort, host: boundHost, url, server, wss, lobby, network, registry, packs, store: store || null, persister,
    workerPool, matchWorkerPool, announcements, users, content, visual, contents, hosts, studio, traffic, runtimeConfig, telemetry:admin, versions, versionHosts, eventLoop, simPool, close };
}

/**
 * The `--room-code ABCD` / `--room-code=ABCD` argument of this process entry, or null when it is absent. The value is
 * read once at startup and lives only in this server instance: there is no environment variable and nothing is
 * persisted, so stopping the server and starting it again without the argument is random again. A missing or invalid
 * value throws (the boot helper reports it and exits) instead of silently starting random.
 * @param {string[]} [argv]
 * @returns {string | null}
 */
export function roomCodeFromArgv(argv = process.argv.slice(2)) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--room-code') {
      const v = argv[i + 1];
      if (v == null || v.startsWith('-') || !v.trim()) throw new RangeError('--room-code needs 4 letters or digits');
      return parseRoomCode(v);
    }
    if (a.startsWith('--room-code=')) {
      const v = a.slice('--room-code='.length);
      if (!v.trim()) throw new RangeError('--room-code needs 4 letters or digits');
      return parseRoomCode(v);
    }
  }
  return null;
}

/** Source-client CLI development keeps a local account database; production and programmatic defaults stay opt-in. */
export function userFileFromArgv(argv = process.argv.slice(2), env = process.env) {
  return env.SP_USER_DB ?? (argv.includes('--source-client') ? path.join(ROOT, '.state', 'users.sqlite') : undefined);
}

// `node server/index.js` / npm start: listen, print the banner, stop on SIGINT / SIGTERM (http/boot.js).
if (isProcessEntry(import.meta.url)) runMain(async () => {
  const { remoteTargetFromArgv, startRemoteDev } = await import('./http/devRemote.js');
  const target = remoteTargetFromArgv();
  if (target) return startRemoteDev({ target, hot: process.argv.includes('--hot') });
  return startServer({ roomCode: roomCodeFromArgv(), userFile: userFileFromArgv(),
    developmentResources: process.argv.includes('--source-client') });
});
