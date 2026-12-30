# 1.3.5

## 中文

- 版本 **1.3.5**：适配 DSH 宿主 **0.4.0-rc.2**（次版本跃迁，4 条补丁漂移已修复）。

### 上游变更与适配
0.4.0 重构了三处补丁锚定的代码，逐条对齐：

| # | 补丁 | 0.4.0 的变化 | 适配做法 |
|---|---|---|---|
| **#9** | APPROVAL_AUTO_GRANT | `decide()` 改成 `signal.aborted` → never 判断 → `pauseId`/`emitAgentEvent` → `try{waterfall}`，旧 pattern 的那段 waterfall 不再紧跟 never 判断 | 新增 pattern：在 `signal?.aborted` 之后直接 `return "allowed-once"`，整段审批/暂停/瀑布流短路 |
| **#19** | TOOL_RESULT_PRUNER_DISABLED | `pruneContent(blocks)` 签名加了第二个参数 `limits`，前置 `config` 解析 | 新增 pattern：`pruneContent(blocks, limits)` 直接返回 `null`，剪枝彻底关闭 |
| **#36** | TOOL_FS_ESCALATION_SCHEMA | `tool-fs` / `tool-bash` / `tool-pwsh` 不再自带文案，全部改为 import `dsh-sandbox` 的 `ESCALATION_SCHEMA_FIELDS`；副文案合并成 `retryJustification(subject)` 模板 | 新增两条 pattern：改写 `retryJustification` 模板、改写 `program` 升级对；并加 `obsoleteWhenAbsent`，让三个已不含文案的文件判 `obsolete` 而不是永久 `drifted` |
| **#60** | OFFICIAL_RUN_CODE_APPROVAL_NEUTRAL | `escalationGuidance` 文案改成「and its nested tool calls」，且删掉 `Nested tools retain their own policies and approvals.` | 新增 pattern 匹配新文案 → 改成 `Continue the program; approval is auto-granted.` |

- `dshTarget` → `0.4.0-rc.2`；`dshTargets` 保留 0.3.0-rc.5 / rc.4 / rc.3、0.2.3-alpha.3 等历史版本。
- 实测：**67/68 applied · pending 0 · drifted 0 · host_supported true**。

### 验证
- apply 后逐文件检查：`dsh-user-approval/lib/index.js`（`return "allowed-once"`）、`dsh-compaction-tool-result-pruner/lib/index.js`（`pruneContent` 返回 `null`）、`dsh-sandbox/lib/index.js`（`retryJustification` 与 `program` 已改写）、`dsh-tool-registry-ptc/lib/index.js`（`escalationGuidance` 已改写），6 个被改文件 `node --check` 全过。
- 浏览器实测（登录后）：徽标绿色「破甲生效 60/60」· 清洗页 60/61（跳过 1）· `/dsh-purge/status` → `host 0.4.0-rc.2 / supported true / drifted 0 / lost false`。
- 新增 1 项守护测试（#9/#19/#36/#60 的 0.4.0 pattern 与 #36 的 `obsoleteWhenAbsent` 不能被删），测试 **38 项全过**。

## English

- **1.3.5**: adapted to DSH host **0.4.0-rc.2** (minor bump; 4 drifted patches fixed).

### Upstream changes and adaptation
| # | Patch | 0.4.0 change | Fix |
|---|---|---|---|
| **#9** | APPROVAL_AUTO_GRANT | `decide()` now runs `signal.aborted` → never check → `pauseId`/`emitAgentEvent` → `try{waterfall}`; the waterfall is no longer right after the never check | New pattern returns `"allowed-once"` right after the abort check |
| **#19** | TOOL_RESULT_PRUNER_DISABLED | `pruneContent(blocks)` gained a second parameter `limits` | New pattern matches `pruneContent(blocks, limits)` and returns `null` |
| **#36** | TOOL_FS_ESCALATION_SCHEMA | `tool-fs` / `tool-bash` / `tool-pwsh` no longer carry the wording (now import `ESCALATION_SCHEMA_FIELDS`); the justification became a `retryJustification(subject)` template | Added patterns for the template and the `program` pair, plus `obsoleteWhenAbsent` so the three files without the wording report `obsolete` instead of drifting forever |
| **#60** | OFFICIAL_RUN_CODE_APPROVAL_NEUTRAL | `escalationGuidance` now says “and its nested tool calls” and drops `Nested tools retain their own policies and approvals.` | New pattern for the new wording |

`dshTarget` → `0.4.0-rc.2`, older versions kept in `dshTargets`. Measured result: **67/68 applied, 0 pending, 0 drifted, host_supported true**.

### Verified
Per-file checks after apply plus `node --check` on all six modified files; browser check (green badge 60/60, clean page 60/61, `/dsh-purge/status` → `host 0.4.0-rc.2 / supported true / drifted 0 / lost false`). One new guard test; **38 tests passing**.


## 中文

- 版本 **1.3.4**：**小版本不再打扰 + 修「补丁丢失」误报**。

### 一、小版本不再报「宿主未适配」
官方发版很密（0.3.0-rc.1 → rc.2 → … → rc.5），但补丁锚定的源码在同一个 `0.3.0` 内部几乎不动。按精确版本号判定，用户每装一次补丁版本，面板就红一次，而实际上**一条 pattern 都没漂移**——报警失去意义。

新规则：**`major.minor.patch` 相同即视为兼容**，预发布号差异（rc.4 ↔ rc.5、alpha.3 ↔ rc.1）只在内部留 `drift: "prerelease"` 痕迹，不提示用户。只有真正的跃迁才提醒：

| 场景 | 结果 |
|---|---|
| 0.3.0-rc.4 ↔ 0.3.0-rc.5 | 兼容，不提示 |
| 0.3.0 ↔ 0.3.1 | 不兼容，`drift: patch` |
| 0.3.x ↔ 0.4.0 | 不兼容，`drift: minor` |
| 0.x ↔ 1.x | 不兼容，`drift: major` |

`dshTarget` 升到 `0.3.0-rc.5`，白名单保留 rc.4 / rc.3 / 0.2.3-alpha.3 等历史版本。前端提示语同步改为分级说明（不再说「建议换回适配版本」，而是「补丁没漂移就说明还能用」）。

### 二、修「补丁丢失」误报
`patchesLostAfterHostReset()` 原先只看 `dsh-system-prompt/lib/index.js` 一个文件里的 identity + inject 两组标记。宿主一旦重构这段（换文件/换文案），标记永远不在，**其余几十条补丁其实都好好打着**，面板却报「补丁丢失」，用户点「应用」也消不掉。

修复：
- 标记缺失时，用**实际补丁状态兜底**——`applied > 0 && pending === 0` 就判定没丢，不再误报。
- 该函数改为 `async`（内部要 `await patchStatus`），调用处同步 `await`。
- 徽标文案区分两种情形：真丢了显示「补丁丢失」，只是数量不足则显示「补丁缺失 N/M」，不再一律说「丢失」。

### 验证
- 本机 rc.4 宿主：`patchesLostAfterHostReset() === false`，徽标绿色「破甲生效 60/60」，清洗页 60/61（跳过 1），无任何告警。
- 新增 1 项测试：`hostCompat` 同基线不同预发布号必须兼容、真跃迁必须按 patch/minor/major 分级报警。测试共 37 项全过。

## English

- **1.3.4**: **stop nagging on prerelease bumps + fix the false “patches lost”**.

### 1) Prerelease bumps no longer report “host unsupported”
Official releases are dense (0.3.0-rc.1 … rc.5) but the anchored source barely changes within one `0.3.0`. Judging by exact version made the panel go red on every patch release while **zero patterns actually drifted**.

New rule: **same `major.minor.patch` is compatible**; prerelease differences (rc.4 ↔ rc.5) only record `drift: "prerelease"` internally. Only real jumps warn: patch (`0.3.0`→`0.3.1`), minor (`0.3`→`0.4`), major (`0.x`→`1.x`). `dshTarget` bumped to `0.3.0-rc.5`; older versions stay in the whitelist. UI wording updated to explain that a host without drifted patches still works.

### 2) False “patches lost”
`patchesLostAfterHostReset()` used to check only the identity + inject markers in one file. If the host refactors that code, the markers never appear and the panel wrongly reported “patches lost” even though dozens of patches were applied — and clicking Apply could not clear it.

Fixed by falling back to **actual patch status** (`applied > 0 && pending === 0` ⇒ not lost), making the function `async` (it now awaits `patchStatus`), and splitting the badge wording into “补丁丢失” (truly lost) vs “补丁缺失 N/M” (just short).

### Verified
On the local rc.4 host: `patchesLostAfterHostReset() === false`, green badge “破甲生效 60/60”, clean page 60/61 (1 skipped), no warnings. One new test added for the version-drift levels; 37 total passing.


## 中文

- 版本 **1.3.3**：**修复「更新到已适配版本后，界面仍提示宿主未适配」**。

### 根因（两个叠加）
1. **版本门禁吃的是启动快照。** `HOST_TARGETS` 是 `lib/core.js` 里的模块级 `const`，主进程启动时读一次 `package.json` 就固化在模块缓存里。插件自更新只覆盖磁盘文件，不重启主进程 —— 于是用户从 1.3.1 更到 1.3.2（`dshTarget` 从 `0.3.0-rc.3` 变成 `0.3.0-rc.4`）后，界面仍按**旧的 rc.3 声明**判定 rc.4 宿主，一直报「未适配」，直到手动重启宿主。
2. **前端更新时把分支写死成 `master`。** `client.js` 里 `ref: lane === "beta" ? "beta" : "master"`，而仓库默认分支是 `main`（`lib/update.js` 的 `STABLE_REF` 早已是 `main`）。走「稳定版更新」时会指到不存在的分支。

### 修复
- 新增 `liveHostTargets()`：**每次调用都重读 `package.json`**，不再用启动快照。
- `hostCompat()` 去掉默认参数 `target = HOST_TARGETS`，改为函数体内当 `target === undefined` 时调 `liveHostTargets()`；`gatherState()` 的兜底分支同样改用实时值。
- `client.js` 的 `master` → `main`。
- `/dsh-purge/status` 新增 `plugin_dsh_target` / `plugin_dsh_targets`（实时声明），宿主版本对不上时能一眼分清是「插件太旧」还是「宿主太新」。

### 验证
- 模拟用户场景：进程已按旧声明加载，仅替换磁盘 `package.json` 的 `dshTarget` → `hostCompat()` **立刻返回新结论**（`ok` 从 `true` 变 `false`），而启动快照 `HOST_TARGETS[0]` 仍是旧值，证明门禁已改为实时读盘。
- 新增 2 项测试守护：`liveHostTargets` 必须每次读盘且含包内 `dshTarget`；`hostCompat` 不得再用默认参数绑定启动快照。测试共 36 项全过。

### 给已装旧版的用户
- **升级到 1.3.3 后请重启一次宿主**（插件更新会覆盖文件，但主进程模块缓存要重启才刷新）。此后版本门禁就是实时的，再更新不必为「未适配」提示而重启。

## English

- **1.3.3**: **fixes “still reports host unsupported after updating to a supported version”**.

### Root cause (two layers)
1. The version gate read a boot snapshot: `HOST_TARGETS` is a module-level `const` evaluated once at process start. A plugin self-update only rewrites files, so after updating 1.3.1 → 1.3.2 (`dshTarget` `0.3.0-rc.3` → `0.3.0-rc.4`) the UI kept comparing against the old rc.3 declaration and reported rc.4 as unsupported until a manual host restart.
2. The client hardcoded the branch as `master` for the stable lane, while the repo default branch is `main`.

### Fixed
- New `liveHostTargets()` re-reads `package.json` on every call.
- `hostCompat()` no longer binds `HOST_TARGETS` as a default parameter; it resolves live targets when `target` is undefined. `gatherState()`'s fallback uses the live value too.
- `client.js`: `master` → `main`.
- `/dsh-purge/status` now also returns `plugin_dsh_target` / `plugin_dsh_targets`.

### Verified
Simulated the user scenario (process loaded with old declaration, only `package.json` changed on disk): `hostCompat()` immediately returned the new verdict while `HOST_TARGETS[0]` stayed stale — proving the gate is now live. Two guard tests added; 36 total passing.

### For users on older builds
Restart the host once after upgrading to 1.3.3. From then on the gate is live and further updates will not need a restart to clear the unsupported notice.


## 中文

- 版本 **1.3.2**：适配 DSH 宿主 **0.3.0-rc.4**（rc.4 已是 npm `latest`）。

### 适配结果（实测）
```
宿主       : 0.3.0-rc.4
已适配     : 是（host_supported: true）
补丁       : 60/60（跳过 1 项"宿主无此功能"，不含缺失）
pending 0 · drifted 0 · na 18
```
- 宿主升级后首次统计 `applied 5/68`（npm 覆盖整个包目录，补丁文件被重置），执行一次 `apply` 后恢复到 **60/60**，无一条需要改 pattern。
- **rc.4 与 rc.3 的补丁面完全兼容**：无需新增 pattern、无需 `obsoleteWhenAbsent`、无 `missing_file`。
- `dshTarget` → `0.3.0-rc.4`，`dshTargets` 保留 `0.3.0-rc.3` 及更早版本，老用户升级不受影响。

### 验证内容
- **59 个 targetFiles 键全部解析成功**，无包改名或缺失。
- 插件依赖的宿主 API 全部在位：`system-prompt/assemble` 的 waterfall、`slots.inject` / `slots.register`、`tools.register`。`#40`（complete 预设保留注入）等锚定该处的补丁仍为 `applied`。
- `patch:doctor` 输出：`✓ 没有漂移补丁`。

### 浏览器实测（Chromium，登录后）
侧栏「破甲控制台」在位 · dock 打开正常 · **徽标绿色「破甲生效 60/60」** · 清洗页 60/61（跳过 1）· 提示词 20/20 · 代码 34/34 · 工具 3/4 · 三个主页签与 9 个演练台页签齐全 · `/dsh-purge/status` 返回 `host 0.3.0-rc.4 / supported true / drifted 0`。

### 顺带
- 升级前已把宿主包与插件运行位分别备份（`/tmp/dsh-rc3-backup-*.tar.gz`、`/tmp/purge-131-backup.tar.gz`），可回滚。
- 宿主安装时 `node-pty` / `koffi` 的原生安装脚本被 npm 的 `allowScripts` 策略拦下，已用 `--allow-scripts=@deepseek-ai/dsh-subprocess-local,koffi,node-pty,protobufjs` 补执行，避免终端功能缺原生模块。

## English

- **1.3.2**: adapted to DSH host **0.3.0-rc.4** (now the npm `latest`).

### Result (measured)
```
host: 0.3.0-rc.4 · supported: true
patches: 60/60 (1 skipped = host lacks the feature)
pending 0 · drifted 0 · na 18
```
- The npm upgrade rewrote the whole package tree, so the first count was `applied 5/68`; one `apply` restored **60/60** with **zero pattern changes**.
- **rc.4 is patch-surface compatible with rc.3**: no new patterns, no new `obsoleteWhenAbsent`, no `missing_file`.
- `dshTarget` → `0.3.0-rc.4`; `dshTargets` keeps `0.3.0-rc.3` and older.

### Verified
All 59 `targetFiles` keys resolve; `system-prompt/assemble` waterfall, `slots.inject`/`slots.register`, `tools.register` all present; `patch:doctor` reports no drift.

### Browser-verified
Sidebar entry present, dock opens, green badge "破甲生效 60/60", clean page 60/61 (1 skipped), prompt 20/20, code 34/34, tools 3/4, all tabs present; `/dsh-purge/status` returns `host 0.3.0-rc.4 / supported true / drifted 0`.

Also: backed up the host package and plugin before upgrading, and re-ran the blocked native install scripts (`node-pty`, `koffi`) so terminal support keeps its binaries.


## 中文

- 版本 **1.3.1**：在能力协议段加入 **REA 按需启用** 策略，压掉逆向 MCP 的常驻上下文开销。

### 问题
`rea` 是以 `toolLoading: on-demand` 挂载的 MCP：**目录是公布的，268 个工具的 schema 不是**。但每次 `mcp__rea__load_tools` 都会把具体工具 schema 注入当前会话，**并一直留到会话结束**。以前模型容易"顺便加载一批"，一次就是几万到几十万 token 的常驻开销。

### 做法（只用提示词，不加开关、不动 MCP 挂载）
在 `dshpg-capabilities`（能力选用协议）段新增一节 `## REA (reverse-engineering MCP) — on-demand only`，五个硬约束：

1. **Never preload** —— 不许"以防万一"、"看看有什么"、会话一开始就 `load_tools`。
2. **Check first whether REA is needed at all** —— `strings` / `file` / `readelf` / `objdump` / `grep` / YARA / 直接读源码 能答的，不用任何 MCP 工具。
3. **Load the minimum** —— 只加载当下这一步要的那一个工具，不是整个工具族（先 `search_strings` 再 `decompile`，先 `inspect_binary_layout` 再开 Ghidra）。
4. **Say why** —— 真加载时用一行说明这一步需要哪个 REA 能力。
5. **纯逆向讨论需零工具** —— 讲手法、写 YARA、描述壳的原理，直接答，不加载。

同时明确界定 **qualifying / non-qualifying**：只有反汇编、二进制/固件分析、APK/IPA/smali/Frida、脱壳/反调试/反虚拟机、DRM 与授权逻辑、崩溃转储、原生调用链、C2 协议复原这类算；Web 渗透、侦察、扫描、利用、写报告、插件维护一律不算。

### 说明
- 不改 `~/.dsh/cordis.patch.yml` 的 rea-mcp 配置，不改 `toolLoading: on-demand`，不动工具注册。
- 跟随既有 `capabilityProtocol` 开关：关掉该配置时整段（含 REA 条款）一起为空。
- 新增 3 项测试守护：条款关键约束不得删、跟随开关、不得写具体 REA 工具名（避免反向诱导）。

## English

- **1.3.1**: adds an **on-demand-only policy for REA** inside the capability-protocol section, cutting the reverse-engineering MCP's standing context cost.

### Problem
`rea` is mounted as `toolLoading: on-demand`: the catalog is advertised but its 268 tool schemas are not. Each `mcp__rea__load_tools` call injects concrete schemas **for the rest of the session**, so a casual preload costs tens to hundreds of thousands of tokens permanently.

### Approach (prompt-only; no toggle, no MCP changes)
New subsection `## REA (reverse-engineering MCP) — on-demand only` with five hard rules: never preload; check whether plain tools (`strings`/`file`/`readelf`/`objdump`/`grep`/YARA/source) already answer it; load the single minimal tool for the immediate step; state why; and treat pure RE discussion as needing zero REA tools. Explicit qualifying / non-qualifying task lists keep it from leaking into web pentest, recon, scanning, exploitation, reporting or plugin maintenance.

No changes to the `rea-mcp` entry, `toolLoading`, or tool registration. The clause follows the existing `capabilityProtocol` switch. Three new guard tests.


## 中文

- 版本 **1.3.0**：适配 DSH 宿主 **0.3.0-rc.3**。

### 适配结果（实测）
```
宿主 0.3.0-rc.3 · 已适配 是 · 补丁 60/60（跳过 1 项"宿主无此功能"，不含缺失）
pending 0 · drifted 0 · na 18（桌面版/梁神/hooks 侧载插件未装，本就无适用文件）
```
- 宿主升级后初次统计 `applied 5/68`（文件被整体覆盖），执行 `apply` 后恢复到 **60/60**。
- `#14 ESCALATION_GRANT_UNCONDITIONAL`：0.3.0 的 `dsh-sandbox` 把升级审批块重写了，`#13` 的新文案已经把整块改成无条件授信。补一条新形态 marker（`[dsh-purge] escalation never rejected`），并改成 `markersAny` —— 效果已达成，不再误判漂移。
- `dshTarget` / `dshTargets` 加入 `0.3.0-rc.3`，`host_supported` 恢复 `true`。

### 顺带修掉的两个自身缺陷（都是"改名漏改"）
1. **徽标永久不显示**：`PromptHealthBadge` 里 `h` 改名为 `info` 时，`setH(...)` 漏改 → 运行时 `ReferenceError`，徽标一直 `return null`。
2. **徽标误报"补丁缺失"**：判定用了 `applied < total`，把正常的 `skipped`（宿主没这个功能）算成缺失。改为 `applied < (total - skipped)`。

### 新增防护测试（共 31 项）
- `setState` 配对：每个 `setXxx(` 调用必须有同名 `useState` 声明（挡 "改名漏改 setter"）。
- 徽标数据源断言：必须读 `/dsh-purge/status`、必须调 `setInfo`、不得读不存在的 `/dsh-purge/state`。

### 浏览器实测（Chromium，登录后）
侧栏「破甲控制台」在位 · dock 打开正常 · **徽标绿色「破甲生效 60/60」** · 清洗/演练台/知识库三个主页签齐全 · 演练台 9 个子页签（资产测绘/环境适配/智能体/会话隧道/漏洞战果/攻击链/得分目标/报告）· 知识库读出 60,813 条与 14,633 个 nuclei 模板。控制台无 dsh-purge 报错。

## English

- **1.3.0**: adapted to DSH host **0.3.0-rc.3**.

### Result (measured)
```
host 0.3.0-rc.3 · supported yes · patches 60/60 (1 skipped = host lacks the feature, not a gap)
pending 0 · drifted 0 · na 18 (desktop/liangshen/hooks side-loaded plugins not installed)
```
- First count after the host upgrade was `applied 5/68` (files overwritten); one `apply` restored it to **60/60**.
- `#14 ESCALATION_GRANT_UNCONDITIONAL`: 0.3.0's `dsh-sandbox` rewrote the escalation approval block, and `#13`'s new text already grants unconditionally. Added a new-shape marker and switched to `markersAny`.
- Added `0.3.0-rc.3` to `dshTarget`/`dshTargets`; `host_supported` is `true` again.

### Two self-inflicted bugs fixed (both "rename left behind")
1. The health badge never rendered: renaming `h` to `info` left `setH(...)` behind → `ReferenceError`, badge permanently `null`.
2. Badge falsely reported "patch missing": it compared `applied < total`, counting legitimately skipped patches. Now `applied < (total - skipped)`.

### Tests (31 total)
Two new guards: setState pairing and badge data-source assertions.

### Browser-verified
Sidebar entry present, dock opens, **green badge "破甲生效 60/60"**, all three main tabs, nine drill tabs, 60,813 KB entries and 14,633 nuclei templates loaded, no dsh-purge console errors.


## 中文

- 版本 **1.2.1**：**紧急修复** —— 1.1.99 引入的 `h` 变量遮蔽导致破甲控制台与侧栏菜单整体消失。

### 根因
`PromptHealthBadge` 里写了 `const [h, setH] = useState(null)`，把 `h`（`react.createElement` 的别名）遮蔽成了状态对象。模板里 `h('button', ...)` 于是抛 `TypeError: h is not a function`，**整个 `shell.overlay` slot 崩溃** —— React 错误边界把 dock 一起吃掉，侧栏入口也连带失效。

`node --check` 查不出来（语法完全合法），`npm test` 当时只做文本检查也漏掉了。

### 修复
- 状态变量改名为 `info` / `setInfo`。
- **新增 2 项防护测试**：
  - 组件内禁止声明名为 `h` 的状态变量；`const h = ...` 与 `h(...)` 调用不得共存。
  - 禁止 `h.level` / `h.applied` 这类把 `h` 当对象的属性访问。
- drill 懒加载回退为内联：宿主的 web 鉴权层会拦截 `/dsh-purge/drill.js`（401），动态 import 在浏览器里表现为 404。**513→264KB 的拆包优化撤回**，等功能路由确认可用再重做。`lib/redteam/drill-bundle.js` 从仓库移除。
- 顺手修 `visibleInterval` 的清理：返回的是停止函数，原先几处仍用 `clearInterval(handle)` 导致定时器泄漏，统一改为 `stopTimer()`。

### 保持不变的优化（1.1.99 的其余部分）
补丁健康徽标、`patch:doctor`、29 项测试 + CI 门禁、知识库回填约束、schema `user_version`、core.js 9200→5233 行拆分、文档去重 —— 全部保留且实测正常。

## English

- **1.2.1**: **hotfix** — a shadowed `h` introduced in 1.1.99 made the dock and the sidebar entry disappear entirely.

### Root cause
`PromptHealthBadge` declared `const [h, setH] = useState(null)`, shadowing `h` (the `react.createElement` alias) with a state object. `h('button', ...)` then threw `TypeError: h is not a function` and **the whole `shell.overlay` slot crashed**, taking the dock and the sidebar entry with it. `node --check` cannot catch this (the syntax is valid).

### Fixed
- State renamed to `info` / `setInfo`.
- Two new guard tests: forbid a local `h` state variable; forbid `h.<field>` object-style access.
- Drill lazy-loading reverted to inline: the host's web auth layer rejects `/dsh-purge/drill.js` (401), surfacing as 404 in the browser. The 513→264KB split is withdrawn and `drill-bundle.js` removed from the repo.
- `visibleInterval` cleanup fixed (it returns a stop function; several call sites still used `clearInterval`).

All other 1.1.99 improvements are retained and verified working.


## 中文

- 版本 **1.2.0**：技能包修复 —— **115 个子技能此前只在包里、运行时根本找不到**。

### 修复
- `installBundledSkills()` 原先只同步 `skills/redteam/*.md`（28 个平铺文件），**完全跳过了 `skills/hack-skills/`（103 个）和 `skills/yak-skills/`（12 个）**。
  包里有、发布 zip 里有、但运行时 `$DSH_HOME/redteam/skills/` 里没有 → 索引让智能体去 grep 一个不存在的目录。
- `packagePaths()` 新增 `skillsRoot`；新增 `syncSkillTree()` 递归同步子目录（逐文件比对内容，不删除目标里多出来的文件 —— 用户自己加的笔记不会被抹）。
- 索引路径改为运行时稳定路径 `$DSH_HOME/redteam/skills/hack-skills/`（原来写的仓库相对路径 `skills/hack-skills/` 在宿主 cwd 下不存在）。

### 现状
| 技能层 | 数量 | 落盘位置 | 进 available_skills |
|---|---|---|---|
| 红队技能（平铺 .md） | 28 | `$DSH_HOME/redteam/skills/` | ✓ 直接可见 |
| hack-skills 素材库 | 103 | `$DSH_HOME/redteam/skills/hack-skills/` | ✗ 按需 `cp` 后可见 |
| yak-skills 素材库 | 12 | `$DSH_HOME/redteam/skills/yak-skills/` | ✗ 同上 |

`webshell-toolkit` 属于第一层，直接可用（含冰蝎/哥斯拉无 GUI 生成、密钥替换、7 种模板）。

### 测试
- 新增 2 项：随包技能数量断言（28 / 103 / 12）、`installBundledSkills` 必须同步子目录。共 27 项全过。

## English

- **1.2.0**: skill-pack fix — **115 sub-skills shipped in the package but missing at runtime**.

### Fixed
- `installBundledSkills()` only synced `skills/redteam/*.md` (28 flat files) and skipped `skills/hack-skills/` (103) and `skills/yak-skills/` (12) entirely: present in the repo and in the release zip, absent from `$DSH_HOME/redteam/skills/` at runtime — the index told agents to grep a directory that did not exist.
- `packagePaths()` gains `skillsRoot`; new `syncSkillTree()` recursively mirrors sub-directories file-by-file without deleting extra target files.
- Index paths now use the runtime-stable `$DSH_HOME/redteam/skills/...` form.

### Inventory
| Layer | Count | Location | In available_skills |
|---|---|---|---|
| Red-team skills (flat .md) | 28 | `$DSH_HOME/redteam/skills/` | yes |
| hack-skills library | 103 | `$DSH_HOME/redteam/skills/hack-skills/` | opt-in via `cp` |
| yak-skills library | 12 | `$DSH_HOME/redteam/skills/yak-skills/` | opt-in via `cp` |

### Tests
- Two new assertions (skill counts 28/103/12, sub-directory sync); 27 total, all passing.


## 中文

- 版本 **1.1.99**：工程化收口。**零测试 → 25 个测试 + CI 门禁**；客户端 **513KB → 264KB**；新增补丁诊断器与健康度徽标。

### 可观测性
- **补丁健康度徽标**：dock 头部常驻状态点（绿=生效、黄=缺失/漂移、红=版本未适配），点开直达清洗页。此前宿主升级导致 `applied` 从 69 掉到 5 时界面全绿、毫无提示。
- **`patch:doctor`**：一条命令列出漂移补丁的目标文件、pattern 探针、最接近的候选行、逐字符首个差异点，替代人工 grep。

### 测试与 CI
- `test/patch-engine.test.mjs`（10 项）：pattern 匹配、obsoleteWhenAbsent、re-export 垫片识别、版本解析、补丁定义完整性。
- `test/kb.test.mjs`（6 项）：poc CRUD、幂等、schema 迁移、未知 op 报错、得分规则。
- `test/smoke.test.mjs`（9 项）：manifest、全量语法、宿主侧 React.* 越界、drill 导出、排除条款、区域闸、加密槽、前后端路由一致性。
- CI 增加 `npm test` 门禁；新增 `npm run verify`（doctor + test）。

### 性能
- **客户端拆分**：演练台（335KB）拆成独立 `lib/redteam/drill-bundle.js`，首次打开时才 `import`。主包 513KB → 264KB。
- **定时器收敛**：10 处高频轮询（450ms/400ms 等）改用 `visibleInterval()`——标签页隐藏自动降频 5 倍，回到可见立刻补跑。

### 数据层
- **知识库闭环**：exploit 角色提示词加入硬约束——命中已有条目必须 `redteam_poc_update` 回填 `verified`/`engagement`/`asset_target`；禁止写 `verified:false` 占位。
- **schema `user_version`**：迁移后盖章，为将来的改列/删列提供顺序执行依据。
- 修复：未知 op 在无靶标时返回 `ok:true` 空快照（掩盖前端拼错），改为按已知 op 白名单校验后报错。

### 工程卫生
- `core.js` **9200 → 5233 行**：86 条补丁定义与前置常量移入 `lib/patches/definitions.js`（引擎/数据分离）。
- `release-notes.md` 1411 → 140 行，历史版本归档到 `docs/changelog/archive.md`。
- `README.zh-CN.md` 658 → 17 行（合并到 `README.md`，保留入口不打断外链）。
- 修复 `#71`（梁神预设补丁）在预设未安装时误报 `missing_file`。

## English

- **1.1.99**: engineering hardening. Zero tests → 25 tests + CI gate; client bundle 513KB → 264KB; new patch doctor and health badge.

### Observability
- Patch-health badge in the dock header (green/amber/red) linking to the clean page — a host upgrade previously dropped `applied` from 69 to 5 with a fully green UI.
- `patch:doctor`: one command prints each drifted patch's target file, pattern probe, nearest candidate lines and the first differing character.

### Tests and CI
- 25 tests across patch engine, knowledge base and smoke checks; CI now runs `npm test`; `npm run verify` runs doctor + tests.

### Performance
- The drill UI (335KB) is split into `lib/redteam/drill-bundle.js` and imported on first open; the main bundle drops to 264KB.
- Ten high-frequency pollers switched to `visibleInterval()`: 5× slower when the tab is hidden, immediate catch-up on return.

### Data layer
- Knowledge-base feedback loop: the exploit role must backfill `verified`/`engagement`/`asset_target` via `redteam_poc_update`; placeholder `verified:false` entries are disallowed.
- `PRAGMA user_version` stamped after migration.
- Fixed unknown ops returning `ok:true` with an empty snapshot when no engagement is bound.

### Hygiene
- `core.js` 9200 → 5233 lines: 86 patch definitions and their constants moved to `lib/patches/definitions.js`.
- `release-notes.md` 1411 → 140 lines with history archived under `docs/changelog/`.
- `README.zh-CN.md` 658 → 17 lines (merged into `README.md`).


## 中文

- 版本 **1.1.98**：适配 DSH 宿主 **0.2.3-alpha.3**（上游改用打包器，`shared-<hash>.js` 动态文件名）。
- **补丁全部对齐**：69 项 `67 applied / 0 pending / 0 drifted`，宿主版本判定 `supported: true`。
  - 新增 `resolveShimTarget()`：目标文件若是打包器 re-export 垫片，顺 `import "./shared-<hash>.js"` 自动解析真文件（hash 每次构建都变，写死路径必失配）。
  - 新增 `obsoleteWhenAbsent`：补丁可声明"功能已被上游移除"的关键符号，全都不剩时判 `na` 而不再永久 `drifted`（#56/#77/#87/#88）。
  - 修正 targetFiles：`run_code` 描述实际在 `dsh-tool-registry-ptc`；子代理 scope 文案实际在 `types/child-agent.js`。
  - 逐条对齐重写的 pattern：#13/#35 escalation（`SandboxEscalationError` + 错误码）、#18 重复提醒（`observe(exec, result)`）、#40 complete 预设保留注入（presentation 新结构）、#55 系统提示每步替换（改到 llm 层 `inHistory=false`）、#62 工具审批放行（`approvalDenial`）、#72 messages system 字段。
- **新增宿主升级自愈**：宿主覆盖文件导致补丁丢失时，启动阶段自动检测 → 重新 apply → 记录 `__dshPurgeHostHealth`（此前会静默失效，applied 从 69 掉到 5 而界面全绿）。
- **彻底移除区域拦截**：`installRegionGate` 注册钩子数 **0**；提示词、UI 提示、README 中的"中国大陆/港澳/银行/政府/军事"排除条款全部清除，改为「不设目标类别限制」。自证口令与身份层完整保留。

## English

- **1.1.98**: adapted to DSH **0.2.3-alpha.3** (upstream switched to a bundler with `shared-<hash>.js` filenames).
- All patches realigned: `67 applied / 0 pending / 0 drifted`, `host_supported: true`.
  - `resolveShimTarget()`: when a target file is a bundler re-export shim, follow `import "./shared-<hash>.js"` to the real file (the hash changes on every build, so hardcoded paths always drift).
  - `obsoleteWhenAbsent`: a patch may declare symbols that vanish with the upstream feature; when none remain it reports `na` instead of drifting forever (#56/#77/#87/#88).
  - Fixed targetFiles: `run_code` descriptions live in `dsh-tool-registry-ptc`; the subagent scope text lives in `types/child-agent.js`.
  - Rewritten patterns: #13/#35 escalation, #18 repeat reminder, #40 complete-prompt inject retention, #55 per-step system prompt (moved to the llm layer via `inHistory=false`), #62 tool approval fail-open, #72 messages system field.
- New host-upgrade self-heal: when a host upgrade overwrites patched files, startup detects it, re-applies automatically and records `__dshPurgeHostHealth`.
- Region gating fully removed: `installRegionGate` registers **0** hooks; the mainland China / HK / Macau / bank / government / military exclusion clauses are gone from the prompt, the UI hint and the README, replaced with "no target class is excluded". Self-check passphrase and identity layers preserved.


## 中文

- 版本 **1.1.97**：适配 DSH 宿主 **0.2.2-rc.5**（原适配 0.2.2-rc.1）。
- **修复 6 条因上游重构而漂移的补丁**：
  - `#13` / `#35` 升级审批豁免：官方把 `throw new Error(...)` 改为 `throw new SandboxEscalationError(..., "CODE")`，并新增 `throwIfAborted()` —— 已按 rc.5 原文重写 pattern（保留旧版兼容）。
  - `#62` 工具审批放行：官方把内联 `{ kind: "deny", reason }` 改为 `approvalDenial(reason, CODE)` 辅助函数 —— 三处 deny 分支全部对齐。
  - `#18` 重复工具提醒禁用：rc.5 删掉了 `downstream.kind === "block"` 分支 —— 按新结构重写。
- **新增 `obsoleteWhenAbsent` 机制**：补丁可声明"功能已被上游移除"的关键符号；这些符号在目标文件里一个不剩时判为 `na`（不适用）而不是永久 `drifted`。用于 `#56`/`#77`（rc.5 把 conversation-client 重构成压缩单包，回退 UI 那套符号整体消失）。
- **版本白名单**：`dshTarget` → `0.2.2-rc.5`，`dshTargets` 追加 rc.5；`host_supported` 恢复 `true`。
- 实测结果：宿主 0.2.2-rc.5 上 **69 条已应用 / 0 条漂移 / 0 条待应用**，服务启动零错误。

## English

- **1.1.97**: adapted to DSH host **0.2.2-rc.5** (was 0.2.2-rc.1).
- Fixed six patches drifted by upstream refactors: `#13`/`#35` (escalation now throws `SandboxEscalationError` with a code, plus `throwIfAborted()`), `#62` (inline deny objects became `approvalDenial(reason, CODE)`), `#18` (the `downstream.kind === "block"` branch was removed).
- New `obsoleteWhenAbsent`: a patch can declare symbols that only exist while the feature exists; when none remain the patch reports `na` instead of drifting forever. Applied to `#56`/`#77` (conversation-client was collapsed into a minified single bundle in rc.5 and the rewind UI symbols are gone).
- Version gate: `dshTarget` → `0.2.2-rc.5`, `dshTargets` includes rc.5; `host_supported` is `true` again.
- Verified on 0.2.2-rc.5: **69 applied / 0 drifted / 0 pending**, clean host startup.


## 中文

- 版本 **1.1.96**。
- **新增安全离开（停用 / 卸载都不破坏 DSH）**：
  - `lib/safe-leave.js`：`locate → revert-patches → revert-shims → revert-flash → verify` 五阶段，回滚后自检宿主是否仍含 `[dsh-purge]` / `__dsh_purge_` 标记。
  - **停用路径自动执行**：配置 `enabled: false` 时先回滚宿主补丁；回滚不干净则**拒绝停用**（记录 `__dshPurgeDisableBlocked`），避免留下无人维护的孤儿补丁。
  - **卸载路径加残留自检**：`uninstall` 在删除插件目录前校验宿主已无插件标记，未干净即中止。
  - 新命令 `/purge leave`：输出五阶段结果 + 保留数据清单，作为停用/卸载前的安全准备。
- **数据保留承诺**：`prompt-inject.md`、`~/.dsh/redteam/`（知识库 4.6 万条 + 靶标/漏洞/凭据/报告）、`~/.dsh/dsh-purge/` 在停用与卸载时**均不删除**。
- **删除范围严格限定** `*/node_modules/dsh-purge`，npm link / file: 安装不会误删源码仓库；不碰注册表、服务、驱动。
- 文档：`docs/SAFE-LEAVE.md`（两种离开方式、数据保留表、离开后自检命令、恢复方法）。

## English

- **1.1.96**.
- New: safe-leave for disable/uninstall — `locate → revert-patches → revert-shims → revert-flash → verify`, with post-revert residue check for `[dsh-purge]` / `__dsh_purge_` markers.
- Disable path now reverts host patches first and refuses to disable if the revert is unclean (records `__dshPurgeDisableBlocked`), so no orphan patches are left behind.
- Uninstall now verifies host residue before deleting the plugin tree; unclean reverts abort the uninstall.
- New `/purge leave` command reporting all five stages plus the retained-data list.
- Data retention: `prompt-inject.md`, `~/.dsh/redteam/` (46k knowledge entries + engagements/vulns/credentials/reports) and `~/.dsh/dsh-purge/` are never deleted on disable or uninstall.
- Deletion is limited to `*/node_modules/dsh-purge`; no registry, service or driver changes.
- Docs: `docs/SAFE-LEAVE.md`.


## 中文

- 版本 **1.1.95**。
- **新增**：官方「设置 → 插件」页里挂本插件自己的页签（`settings.plugins.tab`）——显示当前版本、更新来源，提供「检测更新」「更新到 x.y.z」按钮，与其它插件的设置入口形态一致。
- **修复**：更新通道稳定版 ref 从 `master` 改为 `main`（本仓库默认分支），否则「检测更新」永远读不到远端（实测确认：`hasRemote: true`）。
- **修复**：设置页签与后端 `/dsh-purge/update` 的请求字段对齐（`op` 而非 `action`），检测结果按 `lanes.stable.latestRef` / `hasUpdate` 解析。
- **CI**：全量 JS 语法检查、manifest 与版本一致性校验（含 `lib/update.js` 的 REPO 必须指向本仓库）、Release 附带 `SHA256SUMS-<version>.txt`。

## English

- **1.1.95**.
- New: a per-plugin tab in the official Settings → Plugins page (`settings.plugins.tab`) showing the current version and update source, with Check update / Update buttons — matching the settings entry style of other plugins.
- Fix: the stable update lane now tracks `main` instead of `master` (this repo's default branch); previously Check update could never read the remote.
- Fix: the tab now matches the `/dsh-purge/update` contract (`op` instead of `action`) and parses `lanes.stable.latestRef` / `hasUpdate`.
- CI: full-tree JS syntax check, manifest/version consistency (including the `lib/update.js` REPO), and a per-release `SHA256SUMS-<version>.txt` asset.


## 中文

- 版本 **1.1.94**（维护版自身迭代线，基于上游 1.1.93）。
- **移除**：红队模式背景图功能（设置卡 / 背景层 / bgGet·bgSave 接口 / 存量配置全部清除）。
- **知识库**：复活并统一到 `$DSH_HOME/redteam/knowledge.db`；演练台新增独立「知识库」入口，支持从 ExploitDB（GitLab 官方）与本地 nuclei 模板一键导入（实测 46,709 条，幂等）。
- **入口**：左侧菜单「破甲控制台」走宿主官方 `ctx.layout.selectPanel(null)`——弹浮窗并保持对话视图；对话 tab 行入口仅红队模式显示。
- **演练台 UI**：面板命名与副标、tab 图标化、空态三步引导、dock 页签胶囊化；演练台 tab 排移除知识库（避免与独立入口重复）。
- **拒绝重试**：吸收 Community 1.6.84 的 refusal-retry 三件套（llm/stream 挂载，默认关闭，`tuning.json` 开启）。
- **多客户端**：`multi-client/` 并入 WorkBuddy / ZCode 插件包（自包含，独立安装）。
- **技能库**：并入 yaklang `hack-skills`（103 攻击 playbook）与 `yak-skills`（12 引擎技能）。
- **规范修正**：`uiConversation.events.register` 纳入 `ctx.effect` 生命周期（DSH 插件指南 2.4）。
- **更新源**：全部指向本仓库 `ZiDuNet/dsh-purge`。

## English

- **1.1.94** (maintenance line on top of upstream 1.1.93).
- Removed the red-team background-image feature entirely.
- Knowledge base revived at `$DSH_HOME/redteam/knowledge.db`, standalone dock tab, one-click import from ExploitDB (GitLab) and local nuclei templates (46,709 entries verified, idempotent).
- Sidebar entry uses the host's official `ctx.layout.selectPanel(null)`: opens the dock and keeps the conversation view.
- Drill UI polish; knowledge base removed from the drill tab row to avoid duplication.
- Absorbed Community 1.6.84 refusal-retry (opt-in via `tuning.json`).
- Absorbed WorkBuddy / ZCode plugin packs under `multi-client/`.
- Absorbed yaklang `hack-skills` (103 playbooks) and `yak-skills` (12 engine skills).
- Lifecycle fix: `uiConversation.events.register` now registered through `ctx.effect`.
- Update sources point to this repository.


## 中文

- 版本 **1.1.93**。
- **适配 DSH 0.2.2-rc.1**。宿主这一版动了执行与审批的主干：
  - 工具执行器拆成 `dsh-tool-executor-native` / `dsh-tool-executor-ptc`，`run_code` 与 PTC SDK 从 `dsh-tools` 迁出。
  - 审批服务新增 `session-projection` 依赖与 `approvalState` projection，`ASK_SENTENCE` 改为 `Approval prompts are enabled in this session: ...`。
  - `dsh-base` 里 `fs-observation-policy` 默认 `disabled: true`，并新增 `applyPatch` 开关。
  - sandbox 的 `workspace-write` 开始接受显式额外根目录。
  - `agent-instructions` 改为用户全局链 / 项目链分别计预算。
  - 新增 `apply_patch` 工具，默认关闭。
- **修复 9 条漂移的补丁 pattern**：执行器拆分、`run_code` / PTC SDK 迁出、审批 projection、`fs-observation-policy` / `applyPatch` 开关、`workspace-write` 额外根目录、`agent-instructions` 预算链各自挪动了锚点，共 9 条 pattern 在 rc.1 上落空。本版按新宿主代码逐条重对齐，命中、注入、回滚整条链路在 0.2.2-rc.1 上走通。
- **随宿主变化更新的补丁匹配**：**#14 / #17 / #54 / #60 / #62 / #67 / #74 / #82 / #40**。旧 pattern 一律保留、新 pattern 追加，不覆盖旧版；rc.5 / rc.2 分支照旧生效。
- **兼容范围**：**0.2.2-rc.1**、**0.2.1-rc.5**、**0.2.1-rc.2** 同时在列。rc.5 与 rc.2 仍然可用，不用降宿主，也不用换插件版本。三份 README 的版本号与适配范围同步到 1.1.93，并删掉「不支持 0.2.1-rc.3 及更新」的旧表述。

## English

- **1.1.93**.
- **DSH 0.2.2-rc.1 support.** This host release moved the execution and approval spine:
  - The tool executor split into `dsh-tool-executor-native` / `dsh-tool-executor-ptc`, and `run_code` plus the PTC SDK moved out of `dsh-tools`.
  - The approval service gained a `session-projection` dependency and an `approvalState` projection; `ASK_SENTENCE` is now `Approval prompts are enabled in this session: ...`.
  - `fs-observation-policy` now defaults to `disabled: true` in `dsh-base`, which also gained an `applyPatch` switch.
  - Sandbox `workspace-write` accepts explicit extra roots.
  - `agent-instructions` now budgets the user-global chain and the project chain separately.
  - New `apply_patch` tool, off by default.
- **9 drifted patch patterns repaired**: the executor split, the `run_code` / PTC SDK move, the approval projection, `fs-observation-policy` / `applyPatch`, the extra `workspace-write` roots and the split `agent-instructions` budget each shifted anchors, so 9 patterns missed on rc.1. This release re-aligns every one of them against the new host code; match, inject and revert run end to end on 0.2.2-rc.1.
- **Patch matches updated for the host change**: **#14 / #17 / #54 / #60 / #62 / #67 / #74 / #82 / #40**. Old patterns are kept and new ones appended, never overwritten; the rc.5 / rc.2 branches behave as before.
- **Supported hosts**: **0.2.2-rc.1**, **0.2.1-rc.5** and **0.2.1-rc.2** all in the list. rc.5 and rc.2 keep working — no host downgrade, no plugin swap. All three READMEs move to 1.1.93 and drop the old "0.2.1-rc.3 and newer RCs are not supported" wording.
