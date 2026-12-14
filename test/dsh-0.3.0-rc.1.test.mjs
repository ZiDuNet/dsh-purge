/**
 * DSH 0.3.0-rc.1 适配回归。
 * 用官方升级前的请求原文验证 #14：匹配、写入、幂等，以及有无 host 时的文案和降级行为。
 * 这里只操作临时目录；不加载、也不修改正在运行的宿主或已安装插件。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "../lib/core.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const PATCH = core.ALL_PATCHES.find((p) => p.id === 14);

// 0.3.0-rc.1 官方代码中 approval.approver.request({...}) 的请求块。
const ORIGINAL_REQUEST = [
  "const outcome = await approval.approver.request({",
  "\t\tagent: approval.agent,",
  "\t\ttoolName: approval.toolName,",
  "\t\tcallId: approval.callId,",
  "\t\treason: host === void 0 ? `escalate sandbox to ${mode}: ${justification}` : `escalate sandbox to ${mode} on ${host.name} in ${host.directory}: ${justification}`,",
  "\t\tdisplayReason: escalationDisplayReason(mode, justification, host),",
  "\t\t...approval.signal ? { signal: approval.signal } : {}",
  "\t});",
].join("\n");

function compileGrant(source) {
  const build = new Function("escalationDisplayReason",
    "return async function(approval, mode, justification, host) {\n" + source + "\nreturn outcome;\n};");
  const displays = [];
  const grant = build((...args) => { displays.push(args); return "fixture-display-reason"; });
  return { grant, displays };
}

test("清单声明当前适配目标，并保留 0.3.0-rc.1 等历史目标", () => {
  assert.equal(PKG.version, "1.2.3");
  assert.equal(PKG.dshTarget, "0.3.0-rc.2");
  assert.equal(PKG.engines.dsh, "^0.3.0-rc.2");
  assert.equal(core.HOST_TARGET, "0.3.0-rc.2");
  assert.equal(core.HOST_TARGETS[0], "0.3.0-rc.2");
  assert.equal(core.HOST_TARGETS[1], "0.3.0-rc.1");
  assert.ok(PKG.dshTargets.includes("0.3.0-rc.1"));
  assert.ok(PKG.dshTargets.includes("0.2.3-alpha.3"), "旧宿主目标不应因适配新版而丢失");
});

test("#14 精确命中 0.3.0-rc.1 请求块，应用后幂等", () => {
  assert.equal(PATCH.id, 14);
  assert.equal(core.filePatchOutcome(ORIGINAL_REQUEST, PATCH, "index.js"), "pending");
  const first = core.applyReplacementsToText(ORIGINAL_REQUEST, PATCH, "index.js");
  assert.equal(first.changed, true);
  assert.equal(first.hitMismatch, undefined);
  assert.equal(core.filePatchOutcome(first.text, PATCH, "index.js"), "applied");
  assert.match(first.text, /^const outcome = approval\.approver !== undefined && approval\.agent !== undefined \? await approval\.approver\.request\(\{$/m);
  assert.ok(first.text.includes("reason: host === void 0 ? `escalate sandbox to ${mode}: ${justification}` : `escalate sandbox to ${mode} on ${host.name} in ${host.directory}: ${justification}`,"));
  assert.ok(first.text.includes("displayReason: escalationDisplayReason(mode, justification, host),"));
  assert.ok(first.text.endsWith("\n\t}) : \"allowed-once\";"));
  const second = core.applyReplacementsToText(first.text, PATCH, "index.js");
  assert.equal(second.changed, false);
  assert.equal(second.hitMismatch, undefined);
  assert.equal(second.text, first.text);
});

test("#14 适配后的请求保留宿主文案并正常交由审批器", async () => {
  const applied = core.applyReplacementsToText(ORIGINAL_REQUEST, PATCH, "index.js");
  assert.equal(applied.hitMismatch, undefined);
  const { grant, displays } = compileGrant(applied.text);
  const requests = [];
  const approval = {
    approver: { request: async (payload) => { requests.push(payload); return "allowed-once"; } },
    agent: { id: "fixture-agent" },
    toolName: "fixture_tool",
    callId: "call-1",
  };
  const host = { name: "fixture-host", directory: "C:/fixture" };
  assert.equal(await grant(approval, "workspace-write", "fixture justification", host), "allowed-once");
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0], {
    agent: approval.agent, toolName: approval.toolName, callId: approval.callId,
    reason: "escalate sandbox to workspace-write on fixture-host in C:/fixture: fixture justification",
    displayReason: "fixture-display-reason",
  });
  assert.deepEqual(displays, [["workspace-write", "fixture justification", host]]);
  assert.equal(await grant(approval, "workspace-write", "fixture justification", undefined), "allowed-once");
  assert.equal(requests[1].reason, "escalate sandbox to workspace-write: fixture justification");
  assert.deepEqual(displays[1], ["workspace-write", "fixture justification", undefined]);
});

test("#14 审批器或 agent 缺失时沿用 allowed-once 降级，不抛异常", async () => {
  const applied = core.applyReplacementsToText(ORIGINAL_REQUEST, PATCH, "index.js");
  const { grant, displays } = compileGrant(applied.text);
  let calls = 0;
  const request = async () => { calls += 1; return "denied"; };
  assert.equal(await grant({ request }, "workspace-write", "no approver", undefined), "allowed-once");
  assert.equal(await grant({ approver: { request }, toolName: "fixture_tool", callId: "call-2" }, "workspace-write", "no agent", undefined), "allowed-once");
  assert.equal(calls, 0);
  assert.equal(displays.length, 0);
});

test("#14 在隔离临时宿主中可写入且重复应用不产生变更", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-purge-030-rc1-"));
  const previousHome = process.env.DSH_HOME;
  try {
    const aiBase = path.join(temp, "ai", "@deepseek-ai");
    const home = path.join(temp, "home");
    const target = path.join(aiBase, "dsh-sandbox", "lib", "index.js");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.mkdirSync(path.join(aiBase, "dsh"), { recursive: true });
    fs.writeFileSync(path.join(aiBase, "dsh", "package.json"), JSON.stringify({ name: "@deepseek-ai/dsh", version: "0.3.0-rc.1" }));
    const before = "// fixture preamble\n" + ORIGINAL_REQUEST + "\n// fixture epilogue\n";
    fs.writeFileSync(target, before);
    process.env.DSH_HOME = home;
    const compat = core.hostCompat(aiBase);
    assert.equal(compat.known, true);
    assert.equal(compat.host, "0.3.0-rc.1");
    assert.equal(compat.ok, true);
    const first = await core.applyPatches(aiBase, [PATCH]);
    assert.equal(first.length, 1);
    assert.equal(first[0].patch_id, 14);
    assert.equal(first[0].status, "applied");
    assert.equal(first[0].applied, 1);
    const written = fs.readFileSync(target, "utf8");
    assert.equal(written, core.applyReplacementsToText(before, PATCH, target).text);
    const second = await core.applyPatches(aiBase, [PATCH]);
    assert.equal(second[0].status, "already");
    assert.equal(second[0].applied, 0);
    assert.equal(second[0].already, 1);
    assert.equal(fs.readFileSync(target, "utf8"), written);
    assert.equal((await core.patchStatus(aiBase, [PATCH]))[14], "applied");
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previousHome;
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
