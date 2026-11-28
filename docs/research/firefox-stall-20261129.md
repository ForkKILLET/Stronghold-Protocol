# Firefox 数秒停顿调查（2026-11-29）

当前设备的 Firefox 160.0.1／Linux Wayland 中，已定位并停用造成持续后台循环的
Allow CORS: Access-Control-Allow-Origin 0.2.3 扩展。停用后主进程负载明显下降，
采集继续运行，前台游戏的长期体验继续观察。

## 停顿现场

对齐同一页的帧时间、各进程自身的时间原点、原生调用栈和输入事件：

| 北京时间 | 前台连续帧间隔 | 父进程主线程 CPU 时间 | 游戏页主线程 CPU 时间 |
|---|---:|---:|---:|
| 01:20:31.245–01:20:33.755 | 2,510 ms | 886 ms | 206 ms |
| 01:22:03.708–01:22:08.100 | 4,392 ms | 1,428 ms | 61 ms |

后一段父进程 439 个采样中，429 个经过 `IncrementalFinalizeRunnable::ReleaseNow`，
416 个经过 `StructuredCloneBlob::Release`，384 个停在释放内存时的 `memset`。
游戏页 434 个采样经过 `PollWrapper`，输入事件延迟约 3.7 秒。
前一段父进程同样主要在释放结构化克隆缓冲区；游戏页主要在等待。

覆盖后一段停顿的扩展 `storage.onChanged` 调用持续约 4.5 秒。
周围约 8.7 秒内，该扩展各有约 700 次存储事件、会话读取、规则查询和标签页查询。
主进程同时发生大量缺页，内存清理的 CPU 时间小于整段墙钟时间；不能把 4.4 秒
全部称作执行游戏 JS 或单次 GC 的耗时。

## 扩展中的循环

只读提取当前安装的签名 XPI，确认以下调用链：

1. `lib/chrome.js` 的 `app.on.storage` 监听全部存储变更，刷新缓存后调用 `core.update.addon`。
2. `lib/common.js` 对没有 `tabs` 键的变更重建规则。
3. 重建中的 `core.register.netrequest.global` 总是设置 `app.netrequest.rules.scope = "session"`。
4. `lib/netrequest.js` 的 setter 总是向本地存储写入 `rulescope`，即使值已经是 `session`。
5. 新的存储事件重新进入步骤 1。

[Mozilla 的 API 说明](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/onChanged)
明确指出 Firefox 可能在数据没有变化时触发此事件。该扩展的规则重建不依赖自身 ON 状态，
所以仅将其工具栏开关设为 OFF 仍可进入循环。

隔离执行原扩展相关脚本，以同值写入仍发事件的 API 夹具验证：原代码达到安全上限的
100 次事件／101 次写入；将 setter 改为只在值改变时写入，事件与写入均归零，
初始化仍各执行一次规则及标签页查询。这是扩展修复方向的验证，安装的 XPI 保持原样。

## 处理与对照

01:34:47 使用 Firefox AddonManager 单独停用该扩展，回读确认
`isActive=false`、`userDisabled=true`、`pendingOperations=0`。
配置与安装包保留，可在 `about:addons` 中重新启用；重新启用原版本会恢复其原始代码。

游戏页当时持续在后台，采样器和 profiler 配置保持相同。排除 profile 导出、停用瞬间，
分别取约 54 秒的进程 CPU 计数窗口：

| 指标 | 停用前 | 停用后 |
|---|---:|---:|
| 主进程 CPU，100% 为一个逻辑核心 | 90.6% | 9.0% |
| 主进程常驻内存，窗口末尾采样 | 5.35 GiB | 0.90 GiB |
| 窗口内主进程 major faults | 104 | 22 |

停用前另一段 19.23 秒的 profile 有 11,989 次该扩展存储事件；
停用后的纯净 57.18 秒窗口为零，且没有超过 100 ms 的扩展事件。
这支持该循环是本次数秒停顿的主要来源。后台对照不能代替前台长局验证，
后续继续以真实使用时的连续前台帧间隔与输入延迟确认。

采集恢复后，用户在前台进入新局，约 60 秒的选策略／休整期采样未再出现超过一秒的
连续前台帧间隔，保留事件中的最大间隔为 283 ms。完整战斗与长局仍继续采集。

## 采集边界与本地收据

profile 导出本身会暂停数秒，导出起止时间必须排除。较早一次停顿与本机离线解析重叠，
也已排除。当前两段现场均发生在对应捕获开始前；没有将后台／窗口遮挡的帧间隔计作
连续前台证据。重启前的 Wayland VSync 间隔异常单独保留，不据此认定所有历史停顿同因。

收据位于 `.state/firefox-analysis-20261129`：两段 summary／symbolized、扩展源码提取、
有上限的循环复现、停用前后 profile 与 CPU 窗口、扩展状态回读及恢复说明。
原始 profile 仅保存在本机。分析和隔离复现按 `check:local --small` 串行执行，零 OOM。
01:37:32 清理采集进程的临时控制桥时，inspector 上下文拒绝动态 import，
导致采集进程异常退出；服务在 01:37:40 自动重连原游戏页。日志保留，该约 8 秒间隔排除。
Firefox／页面未重启，临时控制桥与调试端口随旧采集进程退出释放，持续采集已恢复。
