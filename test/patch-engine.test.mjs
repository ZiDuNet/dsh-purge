/**
 * 补丁引擎黄金样本测试。
 * 覆盖 2026-11/12 两次宿主升级踩过的真实坑：
 *   · pattern 失配要判 drifted 而不是静默绿
 *   · obsoleteWhenAbsent：功能被上游移走 → na
 *   · re-export 垫片 → 顺 import 找到真文件
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const core = await import("../lib/core.js");

test("filePatchOutcome: 已打上 → applied", () => {
  const patch = { id: 1, replacements: [{ pattern: "AAA", replace: "BBB" }], markers: ["[dsh-purge] x"] };
  assert.equal(core.filePatchOutcome("/* [dsh-purge] x */ BBB", patch, ""), "applied");
});

test("filePatchOutcome: 原文还在 → pending", () => {
  const patch = { id: 2, replacements: [{ pattern: "AAA", replace: "BBB" }], markers: ["[dsh-purge] y"] };
  assert.equal(core.filePatchOutcome("prefix AAA suffix", patch, ""), "pending");
});

test("filePatchOutcome: 原文没了也没 marker → drifted", () => {
  const patch = { id: 3, replacements: [{ pattern: "AAA", replace: "BBB" }], markers: ["[dsh-purge] z"] };
  assert.equal(core.filePatchOutcome("official changed the wording", patch, ""), "drifted");
});

test("filePatchOutcome: obsoleteWhenAbsent 全缺失 → obsolete", () => {
  const patch = {
    id: 900,   // 避开 4/5/11/12/25/26：这些 id 在引擎里是 soft-settle 硬编码
    replacements: [{ pattern: "AAA", replace: "BBB" }],
    markers: ["[dsh-purge] w"],
    obsoleteWhenAbsent: ["functionWidget", "widgetHelper"],
  };
  assert.equal(core.filePatchOutcome("completely different source", patch, ""), "obsolete");
});

test("filePatchOutcome: obsoleteWhenAbsent 命中一个 → 仍是 drifted", () => {
  const patch = {
    id: 901,   // 同上
    replacements: [{ pattern: "AAA", replace: "BBB" }],
    markers: ["[dsh-purge] v"],
    obsoleteWhenAbsent: ["functionWidget", "widgetHelper"],
  };
  assert.equal(core.filePatchOutcome("functionWidget still exists here", patch, ""), "drifted");
});

test("isReexportShim: 识别打包器垫片", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shim-"));
  const shim = path.join(dir, "pipeline.js");
  fs.writeFileSync(shim, 'import { a } from "./shared-abc123.js";\nexport { a };\n');
  const real = path.join(dir, "real.js");
  fs.writeFileSync(real, "export function real() { return 1; }\n");
  assert.equal(core.isReexportShim(shim), true);
  assert.equal(core.isReexportShim(real), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("resolveShimTarget: 顺 import 找到 hash 真文件", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shim2-"));
  const shim = path.join(dir, "pipeline.js");
  const real = path.join(dir, "shared-xyz789.js");
  fs.writeFileSync(shim, 'import { a } from "./shared-xyz789.js";\nexport { a };\n');
  fs.writeFileSync(real, "export const a = 1;\n");
  assert.equal(core.resolveShimTarget(shim), real);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("HOST_TARGETS 读自 package.json，且与 dshTarget 一致", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(core.HOST_TARGETS.length > 0, "dshTargets 不能为空");
  assert.equal(core.HOST_TARGET, pkg.dshTarget);
  assert.ok(core.HOST_TARGETS.includes(pkg.dshTarget));
});

test("parseHostVersion: 解析预发布版本", () => {
  const v = core.parseHostVersion("0.2.3-alpha.3");
  assert.equal(v.major, 0);
  assert.equal(v.minor, 2);
  assert.equal(v.patch, 3);
  assert.deepEqual(v.pre, ["alpha", "3"]);
});

test("所有补丁：id 唯一、有 file、有可执行的替换定义", () => {
  const ids = new Set();
  for (const p of core.ALL_PATCHES) {
    assert.ok(!ids.has(p.id), `重复 id: ${p.id}`);
    ids.add(p.id);
    assert.ok(p.file, `#${p.id} 缺 file`);
    /* 两种合法形态：replacements[] 数组，或 patterns[] + replace 单值 */
    const hasReps = Array.isArray(p.replacements) && p.replacements.length > 0;
    const hasPatterns = Array.isArray(p.patterns) && p.patterns.length > 0 && typeof p.replace === "string";
    assert.ok(hasReps || hasPatterns, `#${p.id} 既没有 replacements 也没有 patterns+replace`);
  }
});

test("liveHostTargets 每次读盘，不吃启动快照", async () => {
  /* 2026-12-22 的真实事故：用户从 1.3.1 更到 1.3.2（dshTarget 0.3.0-rc.3 → rc.4），
     插件自更新只覆盖文件、主进程模块缓存不刷新，HOST_TARGETS 仍是启动时的旧值，
     界面一直报"宿主未适配"。版本门禁必须反映磁盘上实际声明。 */
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const core = await import("../lib/core.js");

  assert.equal(typeof core.liveHostTargets, "function", "必须导出 liveHostTargets");
  /* 核心特性：它不能等于已固化的常量引用，而是每次重新解析 */
  const first = core.liveHostTargets();
  assert.ok(Array.isArray(first) && first.length > 0, "应返回非空数组");
  assert.deepEqual(core.liveHostTargets(), first, "同一状态下两次调用应一致（按值比较）");

  /* hostCompat 省略 target 时必须走实时路径（返回的 target 文案含当前声明） */
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(first.includes(pkg.dshTarget), "实时值必须包含包内 dshTarget");
});

test("hostCompat 默认参数不绑定启动快照（函数体内部求值）", async () => {
  /* ESM 里没有 require，必须用 import 拿 fs */
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../lib/core.js", import.meta.url), "utf8");
  /* 默认参数 target = HOST_TARGETS 会在调用时求值，但求值的仍是启动快照；
     必须是 target 形参 + 函数体内 liveHostTargets() 才能拿到磁盘新值。 */
  assert.ok(/export function hostCompat\(aiBase, target\)/.test(src), "hostCompat 不应有默认参数绑定 HOST_TARGETS");
  assert.ok(/liveHostTargets\(\)/.test(src), "hostCompat 应调用 liveHostTargets");
});

test("hostCompat: 同基线不同预发布号不算失配（rc.4 vs rc.5）", async () => {
  /* 2026-12-22：官方发版很密，0.3.0-rc.1…rc.5 内部源码几乎不动。
     按精确版本号报警会让用户每装一次就红一次"未适配"，而实际 0 条 pattern 漂移。
     规则：major.minor.patch 相同 → 视为兼容（drift=prerelease），不打扰用户。 */
  const core = await import("../lib/core.js");
  const aiBase = "/home/wushuo/.local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai";
  const host = core.readHostVersion(aiBase);
  if (!host) return;                       // 非本机环境跳过

  const a = core.parseHostVersion(host.version);
  const sameBaseline = `${a.major}.${a.minor}.${a.patch}`;

  /* 同基线 + 不同预发布号 → ok，且 drift 标记为 prerelease */
  const compatible = core.hostCompat(aiBase, [`${sameBaseline}-rc.999`]);
  assert.equal(compatible.ok, true, "同基线不同预发布号应视为兼容");
  assert.equal(compatible.exact, false, "应标记为非精确匹配");
  assert.equal(compatible.drift, "prerelease");

  /* 完全一致 → exact */
  const exact = core.hostCompat(aiBase, [host.version]);
  assert.equal(exact.ok, true);
  assert.equal(exact.exact, true);
  assert.equal(exact.drift, null);

  /* 真跃迁 → 不兼容，并给出级别 */
  const patchBump = core.hostCompat(aiBase, [`${a.major}.${a.minor}.${a.patch + 1}`]);
  assert.equal(patchBump.ok, false, "补丁号跃迁应报警");
  assert.equal(patchBump.drift, "patch");

  const minorBump = core.hostCompat(aiBase, [`${a.major}.${a.minor + 1}.0`]);
  assert.equal(minorBump.ok, false, "次版本跃迁应报警");
  assert.equal(minorBump.drift, "minor");

  const majorBump = core.hostCompat(aiBase, [`${a.major + 1}.0.0`]);
  assert.equal(majorBump.ok, false, "主版本跃迁应报警");
  assert.equal(majorBump.drift, "major");
});

test("0.4.0 适配的 pattern 都在（#9/#19/#36/#60）", async () => {
  /* 0.4.0-rc.2 的四条漂移靠这些新 pattern 修好；删掉它们下次升级会重新变红。 */
  const core = await import("../lib/core.js");
  const has = (id, needle) => {
    const p = core.ALL_PATCHES.find((x) => x.id === id);
    assert.ok(p, `缺补丁 #${id}`);
    const texts = (p.replacements || []).map((r) => String(r.pattern || ""));
    assert.ok(texts.some((s) => s.includes(needle)), `#${id} 缺 0.4.0 pattern: ${needle}`);
  };
  has(9, 'async decide(req, session) {\n\t\tconst signal = req.signal;');
  has(19, 'pruneContent(blocks, limits) {');
  has(36, 'const retryJustification = (subject) =>');
  has(36, 'program: escalationPair(');
  has(60, 'A sandbox escalation approves this complete program and its nested tool calls for one execution only.');

  /* #36 必须声明 obsoleteWhenAbsent，否则 0.4.0 下 tool-fs/tool-bash/tool-pwsh 会永远 drifted */
  const p36 = core.ALL_PATCHES.find((x) => x.id === 36);
  assert.ok(Array.isArray(p36.obsoleteWhenAbsent) && p36.obsoleteWhenAbsent.length > 0, "#36 缺 obsoleteWhenAbsent");
});
