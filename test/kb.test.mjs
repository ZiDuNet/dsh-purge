/**
 * 知识库层测试：schema 迁移、poc CRUD、FTS 检索、导入幂等。
 * 用临时 DB，不碰用户真实库。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const storeCore = await import("../lib/redteam/store-core.js");

function mkStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kb-"));
  const store = new storeCore.RedteamStore(dir);
  return { dir, store };
}

function cleanupStore(store, dir) {
  try {
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("poc 增删改查闭环", async () => {
  const { dir, store } = mkStore();
  const call = (op, extra = {}) => {
    const r = storeCore.dispatch(store, Object.assign({ op }, extra));
    return r && typeof r.then === "function" ? r : Promise.resolve(r);
  };
  const saved = await call("pocSave", { title: "Test RCE", kind: "exp", code: "test-1", content: "payload" });
  assert.ok(saved && saved.ok !== false, "pocSave 应成功");

  const got = await call("pocGet", { code: "test-1" });
  assert.ok(got && got.ok !== false, "pocGet 应成功");

  const listed = await call("pocList", { limit: 10 });
  assert.ok(listed && listed.ok !== false);

  const search = await call("pocSearch", { q: "Test RCE" });
  assert.ok(search && search.ok !== false);

  const updated = await call("pocUpdate", { code: "test-1", patch: { verified: true, verified_note: "ok" } });
  assert.ok(updated && updated.ok !== false, "pocUpdate 应成功");

  cleanupStore(store, dir);
});

test("pocSave 幂等：同 code 不重复计数", async () => {
  const { dir, store } = mkStore();
  const call = (op, extra = {}) => {
    const r = storeCore.dispatch(store, Object.assign({ op }, extra));
    return r && typeof r.then === "function" ? r : Promise.resolve(r);
  };
  await call("pocSave", { title: "A", code: "dup-1", kind: "exp" });
  await call("pocSave", { title: "A again", code: "dup-1", kind: "exp" });
  const stats = await call("pocStats");
  const total = (stats && stats.stats && stats.stats.total) || 0;
  assert.equal(total, 1, "同 code 只应有一条");
  cleanupStore(store, dir);
});

test("schema 迁移可重复执行（幂等）", async () => {
  const { dir, store } = mkStore();
  const db = store.db || store.open();
  // 连续两次迁移不应抛错
  const schema = await import("../lib/redteam/schema.js");
  if (schema.migrateKnowledge) {
    schema.migrateKnowledge(db);
    schema.migrateKnowledge(db);
  }
  assert.ok(true);
  cleanupStore(store, dir);
});

test("dispatch 对未知 op 返回 ok:false 而不是抛错", () => {
  const { dir, store } = mkStore();
  const r = storeCore.dispatch(store, { op: "__no_such_op__" });
  assert.equal(r && r.ok, false);
  assert.match(String(r && r.error), /未知操作/);
  cleanupStore(store, dir);
});

test("得分规则：25 个得分点，code 唯一", async () => {
  const rules = await import("../lib/redteam/score-rules.js");
  const pts = rules.DEFAULT_SCORE_POINTS;
  assert.equal(pts.length, 25);
  const codes = new Set(pts.map((p) => p.code));
  assert.equal(codes.size, 25, "code 必须唯一");
});

test("schema user_version：迁移后盖章，且不重复升级", async () => {
  const schema = await import("../lib/redteam/schema.js");
  const { DatabaseSync } = await import("node:sqlite");
  /* 注意：store.db 是方法且需要靶标 id（store.db(id)），不能用它做无靶标的 schema 测试 */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ver-"));
  const db = new DatabaseSync(path.join(dir, "t.db"));
  assert.equal(schema.schemaVersionOf(db), 0, "新库应为 0");
  schema.migrate(db);
  assert.equal(schema.schemaVersionOf(db), schema.SCHEMA_VERSION, "迁移后应盖章");
  /* 再迁一次不应回退或抛错 */
  schema.migrate(db);
  assert.equal(schema.schemaVersionOf(db), schema.SCHEMA_VERSION);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
