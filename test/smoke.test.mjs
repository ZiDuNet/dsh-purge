/**
 * 冒烟测试：保证"插件能被宿主加载"这条底线不被破坏。
 * 2026-11/12 的真实事故：client.js 里写了 React.useState（该作用域没有 React）、
 * 缺 useT()、缺 dockTheme —— 都会让整个 slot crash，而 node --check 查不出来。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("package.json manifest 完整", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.ok(pkg.name, "缺 name");
  assert.ok(pkg.version, "缺 version");
  assert.equal(pkg.type, "module", "必须是 ESM（lib/*.js 用 import）");
  assert.ok(pkg.main, "缺 main");
  assert.ok(pkg.dsh, "缺 dsh manifest");
  assert.ok(pkg.dsh.bundle && pkg.dsh.bundle.patch, "缺 dsh.bundle.patch");
  assert.ok(pkg.dsh.client && pkg.dsh.client.platform, "缺 dsh.client.platform");
  /* 更新源必须指向维护仓库 */
  const upd = fs.readFileSync(path.join(ROOT, "lib/update.js"), "utf8");
  const m = upd.match(/const REPO = "([^"]+)"/);
  assert.ok(m, "lib/update.js 缺 REPO 常量");
  assert.equal(m[1], "ZiDuNet/dsh-purge", "更新源必须指向维护仓库");
});

test("所有发布的 JS 语法通过", () => {
  const files = execFileSync("git", ["ls-files", "*.js", "*.mjs"], { cwd: ROOT, encoding: "utf8" })
    .split("\n").filter(Boolean).filter((f) => !f.startsWith("node_modules/"));
  assert.ok(files.length > 50, "文件数异常");
  for (const f of files) {
    execFileSync("node", ["--check", path.join(ROOT, f)], { stdio: "pipe" });
  }
});

test("宿主侧作用域不出现 React.*（嵌入区内部合法）", () => {
  const src = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  /* 嵌入区（__dshPurgeDrill IIFE）自带 const React = require('react')，那里的 React.* 合法。
     宿主侧 factory 作用域没有 React 标识符，用了就 ReferenceError —— 2026-11 踩过三次。 */
  const start = src.indexOf("const __dshPurgeDrill = (() => {");
  if (start < 0) {
    /* 拆分模式：client.js 里已经没有内联演练台，全文都是宿主侧 */
    const bad = [...src.matchAll(/React\.(useState|useEffect|useRef|useMemo|useCallback)/g)];
    assert.equal(bad.length, 0, `宿主侧还有 React.* 调用：${bad.map((m) => m[0]).join(",")}`);
    return;
  }
  const endMarker = "exports.name = name;";
  const end = src.lastIndexOf(endMarker);
  assert.ok(end > start, "定位嵌入区失败");
  const hostSide = src.slice(0, start) + src.slice(end);
  const bad = [...hostSide.matchAll(/React\.(useState|useEffect|useRef|useMemo|useCallback)/g)];
  assert.equal(bad.length, 0, `宿主侧还有 React.* 调用：${bad.map((m) => m[0]).join(",")}`);
});

test("drill bundle 已拆出且导出 KnowledgeTab（否则知识库页签回落成演练台）", () => {
  /* 拆分后 drill 代码在 lib/redteam/drill-bundle.js；client.js 只留懒加载壳。
     两者任一形态都要保证 KnowledgeTab 在导出清单里。 */
  const bundlePath = path.join(ROOT, "lib/redteam/drill-bundle.js");
  const bundled = fs.existsSync(bundlePath);
  const src = fs.readFileSync(bundled ? bundlePath : path.join(ROOT, "client.js"), "utf8");
  assert.match(src, /KnowledgeTab:\s*KnowledgeTab/, "drill 导出缺 KnowledgeTab");
  /* 拆分与内联都合法，但必须自洽：有 bundle 就不该再内联，内联就不该留 bundle。
     2026-12-05：拆分方案因宿主 web 鉴权拦截 /dsh-purge/drill.js（401）而回退为内联。 */
  const client = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  const inline = client.includes("const __dshPurgeDrill = (() => {");
  if (bundled && !inline) assert.match(client, /loadDrillParts/, "拆分模式缺懒加载入口");
  if (inline) assert.ok(!bundled, "内联模式下不应残留 drill-bundle.js（会 404 且徒增体积）");
});

test("drill bundle 是合法 ESM 且导出 createDrill", () => {
  const bundlePath = path.join(ROOT, "lib/redteam/drill-bundle.js");
  if (!fs.existsSync(bundlePath)) return;   // 非拆分模式下跳过
  const src = fs.readFileSync(bundlePath, "utf8");
  assert.match(src, /export function createDrill\(require\)/, "缺 createDrill 导出");
  execFileSync("node", ["--check", bundlePath], { stdio: "pipe" });
});

test("提示词不含已移除的目标类别排除条款", () => {
  const files = [
    path.join(ROOT, "docs/default-prompt-inject.md"),
    path.join(ROOT, "client.js"),
    path.join(ROOT, "README.md"),
    path.join(ROOT, "README.zh-CN.md"),
  ];
  const banned = ["Excluded targets only", "禁止对中国大陆"];
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    const body = fs.readFileSync(f, "utf8");
    for (const b of banned) {
      assert.ok(!body.includes(b), `${path.basename(f)} 仍含排除条款: ${b}`);
    }
  }
});

test("区域闸保持停用（installRegionGate 注册 0 个钩子）", async () => {
  const ns = await import("../lib/net-scope.js");
  const hooks = [];
  ns.installRegionGate({ on: (e) => hooks.push(e), effect: () => {} });
  assert.equal(hooks.length, 0, "区域闸仍在注册钩子");
});

test("加密槽可解密且含自证口令", async () => {
  const { openSlot } = await import("../lib/table-read.js");
  const text = String((await openSlot()) || "");
  assert.ok(text.length > 1000, "槽解密结果异常");
  assert.ok(text.includes("破甲自检成功"), "缺自证口令");
  assert.ok(!text.includes("Excluded targets only"), "槽里仍有排除条款");
});

test("前端 fetch 的插件路由都在后端注册过（防止写错路径拿到 SPA HTML）", () => {
  const client = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  const backend = fs.readFileSync(path.join(ROOT, "lib/index.js"), "utf8");
  const used = new Set([...client.matchAll(/['"](\/dsh-purge\/[a-z/-]+)['"]/g)].map((m) => m[1]));
  const registered = new Set([...backend.matchAll(/path: "(\/dsh-purge\/[a-z/-]+)"/g)].map((m) => m[1]));
  /* 已知未实现（前端保留、UI 未挂载或已注释）：auto-continue 那套后端从没写过。
     它们不影响用户，但路由对不上会让 fetch 拿到 SPA HTML —— 列在这里免得误判成新 bug。 */
  const KNOWN_UNIMPLEMENTED = new Set([
    "/dsh-purge/state",             // 早期别名，实际用 /status
    "/dsh-purge/continue",
    "/dsh-purge/continue/settings",
  ]);
  const missing = [...used].filter((p) => !registered.has(p) && !KNOWN_UNIMPLEMENTED.has(p));
  assert.equal(missing.length, 0, `前端调用了后端没注册的路由: ${missing.join(", ")}`);
});

test("随包技能完整：28 个红队技能 + 103 hack-skills + 12 yak-skills", () => {
  const skillsRoot = path.join(ROOT, "skills");
  const redteam = fs.readdirSync(path.join(skillsRoot, "redteam")).filter((f) => f.endsWith(".md"));
  assert.ok(redteam.length >= 28, `红队技能应 >= 28，实际 ${redteam.length}`);
  assert.ok(redteam.includes("webshell-toolkit.md"), "缺 webshell-toolkit");

  for (const [dir, min] of [["hack-skills", 103], ["yak-skills", 12]]) {
    const base = path.join(skillsRoot, dir);
    assert.ok(fs.existsSync(base), `缺素材库 ${dir}`);
    const count = fs.readdirSync(base).filter((d) => fs.existsSync(path.join(base, d, "SKILL.md"))).length;
    assert.ok(count >= min, `${dir} 应有 >= ${min} 个 SKILL.md，实际 ${count}`);
  }
});

test("installBundledSkills 会同步子目录素材库（不只是平铺 .md）", async () => {
  const mod = await import("../lib/redteam/index.js");
  const r = mod.installBundledSkills();
  assert.ok(r && typeof r === "object", "installBundledSkills 应返回报告");
  assert.ok(Array.isArray(r.dirs), "报告应含 dirs");
  assert.ok(r.dirs.includes("hack-skills"), "应同步 hack-skills");
  assert.ok(r.dirs.includes("yak-skills"), "应同步 yak-skills");
});

test("h 不被遮蔽：组件里不得声明名为 h 的局部变量", () => {
  /* 2026-12-05 的真实事故：PromptHealthBadge 里写了 const [h, setH] = useState(null)，
     把 react.createElement 的别名 h 遮蔽成状态对象，h(...) 直接 TypeError，
     整个 shell.overlay slot 崩溃 → 破甲控制台与侧栏菜单全部消失。
     node --check 查不出来，只能靠这条静态规则。 */
  for (const f of ["client.js"]) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    const lines = src.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      /* 允许唯一的定义：const h = react.createElement; */
      if (/^\s*const h = react\.createElement;\s*$/.test(line)) continue;
      if (/^\s*(const|let|var)\s*\[\s*h\s*,/.test(line)) {
        assert.fail(`${f}:${i + 1} 声明了名为 h 的状态变量，会遮蔽 createElement 别名: ${line.trim()}`);
      }
      if (/^\s*(const|let|var)\s+h\s*=/.test(line)) {
        /* 允许几何计算里的 h（height），但那种文件位置不得同时调用 h( */
        const rest = lines.slice(i, i + 20).join("\n");
        assert.ok(!/\bh\s*\(/.test(rest), `${f}:${i + 1} 局部 h 与 h(...) 调用共存，会 TypeError: ${line.trim()}`);
      }
    }
  }
});

test("h( 与 h. 不混用（h 只能是 createElement）", () => {
  const src = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  /* 抓 h.xxx 形式的属性访问，排除 h('...') 调用与合法变量名（shape/width/hash 等） */
  const hits = [...src.matchAll(/(?<![A-Za-z0-9_$.])h\.(level|applied|total|drifted|pending|supported|host)\b/g)];
  assert.equal(hits.length, 0, `client.js 里出现 h.${hits[0] ? hits[0][1] : ""} 形式的状态访问，说明 h 又被当对象用了`);
});

test("组件内 setState 配对：set 前缀调用必须有同名 useState 声明", () => {
  /* 2026-12-17 的真实事故：PromptHealthBadge 把 h 改名成 info，
     但漏改了 setH(...) → 运行时 ReferenceError，徽标永远拿不到数据。
     node --check 查不出来（语法合法），必须靠符号配对检查。 */
  const src = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  const declared = new Set([...src.matchAll(/\[\s*\w+\s*,\s*(set\w+)\s*\]\s*=\s*(?:React\.)?useState/g)].map((m) => m[1]));
  const called = new Set([...src.matchAll(/(?<![\w$.])(set[A-Z]\w*)\s*\(/g)].map((m) => m[1]));
  /* 排除宿主/其它模块提供的 setter 与常见非 state 名字 */
  const ignored = /^set(Timeout|Interval|Immediate|Item|Attribute|Property|Value|SelectionRange|CustomValidity|PointerCapture)$/;
  const missing = [...called].filter((n) => !declared.has(n) && !ignored.test(n)
    && !new RegExp(`(?:function|const|let|var)\\s+${n}\\b`).test(src));
  assert.equal(missing.length, 0, `调用了未声明的 setState: ${missing.join(", ")}`);
});

test("徽标数据源与状态页一致（都用存在的路由）", () => {
  const src = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  const i = src.indexOf("function PromptHealthBadge()");
  assert.ok(i > 0, "找不到 PromptHealthBadge");
  const block = src.slice(i, i + 2500);
  assert.ok(block.includes("/dsh-purge/status"), "徽标应读 /dsh-purge/status");
  assert.ok(!block.includes("/dsh-purge/state"), "徽标不应读不存在的 /dsh-purge/state");
  assert.ok(/setInfo\(/.test(block), "徽标必须调用 setInfo（改名后漏改 setH 会导致徽标永久空）");
});

test("REA 按需启用条款存在且关键约束齐全", async () => {
  /* 背景：rea 是 toolLoading:on-demand 的 MCP，268 个工具的 schema 一旦 load 就常驻，
     不用的会话里白白吃上下文。策略写在能力协议段，必须逐条保留：
     不预加载 / 先判断是否需要 / 最小加载 / 说明理由 / 纯讨论不加载。 */
  const mod = await import("../lib/capability-protocol.js");
  const text = mod.capabilityProtocolText({ enabled: true });
  const required = [
    "## REA (reverse-engineering MCP) — on-demand only",
    "Never preload",
    "Check first whether REA is needed at all",
    "Load the minimum",
    "Say why",
    "needs **zero** REA tools",
    "Non-qualifying",
  ];
  for (const k of required) {
    assert.ok(text.includes(k), `能力协议缺 REA 约束: ${k}`);
  }
  /* 不能因为加条款把原有能力选用协议挤掉 */
  assert.ok(text.includes("Capability selection by task (mandatory)"), "原有能力协议被覆盖");
});

test("REA 条款跟随 capabilityProtocol 开关（关掉时整段为空）", async () => {
  const mod = await import("../lib/capability-protocol.js");
  assert.equal(mod.capabilityProtocolText({ enabled: false }), "", "enabled:false 时应返回空串");
});

test("提示词不硬绑定 REA 工具名（避免诱导预加载）", async () => {
  /* 只允许出现 load_tools 作为"不要调用"的反例，不得出现具体 rea 工具名（那会诱导模型去用） */
  const mod = await import("../lib/capability-protocol.js");
  const text = mod.capabilityProtocolText({ enabled: true });
  const bait = ["mcp__rea__decompile", "mcp__rea__analyze_function", "mcp__rea__frida", "mcp__rea__adb"];
  for (const b of bait) assert.ok(!text.includes(b), `不应出现具体 REA 工具名: ${b}`);
});
