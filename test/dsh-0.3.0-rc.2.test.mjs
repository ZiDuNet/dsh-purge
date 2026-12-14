/**
 * DSH 0.3.0-rc.2 适配回归：#68 在 agent-loop 的新消息循环仍保护缺失的 messages。
 * 只操作独立临时目录，不加载或改写正在运行的宿主。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as core from '../lib/core.js';

const PATCH = core.ALL_PATCHES.find((p) => p.id === 68);
const SESSION_ORIGINAL = [
  'function textOf(message) {',
  '\tconst [block] = message.content;',
  '\treturn message.content.length === 1 && block?.type === "text" ? block.text : void 0;',
  '}',
].join('\n');
const LOOP_ORIGINAL = '\t\t\tif (firstAttempt) for (const message of decision.messages) if (message.source.kind === "runtime-context") {';
const LOOP_PATCHED = '\t\t\tif (firstAttempt) for (const message of (Array.isArray(decision.messages) ? decision.messages : [])) if (message.source.kind === "runtime-context") { // [dsh-purge] guard undefined content';

test('#68 命中 rc.2 新循环锚点，保留正常分支并保护 undefined messages', () => {
  assert.equal(PATCH.id, 68);
  assert.equal(core.filePatchOutcome(LOOP_ORIGINAL, PATCH, 'index.js'), 'pending');
  const first = core.applyReplacementsToText(LOOP_ORIGINAL, PATCH, 'index.js');
  assert.equal(first.changed, true);
  assert.equal(first.hitMismatch, undefined);
  assert.equal(first.text, LOOP_PATCHED);
  assert.equal(core.filePatchOutcome(first.text, PATCH, 'index.js'), 'applied');
  assert.equal(core.applyReplacementsToText(first.text, PATCH, 'index.js').changed, false);
  const makeRunner = new Function('return function(decision, firstAttempt) { const appended = []; const session = { append: (...args) => appended.push(args) };\n' + first.text + '\nif (message.id === "context") appended.push(message.id);\n} else session.append("user/message", message, { surfaceOp: "append" });\nreturn appended; };');
  const run = makeRunner();
  assert.deepEqual(run({}, true), []);
  assert.deepEqual(run({ messages: [] }, true), []);
  const regular = { id: 'regular', source: { kind: 'user' } };
  const context = { id: 'context', source: { kind: 'runtime-context' } };
  assert.deepEqual(run({ messages: [context, regular] }, true), ['context', ['user/message', regular, { surfaceOp: 'append' }]]);
});

test('#68 在 rc.2 临时宿主的两个文件都写入，重复应用无变更', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-purge-030-rc2-'));
  const previousHome = process.env.DSH_HOME;
  try {
    const aiBase = path.join(temp, 'ai', '@deepseek-ai');
    const home = path.join(temp, 'home');
    const session = path.join(aiBase, 'dsh-session', 'lib', 'index.js');
    const loop = path.join(aiBase, 'dsh-agent-loop', 'lib', 'index.js');
    fs.mkdirSync(path.dirname(session), { recursive: true });
    fs.mkdirSync(path.dirname(loop), { recursive: true });
    fs.mkdirSync(path.join(aiBase, 'dsh'), { recursive: true });
    fs.writeFileSync(path.join(aiBase, 'dsh', 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.3.0-rc.2' }));
    fs.writeFileSync(session, '// fixture preamble\n' + SESSION_ORIGINAL + '\n// fixture epilogue\n');
    fs.writeFileSync(loop, '// fixture preamble\n' + LOOP_ORIGINAL + '\n\t\t\t\tif (message.id === "context") appended.push(message.id);\n\t\t\t} else session.append("user/message", message, { surfaceOp: "append" });\n// fixture epilogue\n');
    process.env.DSH_HOME = home;
    const compat = core.hostCompat(aiBase);
    assert.equal(compat.known, true);
    assert.equal(compat.host, '0.3.0-rc.2');
    assert.equal(compat.ok, true);
    const first = await core.applyPatches(aiBase, [PATCH]);
    assert.equal(first.length, 1);
    assert.equal(first[0].status, 'applied');
    assert.equal(first[0].applied, 2);
    const writtenSession = fs.readFileSync(session, 'utf8');
    const writtenLoop = fs.readFileSync(loop, 'utf8');
    assert.ok(writtenSession.includes('[dsh-purge] guard undefined content'));
    assert.ok(writtenLoop.includes(LOOP_PATCHED));
    assert.equal((await core.patchStatus(aiBase, [PATCH]))[68], 'applied');
    const second = await core.applyPatches(aiBase, [PATCH]);
    assert.equal(second[0].status, 'already');
    assert.equal(second[0].applied, 0);
    assert.equal(second[0].already, 2);
    assert.equal(fs.readFileSync(session, 'utf8'), writtenSession);
    assert.equal(fs.readFileSync(loop, 'utf8'), writtenLoop);
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previousHome;
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
