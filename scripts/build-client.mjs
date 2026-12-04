/**
 * 把 lib/redteam/client.js 抽成可嵌入的工厂片段，
 * 写进 client.js 里的 DSH_PURGE_DRILL 标记之间。
 *
 * 用法：node scripts/build-client.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const drillSrc = join(root, "lib", "redteam", "client.js");
const clientPath = join(root, "client.js");

const BEGIN = "/* __DSH_PURGE_DRILL_BEGIN__ */";
const END = "/* __DSH_PURGE_DRILL_END__ */";

let raw = readFileSync(drillSrc, "utf8").replace(/\r\n/g, "\n");
const startMark = "factory: (require) => {";
const start = raw.indexOf(startMark);
if (start < 0) throw new Error("cannot find ModuleLoader factory in drill client");
const endMark = "\n    return module.exports\n  },\n})";
const end = raw.lastIndexOf(endMark);
if (end < 0) throw new Error("cannot find factory end in drill client");
let body = raw.slice(start + startMark.length, end);

// 去掉末尾 exports（return 已在 endMark 外）
body = body
	.replace(/\n\s*exports\.apply\s*=\s*apply\s*\n/, "\n")
	.replace(/\n\s*exports\.inject\s*=\s*inject\s*\n/, "\n");

// 替换 apply(ctx)：不再自己注册槽位，只导出 Panel / CSS / 状态
const applyAt = body.lastIndexOf("function apply(ctx) {");
if (applyAt < 0) throw new Error("apply(ctx) not found in drill client");
// apply() 本体没有嵌套函数花括号冲突到 CSS（CSS 在前面），用括号深度即可
let d = 0;
let j = body.indexOf("{", applyAt);
for (; j < body.length; j += 1) {
	const ch = body[j];
	if (ch === "{") d += 1;
	else if (ch === "}") {
		d -= 1;
		if (d === 0) {
			j += 1;
			break;
		}
	}
}
const applyParts = `function applyDrillParts() {
      return { CSS: CSS, Panel: Panel, KnowledgeTab: KnowledgeTab, setUI: setUI, useUI: useUI, isFullWindow: isFullWindow, setDockWidth: setDockWidth };
    }
`;
body = body.slice(0, applyAt) + applyParts + body.slice(j);

/* ── split 模式：把演练台拆成独立文件，主 bundle 只留懒加载壳 ──────────
   动机：主 client.js 513KB 里演练台占 335KB，宿主串行加载时全量 parse 拖慢首屏。
   拆出去后首屏只解析 ~180KB，演练台在第一次打开时才 import。
   传 --split 时额外产出 lib/redteam/drill-bundle.js（ESM，导出 createDrill(require)）。 */
const splitMode = process.argv.includes("--split");

const fragment = splitMode
  ? `${BEGIN}
		/* 演练台已拆分为独立文件（lib/redteam/drill-bundle.js），首次打开时才 import。
		   加载失败不回退内联（内联会让主包重新变大），改为在面板里提示重试。 */
		let __dshPurgeDrill = null;
		let __dshPurgeDrillPromise = null;
		function loadDrillParts() {
			if (__dshPurgeDrill) return Promise.resolve(__dshPurgeDrill);
			if (__dshPurgeDrillPromise) return __dshPurgeDrillPromise;
			__dshPurgeDrillPromise = import("/dsh-purge/drill.js")
				.then((mod) => {
					__dshPurgeDrill = mod.createDrill(require);
					return __dshPurgeDrill;
				})
				.catch((e) => {
					__dshPurgeDrillPromise = null;
					try { console.warn("[dsh-purge] drill bundle load failed:", e); } catch { /* ignore */ }
					return null;
				});
			return __dshPurgeDrillPromise;
		}
${END}`
  : `${BEGIN}
		// 内嵌演练台（源码在 lib/redteam，已并进本插件）
		const __dshPurgeDrill = (() => {
			var module = { exports: {} };
			var exports = module.exports;
${body}
			return applyDrillParts();
		})();
${END}`;

if (splitMode) {
	const bundle = `/* 演练台独立 bundle（由 scripts/build-client.mjs --split 生成，勿手改） */
export function createDrill(require) {
	var module = { exports: {} };
	var exports = module.exports;
${body}
	return applyDrillParts();
}
`;
	writeFileSync(join(root, "lib", "redteam", "drill-bundle.js"), bundle);
	console.log("wrote lib/redteam/drill-bundle.js (" + Buffer.byteLength(bundle) + " bytes)");
}

let client = readFileSync(clientPath, "utf8");
if (!client.includes(BEGIN) || !client.includes(END)) {
	throw new Error("client.js missing drill markers; run patch-client-dock.mjs first");
}
const beginAt = client.indexOf(BEGIN);
const endAt = client.indexOf(END);
if (beginAt < 0 || endAt < 0 || endAt < beginAt) throw new Error("drill markers out of order");
client = client.slice(0, beginAt) + fragment + client.slice(endAt + END.length);
writeFileSync(clientPath, client);
console.log("embedded drill client into client.js (" + Buffer.byteLength(fragment) + " bytes fragment)");
