#!/usr/bin/env node
/**
 * patch:doctor —— 漂移补丁诊断器。
 *
 * 宿主每次升级都会改写被补丁锚定的源码，pattern 随之失配。人工要做的动作固定是：
 *   1. 看哪条漂移（多文件补丁还要看是哪个文件）
 *   2. 打开该文件，用 pattern 的首行片段搜"最像的那几行"
 *   3. 肉眼 diff 出官方改了什么
 *
 * 这个脚本把 2、3 步自动化：对每条漂移补丁，输出
 *   · 目标文件与判定原因
 *   · pattern 首行的规范化探针
 *   · 文件里最接近的候选行（按相似度排序）
 *   · 逐字符首个差异点
 *
 * 用法：
 *   node scripts/patch-doctor.mjs            诊断当前宿主
 *   node scripts/patch-doctor.mjs --id 13    只诊断一条
 *   node scripts/patch-doctor.mjs --json     机器可读
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const core = await import(pathToFileURL(path.join(ROOT, "lib/core.js")).href);

const argv = process.argv.slice(2);
const onlyId = (() => {
  const i = argv.indexOf("--id");
  return i >= 0 ? Number(argv[i + 1]) : null;
})();
const asJson = argv.includes("--json");

/** 取 pattern 里最独特的一段（去掉正则/转义/模板占位，保留可搜索的普通文本）。 */
function needleOf(pattern) {
  if (typeof pattern !== "string" || !pattern) return "";
  let s = pattern;
  if (s.startsWith("/")) {
    /* 正则：剥掉锚点/转义/字符类，留下字面量片段 */
    s = s.replace(/\\([.*+?^${}()|[\]\\])/g, "$1").replace(/[()[\]{}*+?^$|\\]/g, " ");
  } else {
    /* 普通字符串：反转义 + 去模板占位 ${x} */
    s = s.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\'/g, "'").replace(/\\"/g, '"');
    s = s.replace(/\$\{[^}]+\}/g, " ");
  }
  const lines = s.split("\n").map((x) => x.trim()).filter((x) => x.length >= 12);
  return (lines[0] || s.trim()).slice(0, 120);
}

/** 简易相似度：共同 token 比例（够用即可，不引入依赖）。 */
function similarity(a, b) {
  const tok = (x) => new Set(String(x).toLowerCase().match(/[a-z0-9_>=$()."']{2,}/g) || []);
  const A = tok(a);
  const B = tok(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter += 1;
  return inter / Math.max(A.size, B.size);
}

/** 首字符差异位置 + 两侧片段。 */
function firstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  return {
    at: i,
    pattern: a.slice(Math.max(0, i - 40), i + 60),
    actual: b.slice(Math.max(0, i - 40), i + 60),
  };
}

function nearestLines(text, needle, limit = 3) {
  const lines = text.split("\n");
  const scored = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.length < 8) continue;
    const sc = similarity(line, needle);
    if (sc > 0.25) scored.push({ line: i + 1, score: sc, text: line.trim().slice(0, 200) });
  }
  scored.sort((x, y) => y.score - x.score);
  return scored.slice(0, limit);
}

function resolveFiles(aiBase) {
  try {
    return core.targetFiles(aiBase);
  } catch {
    return {};
  }
}

function pathsOf(files, key) {
  const v = files[key];
  if (!v) return [];
  return (Array.isArray(v) ? v : [v]).filter(Boolean);
}

const state = await core.gatherState();
const aiBase = state.ai_base || "";
if (!aiBase) {
  console.error("未定位到宿主目录（ai_base 为空）。请先确认 DSH 安装路径。");
  process.exit(1);
}

const status = state.patch_status || {};
const files = resolveFiles(aiBase);
const drifted = core.ALL_PATCHES.filter((p) => {
  const st = status[p.id];
  if (onlyId !== null) return p.id === onlyId;
  return st && st !== "applied" && st !== "skipped" && st !== "na";
});

const summary = {
  host: state.host_version || "?",
  supported: state.host_supported !== false,
  applied: state.patches_applied,
  total: state.patches_total,
  drifted: drifted.length,
  reports: [],
};

for (const p of drifted) {
  const keys = Array.isArray(p.file) ? p.file : [p.file];
  const entry = { id: p.id, name: p.name, status: status[p.id] || "?", files: [] };
  for (const key of keys) {
    for (const fp of pathsOf(files, key)) {
      let text;
      try {
        text = fs.readFileSync(fp, "utf8");
      } catch {
        entry.files.push({ key, path: fp, error: "读取失败" });
        continue;
      }
      const reps = (p.replacements || []).map((r, i) => {
        const pat = String(r.pattern || "");
        if (pat.length < 15) return null;
        const needle = needleOf(pat);
        const hit = pat.startsWith("/") ? (() => {
          try { return new RegExp(pat.slice(1, pat.lastIndexOf("/")), pat.slice(pat.lastIndexOf("/") + 1)).test(text); } catch { return false; }
        })() : text.includes(pat);
        return {
          index: i,
          hit,
          needle: needle.slice(0, 100),
          nearest: hit ? [] : nearestLines(text, needle),
          diff: hit ? null : (() => {
            const pos = text.indexOf(needle.slice(0, 40));
            if (pos < 0) return null;
            return firstDiff(needle, text.slice(pos, pos + needle.length + 80));
          })(),
        };
      }).filter(Boolean);
      entry.files.push({
        key,
        path: fp,
        size: text.length,
        shim: (() => { try { return core.isReexportShim ? core.isReexportShim(fp) : false; } catch { return false; } })(),
        reps,
      });
    }
  }
  summary.reports.push(entry);
}

if (asJson) {
  console.log(JSON.stringify(summary, null, 2));
  process.exit(summary.drifted > 0 ? 2 : 0);
}

const color = process.stdout.isTTY;
const c = (s, code) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);

console.log(c(`宿主 ${summary.host} · 已适配 ${summary.supported ? "是" : "否"} · 补丁 ${summary.applied}/${summary.total}`, "1"));
if (summary.drifted === 0) {
  console.log(c("✓ 没有漂移补丁", "32"));
  process.exit(0);
}
console.log(c(`✗ ${summary.drifted} 条补丁漂移，需要对齐 pattern`, "33"));
console.log("");

for (const rep of summary.reports) {
  console.log(c(`#${rep.id} ${rep.name}  [${rep.status}]`, "36"));
  for (const f of rep.files) {
    if (f.error) {
      console.log(`    ${c("✗", "31")} [${f.key}] ${f.error}`);
      continue;
    }
    console.log(`    [${f.key}] ${f.path}`);
    if (f.shim) console.log(c("      ↑ 这是打包器 re-export 垫片，真代码在 shared-<hash>.js", "33"));
    for (const r of f.reps) {
      if (r.hit) {
        console.log(c(`      rep[${r.index}] ✓ 命中`, "32"));
        continue;
      }
      console.log(c(`      rep[${r.index}] ✗ 未命中`, "33"));
      console.log(`        探针: ${r.needle}`);
      if (r.diff) {
        console.log(`        首个差异 @${r.diff.at}`);
        console.log(`          pattern: ${r.diff.pattern}`);
        console.log(`          actual : ${r.diff.actual}`);
      }
      if (r.nearest.length) {
        console.log("        最接近的行：");
        for (const n of r.nearest) {
          console.log(`          L${n.line} (${(n.score * 100).toFixed(0)}%) ${n.text}`);
        }
      } else {
        console.log(c("        文件里找不到相似片段 —— 这段功能可能已被上游移走，考虑 obsoleteWhenAbsent", "35"));
      }
    }
  }
  console.log("");
}

console.log(c("修复提示：", "1"));
console.log("  · 文案变了 → 在 replacements 里追加一条新 pattern（保留旧的兼容老版本）");
console.log("  · 功能被移走 → 加 obsoleteWhenAbsent: [\"该功能专属符号\"]，判 na 而不是永久漂移");
console.log("  · 文件变垫片 → 目标键走 resolveShimTarget()，顺 import 找 shared-<hash>.js");
process.exit(2);
