# Golden results

## 2026-12-27 恢复主线模式盟约激活规则

恢复固定未载入盟约的激活限制及助力高档计数后，重新运行 r129 的同一批七版本共 74 个单场，全部匹配 `318f1ce57`，无引擎错误。仅恢复下文曾重算的 66 个期望；其余场景和整局基线未改。逐场对照收据在 `.state/fixed-bonds/compare`。

## 2026-12-27 合入 r129

沿用 `318f1ce57` 的七版本基线，含官方攻击时序与规程 3.1.2。74 个单场抽样无引擎错误；隔离进程仅恢复主线模式名单的盟约激活限制，即全部匹配主线。仅重算其中 66 个本服差异：第一期两版 `roster-005/029/035`，第二期两版 `roster-005/011/017/023/029/035/041/047`，规程三版在第二期列表上另加 `roster-053/059`，七版均更新 `standin-03/09`。定向重算与首次采样相同。整局沿用主线基线，未重跑完整矩阵。

## 2026-12-21 合入 r118：官方攻击时序和本服盟约规则

主线 `a75e4b7e3` 的技能帧数、整帧攻速、攻击前摇和两种敌人能力影响六个版本的战斗摘要（§37.519–§37.524）。
本服完整比对第二期下半及第三期上下半的五类单场场景，另外三个版本覆盖快速子集与所有标准模式单场。共 980 场，零引擎错误。
其中 926 场直接匹配主线。余下 54 场均为模式盟约名单生效的单场：本服只以它限制干员池，盟约仍可激活。
隔离进程只恢复 `computeBonds` 跳过 `modeInactiveBonds` 的主线条件后，这 54 场逐项与主线匹配。用 `--only` 按本服规则重算，结果与首轮计算一致：

| 版本 | roster | standins |
|---|---|---|
| 第一期上下半，各 5 场 | `roster-005`、`roster-029`、`roster-035` | `standin-03`、`standin-09` |
| 第二期上下半，各 10 场 | `roster-005`、`roster-011`、`roster-017`、`roster-023`、`roster-029`、`roster-035`、`roster-041`、`roster-047` | 同上 |
| 第三期上下半，各 12 场 | 第二期同组场景加 `roster-053`、`roster-059` | 同上 |

另串行运行第二期下半全部 21 场整局。合并前 `7da88d39e` 的运行结果与当时的存储期望已有 21 场差异；合并后与 r118 主线也有 21 场差异，两轮的引擎、模拟及调度错误均为零。整局差异没有像单场一样逐条归因，因此不写入本服重算结果，保留主线整局期望。
详见 [本轮合并记录](../../docs/MERGE_DEV_2026-12-21.md)。

## 2026-12-14 合入 r112 与渡桥预放车修复

三期上下半的 `roster-005`、`roster-029` 同时涉及渡桥预放车和模式的盟约名单。
本服只用名单限制干员池，仍按在场成员激活盟约。这四场在合并前后的本服模拟摘要逐项一致。
在隔离进程中仅恢复上游 `computeBonds` 跳过 `modeInactiveBonds` 的条件，四场均与基于
r112 的 #1097（`1b0599f07`）一致。按本服规则定向重算这四场。
下半 `roster-007` 同时涉及畸变恶性瘤和渡桥，采用两处修复共同生效的结果。

## 2026-12-09 规程移动召唤漏怪

寄生者、巨岩蛛周期召唤、饲育者及集养者的移动子体采用敌人资料的计数规则。
按预定波次及复苏特训阵营选取 50 场，逐场对照旧、新实现（上半 24，下半 26）；
两轮引擎及调度错误均为零。更新修复前和存量基线一致的 24 场：

- 上半：roster-006、018、019、020、021、043、045、048；standin-11；diy-045。
- 下半：roster-004、018、019、020、024、031、034、036、043、045；standin-10、11；diy-022、039。

另外 12 个受影响场景在修改前已与基线不一致，保留其摘要。14 个场景新旧实现一致。
下半整局 `coop2-ABYSS-10-boosted` 的最终目标生命值由 96 降为 65，系本次计数变化及后续回合的连锁影响；
其旧摘要亦有差异，不覆盖。两期详细逐场对照收据在 `.state/runtime-enemy-leaks-20261209`。


## 2026-12-03 三期岩蛛和沙地兽亡语漏怪

变异岩蛛、变异巨岩蛛、变异沙地兽及其 α 型的亡语子体计入击败和漏怪。对含这些敌人的
15 场独立战斗做修复前后对照，实际出怪、击杀及进入蓝门的事件一致，计数和快照摘要随之变化。
`diy-045` 中有 125 次子体击败、6 次子体漏怪重新计入统计。

以下 13 场在修复前匹配基线，已更新：

- `roster-001`、`roster-002`、`roster-003`、`roster-004`、`roster-006`、`roster-027`、`roster-034`、
  `roster-048`、`roster-051`、`roster-058`。
- `standin-10`、`standin-11`、`diy-045`。

`roster-005`、`roster-041` 在修复前已有差异，保留原基线。另对照复苏特训的 6 场整局，胜负、
通过回合和最终目标生命值一致。`solo-FUNNY-1` 从第 2 回合多计 8 次击败，`coop2-NORMAL-1-coverage-standins`
和 `coop2-NORMAL-1-unowned-roster` 从第 5 回合双方各多计 30 次击败，后者的最终领袖剩余血量随之变化。
这 3 场也存在修复前的基线差异，保留原摘要。两轮计算的引擎及调度错误均为零。

## 2026-12-02 三期萨卡兹亡语漏怪

重生造物按敌人资料计入漏怪和击败统计，仍在预定波次计数之外。独立对照只切换亡语的计数覆盖。
两个含受影响敌人的隐秘核心战场在修改前均与存储基线一致。新版的 `hidden-boss_8-pair`
计入 8 次子嗣击败（12 → 20），`hidden-boss_16-pair` 计入 6 次击败（10 → 16）和 2 次漏怪。
Boss 的实时扣血本来就读取目标价值，正常战场的漏怪与联防归属由新增定向回归验证。

干员与盟约家族更新以下场景。它们在修改前与存储基线一致，差异来自重生造物击败或漏怪数：

- `roster-002`、`roster-003`、`roster-004`、`roster-019`、`roster-020`、`roster-021`、`roster-022`、`roster-026`、
  `roster-027`、`roster-030`、`roster-033`、`roster-037`、`roster-039`、`roster-040`、`roster-043`、`roster-057`。
- `bond-victoriaShip-low`。

`roster-023`、`roster-041` 在修改前已有摘要差异，保留其存储结果。含受影响敌人的 `diy-020` 对照一致。

三期整局计算修改前全部 14 场，并逐个复算包含复苏特训敌人的 6 场。
胜负、通过回合及最终目标生命值一致，以下场景自所列回合出现可归因于本次的变化：

| 场景 | 首次变化 |
|---|---|
| `solo-FUNNY-1` | R1 击败数 3 → 4 |
| `coop2-NORMAL-3` | R1 漏怪 0 → 1，触发联防并拦下 |
| `coop2-ABYSS-10-boosted` | R8 漏怪 5 → 7，击败数随之更新 |
| `coop2-NORMAL-14-standins` | R1 双方各多计 1 次击败 |
| `coop2-NORMAL-1-coverage-standins` | R6 双方各多计 7 次击败 |
| `coop2-NORMAL-1-unowned-roster` | R6 双方各多计 7 次击败 |

这 6 场在修改前已有基线差异，保留其存储摘要，避免将既有整局差异一起覆盖。
新旧计算的引擎、日志、模拟和分发错误均为零。

## 2026-11-23 dev 集成完整比对

本轮恢复本机完整验证，以 `--jobs 1` 计算五个版本、六个家族的全部 1,254 场。
1,129 场与存量基线一致，125 场存在差异，所有场景的引擎／调度／模拟错误计数均为零。
各版本的盟约、战场及自选家族全部一致；差异位于干员、补位和整局家族。
合并前独立对照已复现快速子集中的既有差异；本轮保留实际结果和差异记录，未批量覆盖为新基线。
详细验证和合并适配见 [合并记录](../../docs/MERGE_DEV_2026-11-23.md)。

## 2026-11-20 dev 集成验证状态

随 `dev bb1172306` 接收主线重算的基线；本服保留完整炮台、指令实例等差异。
本轮未执行完整 golden 或本服全量重算，主线基线不代表本服组合已通过。定向及浏览器结果见
[合并记录](../../docs/MERGE_DEV_2026-11-20.md)。

## 2026-11-12 补全三期多人禁用数量

用户官服标准／险境截图及确认：多人标准随机 0 核心＋2 附加，险境／绝境／终极随机 5＋5。
标准原表的 2 核心＋6 附加固定移除继续保留且不占随机配额；单人待补证，不改变现状。
三期 matches 全部 14 场串行重算，setup（地图、Boss、隐藏 Boss、敌方阵营）均不变，模拟错误计数均为零。
单人 2 场及终极 3 场逐字段不变；标准／险境／绝境下列 9 场因禁用数量改变可用干员池而更新：

- `coop2-NORMAL-3`：R2 首次改变 board, bonds, killed, layers, leaks, lp。
- `coop2-HARD-4`：R6 首次改变 board, bonds, killed, layers, leaks。
- `coop4-FUNNY-6`：R1 首次改变 board, bonds, deployed, killed, leaks, lp。
- `coop2-NORMAL-8-serverrun`：R1 首次改变 board, bonds。
- `coop2-NORMAL-14-standins`：R1 首次改变 board, bonds。
- `coop2-NORMAL-70-diy`：R1 首次改变 board, bonds。
- `coop2-NORMAL-1-coverage-standins`：R1 首次改变 board, bonds。
- `coop2-NORMAL-5-coverage-diy`：R2 首次改变 board, bonds。
- `coop2-NORMAL-1-unowned-roster`：R1 首次改变 board, bonds。

后续商店抽取、阵容、盟约层数和战果随之变化；不修改敌方生成或悬赏池。其它版本／家族未在此轮重算。


## 2026-11-12 移动召唤者保留合法召唤物

依据用户官服录屏观察，准备阶段移动／互换召唤者不再无条件收回仍合法的召唤物。
默认二期全部 21 场 matches 已串行比对，发现 5 场与旧基线不同；对这 5 场分别恢复 `934c79bf`
的三个移动／召回方法，随后与新实现各计算一次，隔离本次影响：

- `solo-HARD-2`：仅 `rng.bots` 9227→9223；逐回合阵容、统计、setup 及最终结果不变。
- `solo-ABYSS-1`：仅 `rng.bots` 8682→8678；逐回合阵容、统计、setup 及最终结果不变。

移除无条件召回后，合法召唤物不再被临时收回、参与重复排阵的随机选择，因此这两场少 4 次 AI 随机调用。
以上两项使用本次实际计算的 digest 更新，其余基线不覆盖。
`solo-FUNNY-1`、`solo-FUNNY-2`、`coop4-FUNNY-6` 的差异在旧实现已存在，且新旧实现逐字段相同；
属于本次开始前的基线差异，不能归因于此项 QoL，也不在本次更新中掩盖。
三期全部 14 场串行重算，11 场与原基线逐字段一致。对另外 3 场使用旧方法复算，旧实现与原基线完全一致；
以下新差异均由保留合法召唤物造成，setup 与错误计数不变（错误均为零）：

- `coop4-FUNNY-6`：R11 移动罗比菈塔时，旧实现把 (10,8)、(9,9) 两枚合法造型仪收回；新实现保留，R11 起阵容及后续盟约层数变化。
- `coop2-ABYSS-10-boosted`：R15 移动温蒂时，旧实现收回 (12,7) 的合法液氮大炮；新实现保留，最终队伍 LP 675→602、伤害和击败统计变化，仍胜利并通过隐藏核心。
- `coop2-NORMAL-1-coverage-standins`：R13 调整鸿雪及另一组干员互换时，旧实现收回仍合法的打字机／Mon3tr；新实现保留，R13 起阵容、层数及后续结果变化，最终队伍 LP 16→25。

三期只更新以上三个实际计算的 digest，不复制主线／其它分支基线。
其余历史版本及其它 golden 家族未在本轮全量计算。定向验证结果见 [变更记录](../../docs/history/0.4.0.md)。


## 2026-11-12 茧的受击区域

按官方客户端两形态根 BoxCollider2D，将生成数据补为 4.95×2.95、向上偏移一格。
以 `146c5751` 为对照，三期 fields 仅以下四场变化，其余 30 场逐字段不变：

| 场景 | 200 秒结束时 Boss 剩余生命 | 原因 |
|---|---|---|
| `boss-boss_12-pair` | 4,191,815 → 2,148,098 | 扩大受击区域后，双方边缘攻击可命中 |
| `boss-boss_12-solo` | 1,159,356 → 523,841 | 同上，单人场 |
| `hidden-boss_15-pair` | 15,573,193 → 14,582,155 | 同一官方矩形，隐秘核心多人场 |
| `hidden-boss_15-solo` | 5,166,811 → 5,041,209 | 同上，隐秘核心单人场 |

后续伤害、治疗、击败数、蛛网和随机流变化均随命中变化保留，不改变 Boss 攻击原点或中心溅射。
`test/sim/cocoon-body.test.js` 单独覆盖两形态的 15 格实际攻击、四侧受击区域外的攻击探针、
半径／索引去重和真实单／多人准备预览；普通敌人及其它 Boss 不随此次生成变更。

含茧的三场整局中，`coop2-NORMAL-1-coverage-standins` 和 `coop2-NORMAL-1-unowned-roster`
不变；`solo-FUNNY-2` 在第 9 回合对茧的战斗由失败转为胜利，结束时剩余 Boss 生命 113,613→0、
队伍 LP 0→23、通过回合 8→9，对应结果随之更新。

## 2026-11-12 茧的可选性过滤

茧两形态的普通攻击／淤困捕食在 HP 排名之前使用标准 `allTargets`，修复裁度六叙拉古隐匿仍被选中。
官方客户端 Attack／Net 的 `_ignoreTargetFree`、`_forceIgnoreCamouflage` 均为 0；酸雨和已有中毒不变。
以 `67e00cc4` 的旧过滤逻辑为对照，四个茧战场逐字段符合原基线；修复后只有下列两场变化，
普通 `boss-boss_12-pair`／`boss-boss_12-solo` 不变。最早目标名单差异通过逐次索敌探针确认：

| 场景 | 首次索敌变化及原因 |
|---|---|
| `hidden-boss_15-pair` | 56.2667 秒：不可选的 `token_10026_bgsnow_subbow` 不再挤占名额，转而命中下一位可选干员 |
| `hidden-boss_15-solo` | 0 秒：两个不可选的 `token_10027_ironmn_pile3` 不再占用名额，转而命中下一位可选干员 |

后续伤害、蛛网、击败数和随机流的连锁变化随该修正保留，仅更新这两场。
三期 fields 全部 34 场通过；含普通／隐秘核心茧的整局 `solo-FUNNY-2`、
`coop2-NORMAL-1-coverage-standins`、`coop2-NORMAL-1-unowned-roster` 与原基线完全一致。
裁度真实盟约替换、隐匿／迷彩／不可选／沉睡／起飞、无目标恢复、已有中毒及酸雨例外
由 `test/sim/cocoon-targeting.test.js` 覆盖，不以这两个召唤物场景替代实际策略交互验证。

## 2026-11-11 极光／忍冬特质升级

按固定表 `6f63c14e` 的 count／delta_count／max_count／n 修正为逐次收益上限，并按用户确认
在同玩家同名干员间共享升级进度。三期 matches 的 14 场逐字段符合已有基线，无需更新 JSON。
这些整局没有形成改变摘要的升级收益组合；不能以整局不变代替新边界验证。
`test/match/garrison-upgrades.test.js` 明确覆盖购买／出售后再买、普通／精锐、重复／复制／投资人触发、
封顶后继续发放、跨玩家隔离、跨回合及卖光后存档恢复；服务端及 UI 预览另核对商店和奖励详情。

## 2026-11-11 “暴躁铁皮”装备与通讯机

官方 `charChessDataDict.equipSlotNum` 为普通 4／精锐 6，生成与配发链路此前误用默认 2。
通讯机按玩家补充的特殊豁免，只允许标记载体自身的普通副本越过商店等级及非商店过滤；不取消普通候选限制。
定向比较现有含森蚺策略的三期 `coop4-FUNNY-6`，摘要逐字段不变，错误为零，因此不更新基线。
实际填满 4／6 格、指定替换、消耗品、plus 配对、Ⅱ级通讯机 1／2 副本及即时精锐化后的装备返还
由 `ironhide-items` 的服务端／客户端定向测试覆盖，不以该单场 golden 冒充这些新增边界的行为验证。

## 2026-11-11 三期多人终极模拟 5＋5 禁用数量

依据用户提供的官服盟约页截图，并由用户确认模式为多人终极模拟，只将三期 `mode_multi_abyss`
的附加盟约禁用数由 4 改为 5。核心仍按 10 个候选抽取一半；其它模式的数量及悬赏规则不变。
以 `e53af020` 为对照，完整比较三期 14 场 matches，只有以下 3 场变化，其余 11 场逐字段一致；
全部场景地图、Boss、隐藏 Boss、敌方阵营及策略选择不变，引擎／模拟／分发／日志错误均为零。

| 场景 | 首回合差异及原因 |
|---|---|
| `coop3-ABYSS-5` | 三位玩家阵容摘要，ai_0／ai_2 的盟约和层数；新增禁用改变可用池 |
| `coop4-ABYSS-7` | ai_0 阵容及灵巧盟约摘要；新增禁用改变可用池 |
| `coop2-ABYSS-10-boosted` | ai_1 阵容与盟约摘要，击败数 4→3、漏怪 0→1；新增禁用改变可用池 |

后续库存、抽取、AI 和战斗连锁变化保留，仅通过生成器更新这 3 场基线，不更新其它家族或旧赛季。
32 个种子的 5＋5、其它模式数量隔离及核心优先禁用规则由 `test/match/bond-groups.test.js` 覆盖。

## 2026-11-11 伊桑售出奖励修正

以 `35157cc7` 为对照，仅修正 `SERVER_MOST_BOND` 售出分支：跳过没有所属成员的全体精锐计数、
限制当前商店等级并排除售出者自身。三期 matches 的 14 场正序／逆序各运行一次，确定性完全一致，
引擎／模拟／分发／日志错误均为零。地图、Boss、隐藏 Boss 及敌方阵营 setup 全部不变。

唯一变化场景 `coop2-NORMAL-3` 从第 11 回合开始：奖励候选修正改变两位玩家的阵容与盟约，
该回合 ai_1 击败数 17→24、漏怪 12→5，后续库存、AI 决策与随机流随之分歧。
最终仍为通过 13 回合后失败，Boss 剩余生命 1,050,196→725,718。
其余 13 场逐字段不变，不更新其它家族或旧赛季基线。伊桑普通／精锐、等级上限、自身副本及缺货边界
由 `test/garrisons/regulation.test.js` 定向覆盖；旧版余不限等级及可抽取自身由 `test/content/garrisons_meta.test.js` 验证。

## 2026-11-11 三期核心优先禁用修正

先前把“任一核心被禁用”与“全部附加盟约被禁用”作 OR，误禁有可用核心的干员。
现改为有核心时仅检查核心全禁，无核心时才检查附加盟约全禁；商店、奖励、自选库存共用此判定。
可用干员增加也改变 `bondLive` 及策略候选，因此部分场景在第一回合先表现为策略初始生命值或资金变化。
以 `1198548d` 为对照，只更新三期 matches；14 场正序／逆序各运行一次，结果完全一致，
引擎／模拟／分发／日志错误均为零。地图、Boss、隐藏 Boss 和敌方阵营的 setup 逐字段不变。
以下 14 场均从第 1 回合开始分歧，其后抽取、阵容、战斗和 RNG 的连锁变化一并保留；未修改其它赛季或家族基线。

| 场景 | 首回合变化 |
|---|---|
| `solo-FUNNY-1` | 阵容／装备摘要、盟约摘要 |
| `solo-FUNNY-2` | 阵容／装备摘要、盟约摘要、部署人数、资金消费、目标生命值；策略候选变化（ai_0: band_upgrade → band_fund） |
| `coop2-NORMAL-3` | 目标生命值；策略候选变化（ai_0: band_ioleta → band_survive） |
| `coop2-HARD-4` | 目标生命值；策略候选变化（ai_1: band_cannot → band_rich） |
| `coop3-ABYSS-5` | 目标生命值；策略候选变化（ai_0: band_price → band_dance, ai_1: band_emperor → band_qalaisa, ai_2: band_evolve → band_shield） |
| `coop4-FUNNY-6` | 阵容／装备摘要、盟约摘要 |
| `coop4-ABYSS-7` | 目标生命值；策略候选变化（ai_1: band_shield → band_smith, ai_3: band_protect → band_ducklord） |
| `coop2-NORMAL-8-serverrun` | 阵容／装备摘要、盟约摘要、部署人数、资金消费、目标生命值；策略候选变化（ai_0: band_fund → band_protect） |
| `coop2-ABYSS-10-boosted` | 资金消费；策略候选变化（ai_1: band_fund → band_protect） |
| `coop2-NORMAL-14-standins` | 阵容／装备摘要、盟约摘要、目标生命值；策略候选变化（h_0: band_ursus → band_lethania） |
| `coop2-NORMAL-70-diy` | 阵容／装备摘要、盟约摘要、部署人数、击败数、漏怪数、目标生命值；策略候选变化（h_0: band_breakaway → band_mess, ai_0: band_yan → band_clementia） |
| `coop2-NORMAL-1-coverage-standins` | 阵容／装备摘要、盟约摘要 |
| `coop2-NORMAL-5-coverage-diy` | 阵容／装备摘要、击败数、漏怪数、目标生命值；策略候选变化（h_0: band_emperor → band_qalaisa, ai_0: band_evolve → band_shield） |
| `coop2-NORMAL-1-unowned-roster` | 阵容／装备摘要、盟约摘要 |

## 2026-11-11 三期本分支整局基线

三期 `matches.json` 原样来自主线 `54d24b2b`（blob `c3ed8f6c`），此前合入记录已注明完整黄金比对待补。
本分支保留自己的 AI／经济规划、赠品库存和 Boss 等规则；例如 AI 仍使用原有阵容／经济规划及最高 6 级，
不包含主线后续的 5 级上限、协作候选阵容与策略权重调整，因此不能把主线 AI 的整局结果当成本分支基线。
在独立工作树按 `c528628b`、原有奖励池串行重算全部 14 场，最早分歧在第 1／2 回合的阵容或战斗结果，
引擎／模拟／分发／日志错误均为零；本次先单独记录已有行为，未改变 AI 或其它玩法实现。

相对原主线文件，变化场景为：`solo-FUNNY-1`、`solo-FUNNY-2`、`coop2-NORMAL-3`、`coop2-HARD-4`、
`coop3-ABYSS-5`、`coop4-FUNNY-6`、`coop4-ABYSS-7`、`coop2-NORMAL-8-serverrun`、
`coop2-ABYSS-10-boosted`、`coop2-NORMAL-14-standins`、`coop2-NORMAL-70-diy`、
`coop2-NORMAL-1-coverage-standins`、`coop2-NORMAL-5-coverage-diy`、`coop2-NORMAL-1-unowned-roster`。
没有增加或删除场景；此结果仅覆盖三期 matches，不代表其它版本／家族或完整 CI 已补跑。

### 三期装备奖励池修复

以上述本分支基线为对照，仅五个装备池发生数据变化；全部 14 场正序／逆序各运行一次，结果完全一致、
四类错误均为零。只有 6 场变化，另 8 场逐字段相同：

| 场景 | 最早变化回合 | 首个变化及原因 |
|---|---|---|
| `coop2-HARD-4` | 9 | 新奖励改变装备／阵容摘要和杀敌数，继而改变 LP 与后续经营 |
| `coop4-FUNNY-6` | 9 | 奖励池改变装备与盟约层数，后续 AI 选择及结果随之变化 |
| `coop4-ABYSS-7` | 10 | 特殊重锤池改变装备摘要，后续奖励和 RNG 发生分歧 |
| `coop2-NORMAL-8-serverrun` | 10 | 奖励可正确发放后本回合消费变化，后续抽取／阵容变化 |
| `coop2-NORMAL-1-coverage-standins` | 10 | 维多利亚奖励池改变两名玩家的装备摘要及后续 AI 行为 |
| `coop2-NORMAL-1-unowned-roster` | 10 | 同上，保留没有自有普通干员的补位路径 |

物品范围和推定权重见 [DATA.md §8](../../docs/DATA.md#8-choicesjson--机变-draft-data)。
实际获得凯瑟琳普通／精锐共 32 次、各池物品可达性、异客和谢拉格发放另有定向用例；
不以整局随机阵容是否碰到某位干员代替其获得行为检查。其它家族、旧版本及完整 CI 本轮未重跑。

2026-11-05：主线 dev 精选移植重算四版共 998 个场景，无删除、无模拟异常。
相对 `96ff8ab0` 的逐项差异见 [本轮审阅记录](../../docs/GOLDEN_DEV_2026-11-05.md)。

The simulation is deterministic: the same seed and inputs give the same battle and the same match, bit for bit. These
files record the exact outcome of a fixed corpus of seeded scenarios, so a change that alters gameplay — even one meant
to be a pure refactor that only reorders random draws, hook order or iteration order — fails loudly instead of slipping
through.

- `tools/golden.mjs` builds the corpus from `data/*.json` (fixed order, fixed seeds) and reduces every scenario to a
  digest. Its header documents the families and the digest fields.
- `test/golden/<family>.json` hold the digests (`roster`, `bonds`, `fields`, `matches`, `standins`, `diy`).
- `test/golden.test.js` recomputes them and compares. On a mismatch it prints the scenario, the field and old → new.

本分支的 0.1.4 基线保留模式名单只过滤干员池、不限制盟约激活的策略，以及单人 ×1、多人随存活人数缩放的 Boss 血量。
相对上游 v0.1.4，7 个 roster、20 个 Boss/隐秘核心 fields、10 个 matches 场景的记录因此变化，bonds 不变。
合并时在独立临时副本中仅还原这些本分支规则后，全部 133 个场景与上游基线一致；当前文件记录本分支规则下的结果。

2026-10-07 合并 v0.2.0 (`1303321`) 时，在独立副本仅还原 Boss 配置、盟约激活和相关 AI 策略，全部 283 个上游场景一致。
本分支基线相对该标签变化 7 个 roster、3 个 matches 和 2 个 standins；bonds、fields、diy 不变。
变化保留模式名单只限制干员池的策略，并修正该策略暴露的泡泡与“余音”互相反伤递归；受击脉冲标记为反伤，直接攻击脉冲保持原行为。
“碎铳之簧”的无来源反伤补齐 sourceless 标记；两处均有 `test/sim/feedback5-counters-any-damage.test.js` 回归用例，更新后全部场景无模拟错误。

2026-10-07 修复 #282：联防保留本回合地形和设备，逃脱模板只提供漏怪重入批次与路线。更新前完整比对确认只有 7 个 matches 改变：
`coop2-NORMAL-3`、`coop2-HARD-4`、`coop3-ABYSS-5`、`coop4-FUNNY-6`、`coop4-ABYSS-7`、`coop2-NORMAL-8-serverrun`、`coop2-NORMAL-14-standins`。
差异来自联防中保留围栏、箱子和平台后敌人的路径、伤害与漏怪变化，继而影响生命值及后续回合；其余 276 场景不变。
仅更新上述 7 个基线。回归覆盖一人/两人联防、援助者独立拆箱、所有当前地图路径可达性以及客户端/服务器模拟一致性。

## The corpus

2026-10-11 按用户要求，干员特质赠送装备改为不占用/不受共享库存限制，固定、随机、复制及休整期赠送统一生效。
完整 287 场景更新前比对，仅 `coop4-FUNNY-6` 变化：从第 11 回合起阵容摘要改变，
后续装备选择、盟约/层数和 RNG 因赠送不再占库存而变化；仍第 14 回合胜利，最终团队 LP 126 不变，
虚拟时长 128,500 → 127,000 ms，shop RNG 811 → 851。只更新这一个 matches 基线；
其他 286 场景未变，无场景删除。赠送与购买合成仅保留真实库存贡献，有独立库存、合成及持久化回归。

2026-10-11 合并 v0.2.4（`bc50cac0`）：完整 287 场景通过。相对本分支合并前，仅原有 18 个 matches
及 `diy-135`、`diy-136` 变化，新增 `coop2-NORMAL-1-coverage-standins` 和
`coop2-NORMAL-5-coverage-diy`；roster、bonds、fields、standins 记录不变。
matches 的变化来自共享干员/装备库存、库存过滤及拟态物质规则影响阵容和随机抽取，
两个 DIY 场景来自克莱门莎 S2 溅射与飞行目标触发修正（上游 §29.12）。没有移除原场景。

在独立副本中，只还原本分支 Boss 配置/人数倍率、模式盟约激活及相关 AI 规则、两处既有反伤差异，
全部 287 场景与目标标签一致。主合并副本未临时覆盖这些规则。
本分支相对该标签仍有 8 个 roster、3 个 matches、2 个 standins 不同；
这些模式盟约/AI 差异已经在独立副本验证，bonds、fields、diy 与标签一致。

2026-10-07 合并 v0.2.1（`c2a2ef7`）：在独立副本只还原本分支 Boss 配置、盟约激活及相关 AI 策略，并还原“余音”反伤防递归与“碎铳之簧”无来源反伤修复后，完整 283 场景与标签一致。当前工作树没有临时还原这些规则。

相对本次上游基线，仅更新 7 个 roster（`roster-005`、`roster-011`、`roster-017`、`roster-023`、`roster-029`、`roster-041`、`roster-047`）、3 个 matches（`solo-FUNNY-1`、`solo-FUNNY-2`、`coop4-FUNNY-6`）和 1 个 fields（`hidden-boss_10-solo`）。前两族差异来自模式名单不限制盟约激活及 AI 策略；fields 差异已在独立副本验证来自保留的“余音”反伤修复。bonds、diy 及本分支已有的 standins 基线不变；standins 相对上游仍保留此前 2 个规则差异场景。满潜能、敌人缩放、突袭和联防的新上游结果均保留。

| family | what runs |
|---|---|
| `roster` | 49 battles: every visible chess record (normal and elite) with every selectable skill and module (DESIGN §16), 12 operators per battle on a real stage (all 11 in turn) against the round's real wave three times over, every non-leader enemy kind of `data/enemies.json` as extra spawns (half of them bounties), placeable summons on the board, every equipment item, band, battle-side 机变 card and stage map card in turn, bonds from the board |
| `bonds` | 46 battles: every bond at its activation threshold (1 layer) and at its top tier (999 layers) |
| `fields` | 22 battles: every Final Assault / Hidden Core leader on a pair and a solo template (shared pool, 200 s cap) and the 联防 field with 1 and 2 helpers on the round's stage, both halves (carried HP / SP, a knocked-out operator, two leakers' enemies) |
| `matches` | Full matches in virtual time: bot-only solo and co-op, server-run combat, boosted Hidden Core runs, partially owned human rosters and a human with no NORMAL operators (AI 托管, offline; `standIns` records the fielded stand-ins per round), and human 自选 picks with 调度中心 level 5 from the first prep (`diy` records shop draws and deployed pieces). `matchScenarios()` lists every configuration. |
| `standins` | 10 battles: every NORMAL chess record (normal and elite, 110) fielded as its 补位 stand-in (`standIn: true`: the stand-in's body, backup skill / module and kit — all 17 stand-ins, every skill a chess names for them), 12 per battle by strength band, laid out by the stand-in's position on a real stage, against the round's real wave three times over plus 8 ground enemy kinds (melee stand-ins always meet an enemy), an item each, bonds from the board |
| `diy` | battles of 自选 pieces (a DIY slot with its `diy` pick, `shared/diy.js`): every owned 6★ with an operator kit (`kits/index.js OPERATOR_KITS`) in each form of tiers 5 and 6 (normal; elite with no module and with each module) under each skill, then every prototype pick with a kit at its locked selection, normal and elite, 12 per battle against the round's real wave; a new operator kit adds its scenarios (the battle count grows with the kits) |

Battles go through the production BattleSpec path (`server/sim/spec.js`, as browsers and the server's headless fields
run them); matches construct `Match` directly with a `VirtualScheduler`. Every option is explicit, so a change to a
test-harness default never moves a digest.

What a digest ignores on purpose (it does not affect gameplay): object key order, engine unit ids (snapshot ids are
renumbered by first appearance, units are named by board uid or def id), board piece uids, the order of client events
within a tick (they are counted, not hashed) and wall-clock time. Damage / healing sums are rounded to integers and HP
to 2 decimals.

`npm test` runs the fast subset: the scenarios marked `"fast": true` in the golden files, selected by `isFast` in
`tools/golden.mjs`. `GOLDEN_FULL=1` checks everything. Use the listing commands below to inspect the current corpus
and fast subset.

## Workflow

```sh
node tools/golden.mjs --list                     # list the current corpus without running it
node tools/golden.mjs --fast --list              # list only the fast subset
GOLDEN_FULL=1 node --test test/golden.test.js   # the whole corpus (≈ 20 s with 4 worker threads)
node --test test/golden.test.js                 # the fast subset
npm run golden                                  # the same comparison from the tool (all families, a short report)
npm run golden:update                           # recompute and rewrite test/golden/*.json
node tools/golden.mjs --twice                   # determinism: the corpus twice in one process, the second pass reversed
```

- **A refactor commit must never change these files.** Run `GOLDEN_FULL=1 node --test test/golden.test.js` before
  committing it. If a digest moves, the refactor changed behaviour: find out why (the first differing value of `snaps`
  says when two runs parted, in 10-game-second steps) instead of updating the files.
- **An intended gameplay change** (a fix, new content, a data rebuild): run `npm run golden:update` and commit the
  changed files together with the change, saying in the commit message which scenarios moved and why. Until the
  official versions' M1 started, `test/versions-default-guard.test.js` (G1) also pinned the sha256 of these files and
  of the default `data/*.json` as the M0 merge check (DESIGN §35.22.2); M1 deleted it (§35.23), so these files and
  `test/golden.test.js` are the only pin again.
- **Reviewing the diff:** every scenario is a block of its own and every unit / enemy / round is one line, so a diff
  shows which scenarios moved and which values changed. A change confined to the scenarios that contain the touched
  operator, enemy or rule is expected; a change everywhere (every `rngDraws`, every `snaps`) means something global
  moved — the RNG draw order, the tick order, a shared rule.
- **Adding to the corpus** (a new family, more scenarios, a new digest field) changes the files by design: do it in a
  commit of its own, never together with a refactor.
- A new engine hook, event or chess record does not change the digests of the existing scenarios by itself — the
  hook list is frozen in the tool and the corpus is regenerated only on `golden:update` — but new data records do join
  the corpus there (the roster family enumerates `data/chess.json`).

After the measured shared-stock update (DESIGN §29.8), the original stand-in / DIY seeds remain as outcome regressions even when they field no such operator. Companion seeds `coop2-NORMAL-1-coverage-standins` and `coop2-NORMAL-5-coverage-diy` exercise those full paths; the corpus now contains 287 scenarios.

## 2026-10-12 merge of v0.2.5

Target tag: `cf7a9400270d5aa79b2e601e405dab782e25f120`; no commits after the tag.
The title-footer repository link is excluded, without removing server-about links.
Branch gift provenance, bond activation/AI policy, Boss settings, reflection fixes and backend ownership remain.
The user subsequently included the upstream board/scene WebP conversion; it does not affect simulation digests.

An independent copy reversed only these documented gameplay differences (including stock-backed console merges),
retained the merged Worker/scheduling implementation and used the tag's unchanged golden harness and data.
All 287 scenarios matched the tag (49 roster, 46 bonds, 22 fields, 20 matches, 10 standins, 140 diy).
No branch rules were temporarily overwritten in the working tree. Only after that check were the branch digests regenerated.

Changes relative to the previous branch HEAD:

| family | changed scenarios | reason |
|---|---|---|
| roster (23) | `roster-004`, `roster-005`, `roster-007`, `roster-009`, `roster-011`, `roster-012`, `roster-013`, `roster-017`, `roster-019`, `roster-023`, `roster-024`, `roster-026`, `roster-028`, `roster-032`, `roster-033`, `roster-034`, `roster-036`, `roster-038`, `roster-039`, `roster-040`, `roster-043`, `roster-046`, `roster-047` | 0.2.5 funnels, Rockrock locks, Vulpis first hit, targeting and damage-proc fixes interact with existing branch bond rules |
| bonds (12) | `bond-deputShip-low`, `bond-emptyShip-low`, `bond-kjeragShip-high`, `bond-maniShip-low`, `bond-maniShip-high`, `bond-miraShip-low`, `bond-sargonShip-high`, `bond-soloShip-low`, `bond-victoriaShip-low`, `bond-victoriaShip-high`, `bond-visiShip-low`, `bond-yanShip-low` | 0.2.5 damage-time procs, skill follow-ups, carried HP and target eligibility |
| fields (8) | `boss-boss_2-pair`, `boss-boss_3-pair`, `boss-boss_5-pair`, `boss-boss_5-solo`, `boss-boss_7-pair`, `hidden-boss_8-pair`, `hidden-boss_9-pair`, `hidden-boss_9-solo` | 0.2.5 damage-time procs, targeting/funnel fixes and exact carry-state ratios |
| matches (18) | `solo-FUNNY-1`, `solo-FUNNY-2`, `solo-NORMAL-1`, `solo-NORMAL-2`, `solo-HARD-1`, `solo-ABYSS-1`, `coop2-NORMAL-3`, `coop2-HARD-4`, `coop3-ABYSS-5`, `coop4-FUNNY-6`, `coop4-ABYSS-7`, `coop2-NORMAL-8-serverrun`, `solo-HARD-9-boosted`, `coop2-ABYSS-10-boosted`, `coop2-NORMAL-14-standins`, `coop2-NORMAL-70-diy`, `coop2-NORMAL-1-coverage-standins`, `coop2-NORMAL-5-coverage-diy` | random boss pairing, displayed operator overdraw, Touch retention, DIY promotion offers, measured subsets and AI cooperation; branch gifts/bonds remain |
| standins (3) | `standin-04`, `standin-06`, `standin-07` | 0.2.5 damage-proc, attack-target and hit-tile changes |
| diy (2) | `diy-098`, `diy-099` | Goldenglow in both forms: the 0.2.5 funnel own-hit and redeployment multiplier changes |

The scenario set is unchanged. Relative to the tag, the preserved branch differences are:

- roster: `roster-005`, `roster-011`, `roster-017`, `roster-023`, `roster-029`, `roster-035`, `roster-041`, `roster-047`.
- bonds: identical.
- fields: identical.
- matches: `solo-FUNNY-1`, `solo-FUNNY-2`, `coop4-FUNNY-6`.
- standins: `standin-03`, `standin-09`.
- diy: identical.

The 8 roster / 3 matches / 2 standins differences have the same scenario identities as the v0.2.4 branch comparison;
bonds, fields and diy match v0.2.5. The independent rule-reversal comparison validates their attribution, not browser/Docker deployment.
Built-vs-Node checks now additionally cover both Rockrock/Kjera/Vulpis forms, comparing results, final snapshots and events.
The original stand-in / DIY seeds remain as outcome regressions even when they field no such operator. The
`coop2-NORMAL-1-unowned-roster` scenario supplies no owned NORMAL operators, so stand-in coverage does not depend on
the bot choosing one of a small set of missing operators. `coop2-NORMAL-5-coverage-diy` covers the DIY path.

## 2026-10-16 merge of v0.3.0

Target tag: `c24e17eec3af1e6dedfa9935a6d15245cf2f4586`; previous branch HEAD: `dbc1ddb5`.
Both the merged branch and the tag now have 288 scenarios (49 roster, 46 bonds, 22 fields, 21 matches,
10 standins, 140 diy). The tag includes `coop2-NORMAL-1-unowned-roster`; it was also already present on this branch.
No new scenarios are added merely to make the comparison pass.

The independent `.cache/merge030/upstream-rules` copy reverses only documented branch gameplay differences:
Boss HP scaling, mode bond activation and AI policy, equipment gift / console provenance, and retained reflection
fixes. It retains the merged Worker / scheduling implementation and uses the tag's unchanged harness and corpus.
After correcting the independent harness integration, all 288 scenarios match the tag (`upstream-matches3.log`).
The branch's complete golden comparison also matches its checked-in baselines (`golden-final.log`).

Changes relative to the previous branch HEAD, reviewed by scenario id:

| family | changed scenarios | reason |
|---|---|---|
| roster (49/49) | `roster-001` through `roster-049` | upstream combat timing, hit / collision, targeting, kit and event changes across the full operator mix |
| bonds (45/46) | every bond scenario except `bond-yanShip-high` | upstream combat / proc changes exercised at bond thresholds; all results match the tag |
| fields (22/22) | all `boss-*`, `hidden-*`, `unite-1`, `unite-2` | upstream combat, enemy and leader changes; all results match the tag |
| matches (21/21) | every match scenario in `matches.json` | upstream economy / inventory, AI rehearsal, shop and combat changes, retaining branch-specific rules |
| standins (10/10) | `standin-01` through `standin-10` | upstream combat and kit changes across both forms and their stand-ins |
| diy (136/140) | every DIY scenario except `diy-010`, `diy-012`, `diy-093`, `diy-134` | upstream combat and selected kit / module changes; all results match the tag |

Broad movement is not treated as refactor noise or approved solely by regenerating baselines: the independent
rule-reversal check above is the evidence separating upstream changes from preserved branch differences.
Relative to the tag, the remaining branch differences are exactly:

- roster: `roster-005`, `roster-011`, `roster-017`, `roster-023`, `roster-029`, `roster-035`, `roster-041`, `roster-047`.
- matches: `solo-FUNNY-1`, `solo-FUNNY-2`, `coop4-FUNNY-6`.
- standins: `standin-03`, `standin-09`.
- bonds, fields and diy: identical.

These 8 / 3 / 2 scenario identities are unchanged from the preceding branch-to-tag comparison. This evidence
does not validate browser rendering, Docker deployment, or cross-version recovery of live matches.

Historical versions (0.3.2 M2): pass `--version <official-id>` to use the snapshot in an isolated process/worker.
The six corpora live under `<versionSlug>/`; root JSON files remain the default. Generate a historical corpus with
`node tools/golden.mjs --version act1autochess --update --twice`; the second pass reverses scenario order.
`test/versions-golden.test.js` checks corpus identity, engine errors and representative worker execution.

## 2026-11-05 主线 v0.3.3 对齐

本分支继续保留模式不完整盟约仅过滤干员池、仍可激活盟约，以及特质赠送装备不占库存、Boss 按存活人数缩放的已记录规则。合入主线新玩法、AI 与隐秘核心重新配对后，重新核对 7 个 FUNNY roster、2 个 FUNNY stand-in 和 4 场完整对局的摘要；这些场景与主线基准存在上述明确规则差异，且引擎、调度、模拟和分发错误均为零。其余家族与场景保留合入后的基准，并通过比较验证。不能将本分支摘要作为主线原版规则的摘要。

## 2026-11-16：三期 PR 批次，基线等待恢复验证

本服吸纳 #953、#954、#955、#956、#962、#965 的玩法修复。用户此前暂停完整模拟／golden 的决定仍有效，因此没有执行重算，也没有复制各 PR 独立分支的 golden JSON：炎、乐部和乌萨斯会共同影响同一场景，直接拼接独立期望不成立。现存 JSON 仍是本轮前的基线，不代表它与新玩法一致；恢复后须按本服完整组合重新比较，再审查／更新。妮芙与银灰的组合影响也需要复核。

以下只是逐文件对比上游 PR 各自旧／新 golden 得到的影响清单，不是本服已经运行的结果：

- #953：bonds = bond-yanShip-high；matches = coop2-NORMAL-3, coop2-NORMAL-70-diy, coop4-FUNNY-6。
- #955：fields = boss-boss_17-pair, boss-boss_17-solo；roster = roster-011。
- #956：bonds = bond-lethaniaShip-high；matches = coop2-NORMAL-3, coop2-NORMAL-5-coverage-diy, coop2-NORMAL-8-serverrun, coop3-ABYSS-5。
- #962：bonds = bond-miraShip-high, bond-preciShip-low, bond-ursusShip-high, bond-ursusShip-low；fields = boss-boss_13-pair, boss-boss_2-pair, hidden-boss_15-pair；matches = coop2-NORMAL-14-standins, coop4-ABYSS-7；roster = roster-012, roster-036。

本轮完成的定向检查及证据见 [集成记录](../../docs/MERGE_DEV_2026-11-15.md#2026-11-16开放-pr-筛选与集成)。

## Regulation noStack layers (2026-11-26)

Based on dev `3f75ad535` (whose full Node 22 golden CI passed). The correction applies to the regulation
family: noStack bonds receive no permanent or temporary layers, do not absorb highest-layer grants or affect
helper layer ranking, and bot acquisition estimates use the same eligible targets. Covenant keeps hidden
counts and its existing Yu exception.

Every moved match was rerun on untouched dev `3f75ad535`; the original stored digest was reproduced in all ten cases.

All 256 regulation scenarios were computed: 246 unchanged and the following 10 matches updated. The roster,
bonds, fields and DIY sections remain unchanged; stand-ins change only in `coop2-NORMAL-1-unowned-roster` (see the table). Engine/scheduler errors are zero.

| Match (`act3autochess-v3_1/matches.json`) | Changed digest sections | Cause |
| --- | --- | --- |
| `coop2-NORMAL-3` | end, rng, rounds, players | NoStack exclusion changes highest-layer targets, acquisition estimates and downstream bot/play outcomes. |
| `coop2-HARD-4` | rounds, players | Removal of noStack balances from prep/player records. |
| `coop3-ABYSS-5` | end, rng, rounds, players | NoStack exclusion changes highest-layer targets, acquisition estimates and downstream bot/play outcomes. |
| `coop4-FUNNY-6` | rounds, players | Removal of noStack balances from prep/player records. |
| `coop4-ABYSS-7` | rounds, players | Removal of noStack balances from prep/player records. |
| `coop2-NORMAL-8-serverrun` | players | Removal of noStack balances from prep/player records. |
| `coop2-ABYSS-10-boosted` | end, rng, rounds, players | NoStack exclusion changes highest-layer targets, acquisition estimates and downstream bot/play outcomes. |
| `coop2-NORMAL-1-coverage-standins` | rng, rounds, players | NoStack exclusion changes highest-layer targets, acquisition estimates and downstream bot/play outcomes. |
| `coop2-NORMAL-5-coverage-diy` | rounds, players | Removal of noStack balances from prep/player records. |
| `coop2-NORMAL-1-unowned-roster` | end, rng, rounds, players, standIns | NoStack exclusion changes highest-layer targets, acquisition estimates and downstream bot/play outcomes. |

The full default covenant corpus (`act2autochess`, 291 scenarios) also matches unchanged. Actual-data
regressions for all four covenant versions retain prep gains, permanent/temporary battle gains, settlement,
pending views, helper totals and bot acquisition estimates.
