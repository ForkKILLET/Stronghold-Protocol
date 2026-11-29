# 按需干员皮肤

生产部署的资源刷新保留源码基础清单，仅用 `tools/assets/deployment-skins.mjs` 补入固定且经摘要校验的部署皮肤记录；同名皮肤以源码显式配置为准。不能以完整旧清单覆盖当前模型、新干员或技能音效。补入的皮肤仍经实际文件、摘要和预载 ZIP 校验；源码中的 `data/assets.json` 不需要提交本服生成的安装记录。

## 来源与范围

采用 `kanomahoro1224/Stronghold-Protocol` 的 `merge/upstream-20261013` 分支（调查时为
`6db504abf77edf06e6db45f0e1c65b20d888ba9a`）中的皮肤实现 `bbb8020533b8c529a99959449fc36491ab573463`。
逐段适配研究表、资源管线、选择器、协议、模拟元数据及渲染；不合入无关功能、游戏配置或另一部署的生成素材清单。

研究表涵盖 174 个干员的 273 套官方时装，不表示当前服务器已部署全部皮肤。数据源沿用官方 `skin_table.json`、
fexli/ArknightsResource 模型和 yuanyan3060/ArknightsGameResource 头像。
遵守项目的非商业、非官方声明和素材权利约定；只换头像、立绘及 Front/Back 模型，不改变特效、数值或技能。

## 玩家开关

- **启用皮肤**（`skinsEnabled`）默认 false、浏览器持久化。开启后在「干员调配」选皮肤，也能看到其他玩家的选择；
  关闭时自己及他人全部默认外观，保留本机选择和缓存。关闭向服务器发送空选择，开启/重连按当前设置重新同步。
- 每个干员详情只保留一个皮肤区域。启用后，加载中、加载失败及暂无可用皮肤均保留标题和关闭开关；
  数据失败可重试。目录中有皮肤但服务器未部署模型时会明确说明，并保持默认外观，不自动安装或下载整套模型。
  暂不可用的已选皮肤仍保留在本机，默认按钮可由玩家主动清除该干员的选择。
- 观看者按自己的显示开关决定外观，不能用本机选择覆盖队友。准备期、精锐、查看队友、联防、首领半场、观战及
  简化 DOM 战场均走所属玩家的元数据。AI、补位保留默认；自选槽位使用所属玩家为该槽位选择的皮肤。
- 切换显示开关更新已在画面上的模型，不重建模拟单位、不重置 HP/SP 或战斗时间。局内修改选择更新准备期视图及
  下一场战斗输入；已开始的战斗沿用开始时的外观元数据。
- 只提供当前部署具有有效 Front 模型的皮肤；没有 Back 时用自身 Front，不混用默认服装 Back。
  未知/无效元数据回退默认，皮肤模型请求失败可加载默认模型。
- 选择以基础 **chessId** 为键，精锐沿用；目录和素材以 **charId** 为键，不改变干员库存或游戏逻辑。

### 自选干员

在「干员调配 → 自选编队 → 选择／更换」的干员详情中使用同一皮肤选择器。皮肤和干员一起在「确认」时保存；
取消或 Esc 不保存草稿。切换候选保留本次浏览草稿，确认另一名干员时不沿用原干员皮肤。
沿用 `room.skins` 的基础 chessId 映射，以自选槽位基础 ID 为键，普通与精锐共用，不扩展 `room.diy` 的玩法数据。
仅从当前所选干员的素材条目解析模型、头像及立绘；已选皮肤不存在或属于另一干员时安全回退默认。

已填槽位、商店、手牌、准备期、详情、队友战场、战斗与结算均沿用所属玩家的选择和观看者显示开关。
局内改选皮肤在准备期及下一场战斗生效，已开始的战斗保留原输入。Session、座位、Match Worker 和同版本检查点
继续走现有皮肤同步与恢复机制，无需新增存档格式。目录中没有皮肤或尚未部署模型时，选择器会说明并保留默认。

资源管理的 **预载皮肤**（`preloadSkins`）默认 false，与显示开关及「同时预载」（`preloadOptional`）独立：

| 皮肤显示 | 皮肤预载（同时开启预载资源） | 行为 |
|---|---|---|
| 关闭 | 关闭 | 默认外观，不批量下载皮肤 |
| 开启 | 关闭 | 实际显示的头像/模型按需请求，运行时 SW 可以缓存 |
| 任意 | 开启 | 批量下载当前部署皮肤，单独分类并计入所选范围完成度 |

皮肤不是必备资源。不开启选择器不请求 `skins.json`，缩略图懒加载，模型不进入首屏静态依赖。
切换预载范围中止旧任务、按最新范围增量补缺，不删除已有缓存；战斗闸门继续暂停批量下载，
手动暂停、关闭预载或清理不被自动恢复覆盖。
ZIP 仍校验并保存包内未选择的有效皮肤，导出包含全部有效缓存；只在导入后的网络补缺按范围过滤。

## 名片皮肤头像

头像选择分两步：先搜索或按稀有度选择干员，再选择该干员的默认头像或皮肤头像。第二步可返回干员列表，
保留搜索和稀有度；取消或关闭不更改原选择。皮肤目录仅在第二步读取，失败可重试，默认头像始终可选。
只列出目录中且 `assets.chars[charId].skins[skinId].avatar` 已有头像的皮肤，不要求部署战场模型，
不切换 `skinsEnabled` / `preloadSkins`，也不下载模型。缺少所选皮肤时保留偏好并显示该干员默认头像。

沿用 `sp.pref.room.card` 和 `room.card` 的 `{ charId, avatar }`：`avatar` 可为旧的干员 ID 或完整皮肤 ID
（如 `char_498_inside@kitchen#2`）。`charId` 决定房间立绘，也支持完整皮肤 ID。服务端校验格式及各自所属干员，
URL 仅从该干员的素材清单解析；未知皮肤不构成任意 URL。大厅、房间、成就和结算页使用同一选择。
结算同盟卡的立绘优先使用该玩家选择的房间立绘；未选、素材缺失或旧数据沿用阵容最高阶干员作为回退，
不使用头像或其他玩家的本机选择替代立绘。
复用原同步、断线重发及 Session/座位持久化，旧偏好无需迁移，不进入 Match Worker 游戏状态。

## 皮肤立绘

现有立绘位置统一支持皮肤：干员调配详情和卡片、商店、干员详情（含查看队友和战斗单位）、自选卡片的默认回退、
个人结算阵容和同盟结算卡。游戏内立绘沿用所属玩家的基础 chessId 皮肤选择及观看者的 `skinsEnabled`，
精锐沿用同一选择；战斗单位优先使用该场战斗携带的皮肤。AI、补位继续默认；已填自选槽位使用自己的选择，不借用观看者的皮肤。
关闭显示立即恢复默认，保留已选皮肤；立绘缺失或请求失败按普通/精锐回退原立绘。

房间“更换立绘”先选干员，再选默认或已部署的皮肤立绘；返回保留搜索和稀有度，取消不保存。
目录仅第二步按需加载，保留加载、重试、空状态及已选素材缺失提示。
沿用 `{ charId, avatar }`，`charId` 可为旧干员 ID 或完整皮肤 ID，与头像独立，按所属干员的素材清单解析。
名片立绘与名片头像一样独立于战场显示/预载开关，不要求模型；同房玩家、观战者及结算读取该玩家自己的选择。
未知皮肤保留偏好并回退该干员原立绘，陌生干员、外部 URL 或非法路径仍拒绝。

素材来自 yuanyan3060/ArknightsGameResource 的 `portrait/{portraitId}.png`（180×360），
`portraitId` 已按官方 `skin_table.json` 对照写入研究表。无需下载数 MiB 的全尺寸 `skin/` 原画。
清单字段为 `chars[charId].skins[skinId].portrait`；立绘属于可选皮肤预载、缓存与 ZIP 范围，沿用素材 CDN。

## 部署皮肤素材

没有浏览器安装接口或 `room.skin.install`，游戏服务器不代玩家访问第三方下载站。
管理员在部署机运行以下命令，不对开发机现有共享素材目录自动执行安装：

```sh
node tools/build-skins.mjs
node tools/install-skins.mjs list
node tools/install-skins.mjs add 'char_498_inside@kitchen#2'
node tools/install-skins.mjs add-char char_498_inside
node tools/install-skins.mjs add-all
# 只为当前已安装的皮肤补齐立绘，不重装模型或改动安装选择：
node tools/install-skins.mjs portraits
node tools/asset-hashes.mjs
```

`add-all` 可选，下载量以实际成功文件为准。通过原 `processModels()` / 动画角色解析，以成功 Front 模型更新
`data/assets.json`。`data/skins-installed.json` 是本部署选择记录，忽略且不随源码提交，不复制另一部署记录。
再次 `npm run assets` 只保留该记录中的皮肤；`remove <skinId…>` 移出清单，磁盘文件暂留。
安装可中断重试；清单和记录各自原子写入，中断在两次写入之间时重新安装修复。不要并行运行安装/素材重建工具。

同步新的 `data/assets.json`、`data/skins.json`、`data/asset-hashes.json` 到服务器及数据 CDN；
同步 `public/assets/spine/op/<charId>/<skinStem>/`、`public/assets/char/avatar/skin/` 和 `public/assets/char/portrait/skin/` 到素材 CDN。
保留 CDN 前缀、CORS 头并按既有策略刷新缓存，目录表不能替代素材部署。数据更新后，若部署提供
`scripts/copy-data-to-nginx.sh`，核对实际 Nginx alias；当前 `srv` 配置在仓库根目录执行：

```sh
sudo bash scripts/copy-data-to-nginx.sh ./data /opt/1panel/www/sites/wei.linxia.dev/index/srv
```

重新构建并重建镜像/容器，保留挂载、Redis 和公告排期；旧数据/素材挂载可能覆盖镜像内容。
更新 SW（`resources/common.js` 变化）和 UI 语言 JSON。不承诺未经实测的线上进行中对局跨版本无缝恢复。
本机直接运行 Node 时同样需要重启原服务进程：只重新构建、刷新页面会更新前端文件，但旧进程仍可能按旧规则拒绝
皮肤立绘的 `room.card.charId`，返回 `BAD_MSG / bad field charId`，此时房间继续展示上次已确认的立绘。

## 协议和恢复

`room.skins { skins: { [baseChessId]: skinId } }` 有数量/长度/格式约束及重消息限流；
服务端允许 DIY 基础槽位（其 `visible: false` 仅表示不属于普通共享干员池），过滤隐藏、精锐及非基础棋子，身份取当前会话。观战者只保存未来偏好，不修改被观战者。
未知但格式合法的 skinId 不构成 URL；渲染只查部署清单，查不到用默认。
偏好进入 Session、座位、等待队列、外部匹配队友、Match Worker、检查点和连续恢复；旧检查点为空，
退出/存活/空原房间容器规则不变。
`m.public.players[].skins` 仅非空时出现，战斗输入 → Unit → `unitInfo.skin` 传递所属玩家选择；
普通快照元组和战斗结果不变。

### Summons extracted with their owner outfits

**Extracted from a local client.** A server's owner who has the official client can write these appearances with the
job that writes the operator outfits: `tools/local-extract/extract.py --only skins` reverses the official
`charSkins[*].tokenSkinMap` and writes every pair whose owner outfit the run selected as
`tokens[<tokenId>].skins[<owner skin id>] = { name, group, avatar?, spine: { front, back? } }` into the same cosmetic
plugin and the same `skins.json` overlay as those outfits (docs/ASSETS.md "Official outfits and the picture gallery";
DESIGN §37.351). The model is the prefab named `tokenSkinId` inside `skinpack/<tokenId>.ab`, the `token_*` pack whose
file name is the token id (its Spine is read through the prefab's SkeletonDataAsset), with Front / Back decided by the
node names as for an operator (never the order; a one-sided model is the front). The avatar is the 180×180 Sprite
named `tokenSkinId` in `spritepack/ui_char_avatar_*.ab`; when the client has none, the record carries no avatar and the
summon's own is the fallback. `name` and `group` are the OWNER outfit's `displaySkin.skinName` and `skinGroupName` (a
summon has no name of its own). A summon's record carries no voice slot, and the extraction
writes no `portrait` / `illust`: the summon's own pictures are the fallback.

The summon appearances are a run of the outfit job, not a roster of their own: `--only skins/<charId>` writes that
operator's outfits and the summon appearances keyed by them, and `--limit N` counts operator outfits alone, so a
limited run writes the summon appearances of the owner outfits it kept. They share the operator outfits'
`local-skins-N` parts — 200 MiB, 5000 files and 2000 folders per part, one budget for both kinds — instead of parts of
their own. A part's `plugin.json` description names the summon outfits when the part holds any (a part of operator
outfits alone does not claim them), and a part that holds summons alone is packed and passes
`node tools/plugin.mjs check --strict` like any other. One summon keeps at most 64 appearances (the plugin's limit,
docs/PLUGINS.md §9): the extractor writes the
first 64 in official order and warns about the rest. Two appearances belong to units with no model by design: `token_10039_ulpia_block_epoque#48` is the 「[从不混淆的方向](https://prts.wiki/w/%E4%BB%8E%E4%B8%8D%E6%B7%B7%E6%B7%86%E7%9A%84%E6%96%B9%E5%90%91)」 that 乌尔比安's 「必须开辟的通路」 leaves on the original tile, and `token_10055_phatm2_mndclv_sightseer#4` is 酒神's 「[迷狂牢笼](https://prts.wiki/w/%E8%BF%B7%E7%8B%82%E7%89%A2%E7%AC%BC)」 from 「空剧场」. Their prefab has no SkeletonData, so the
run skips them with their names in the log; that is expected, not a lost appearance. Of the 59
summons the source module's client knew, 11 are not among the 60 `token_*` entries of `data/assets.json`, so the plugin
asks for `assets.add` (docs/PLUGINS.md §9); the other 48 are overrides. That client exported 88 summon outfits over 57
summons; the gamedata snapshot this repository pins (`skin_table.json` at 6f63c14e) lists 87 summon outfits over
59 summons, with the same 11 / 48 split against `data/assets.json` — the count depends on the client; the 172 quoted under "Outfit voices" is the official full table's count, which no
single client needs to carry. The art stays on that machine: `out/local-extract/` is git-ignored, and neither the
repository nor a release package ships it (docs/ASSETS.md).


## 验证范围

新增 `test/skins*.test.js`、`test/skin-tools.test.js`、`test/ui/skins.test.js`、`test/render/skins.test.js`，
并补资源范围、ZIP、战斗闸门、Vite 模拟比对及恢复回归。Node/Fake Pixi 不等于真机浏览器或 CDN 验收。
发布前手动验证：多玩家不同皮肤、另一观看者关闭显示、精锐和向上朝向、简化战场、断线重连、SW 更新、
仅音频/仅皮肤预载、战斗中切换范围和 ZIP 导入后的补缺。
The maintainer's 2026-10-18 **option A** makes a `skins` record with pictures but no Spine wearable.
The picker labels it 「仅更换头像与立绘」. Its owner's avatars and portraits change, including loadout (the list
and the 卡片视图) / DIY, shop / reward cards (the DOM card and the canvas shop's card, §37.240), detail panels, bond members, thumbnails, settlement / result rows, combat metrics and the DOM fallback field.
Battle Spine keeps the effective operator's default Front / Back. Missing image fields independently use the
operator's existing normal / elite fallbacks; removing the plugin restores defaults without erasing the saved choice.
Model outfits retain their model resolution and picture fallbacks. A replacement directly on `chars[charId]`
without a `skins` entry still does not enable the picker.

### 2026-10-18 自选皮肤验证

- 皮肤/DIY 的针对性回归通过，覆盖 Session/座位、队列、完整 Match Worker 连续恢复、普通/精锐、所属玩家及战斗输入。
- Chrome 1280×720 与 844×390 真实操作及截图检查通过；使用线上已有的推进之王皮肤素材验证选择、取消/Esc、刷新保存、准备场及战斗模型。
- Vite 生产构建、打包模拟与 Node 结果比对（含自选皮肤不改变战斗结果）、类型检查通过；没有改动或提交生成素材。

### 2026-10-14 本次验证

- 修改前相关资源/大厅/匹配/持久化/Worker 基线：408 通过、0 失败。
- Node 22.23.3，`node --test --test-concurrency=4`：7041 项，7020 通过、0 失败、21 跳过；
  跳过的浏览器等测试不作为实测证据。最终全量耗时约 402 秒。
- `npm run golden`：全部 287 场景匹配，无黄金基线变更。
- `npm run build`、Vite 打包/Node 模拟比对（包括所属玩家皮肤及不改变战斗结果）、`npm run typecheck`、
  发行包白名单、`git diff --check` 均通过。构建保留原有大分包警告。
- 真实 Redis 可达；原恢复测试通过，补充完整 Match Worker 经过三次 Redis 重启后皮肤 Session/检查点仍一致；
  新增外部匹配队友的本地/Worker 双重连续恢复、观战权限及旧检查点默认值回归通过。
- lint：0 错误、154 警告；导入检查仍列出与修改前完全相同的 3 条 Node-only `nodeData.js` 提示。
  新界面文本补齐四个语言包；英语 1379/1379，另三包保留既有 197 条缺译回退，无格式错误。
- 首次全量暴露文档头部约定、协议监控白名单、设置/模型签名断言和发行白名单预期，均已适配；
  ZIP 配额测试原先假定并发文件顺序，改为先等待首个成功写入再制造配额失败，不改变生产导入逻辑。
- 未下载整套皮肤，开发工作树当前安装数为 0；未改动原工作区公告、素材清单或其他正在进行的修改。
  浏览器、真机、Docker 和真实 CDN 素材下载尚未实测。

## 主线 v0.3.3 外观能力适配

外观目录同时读取本服安装清单及已启用外观插件的合成素材清单。仅图片的外观也可以选择，战斗模型回退干员本体；支持放大预览和失效素材回退。
保留本分支皮肤总开关、独立自选槽位选择及与战斗皮肤分离的名片立绘／头像，不引入另一套本机偏好或同步引擎。
主线的 `ownerSkin` 等展示工具通过当前版本的干员与槽位映射读取同一份偏好。历史版本数据切换须重新核对这一映射。

主线设计演进的原始说明保留在 `docs/history/0.3.1.md`、`docs/history/0.3.2.md`；实际维护与迁移验证见
[MERGE_MAINLINE_2026-11-05.md](MERGE_MAINLINE_2026-11-05.md)。

### 主线 v0.3.3 适配

普通干员的选择改用稳定的 charId，跨活动版本保留；自选槽位继续独立设置。皮肤选择器仍保留启用/关闭、未安装与失败重试状态；皮肤之后是「潜能与练度」。策略选择左栏使用紧凑的博士头像与策略状态，不再展示干员立绘；博士头像与公开档案入口保持独立。房间独立立绘与个人头像继续分别设置，不随战斗皮肤切换。
