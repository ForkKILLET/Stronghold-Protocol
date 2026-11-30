# Boss 休整期炮座点按回归

用例 `the Boss preparation cannon opens its card outside the deployment board`，收录于 `test/ui/device-tip.e2e.test.js`。两轮在相同的 Chrome 和 MAP10 夹具执行。

- 主线 `3af8a386d`。1 项失败，点击后等待 `.dpanel--device` 超时（5000 ms）。
- 修复 `63dac73e8`。1 项通过，详情显示「盐坨子炮」，页面及 HTTP 错误为零。
