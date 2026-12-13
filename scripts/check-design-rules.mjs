#!/usr/bin/env node
// 디자인 고정 규칙 자동 검사 (docs/design/DESIGN_SYSTEM.md 8절, 2026-12-07 대표 결정).
// 톱니바퀴 방식: 파일마다 위반 개수를 기준선(docs/design/design-baseline.json)과 비교해
// 늘어나면 실패한다. 기존 위반은 디자인 정리(D3)에서 줄이고, 줄었으면 --update로 기준선을 낮춘다.
//   node scripts/check-design-rules.mjs            검사
//   node scripts/check-design-rules.mjs --update   기준선을 지금 개수로(줄어든 것만 반영 권장)
//   node scripts/check-design-rules.mjs --summary  항목별 합계만 출력
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = ["app", "components"];
const BASELINE_PATH = join(ROOT, "docs/design/design-baseline.json");

// 인쇄 A4 문서는 인쇄 규칙을 따른다(DESIGN_SYSTEM 2절 예외).
const EXEMPT = [/pricing-document-preview/, /print/i];

// 문서에 적힌 예외만(DESIGN_SYSTEM 1-1): MAJU 관리자 보라는 로고·왼쪽 메뉴 안에서만.
const ALLOW = {
  "banned-color": [/^components\/brand\//, /^components\/app-sidebar\.tsx$/]
};

export const RULES = {
  "small-text": {
    label: "12px 미만 임의 글자 크기(text-[11px] 등)",
    pattern: /\btext-\[(\d+(?:\.\d+)?)px\]/g,
    accept: (match) => Number(match[1]) < 12
  },
  "hex-color": {
    label: "직접 쓴 색 코드(#xxxxxx) — CSS 변수·tailwind 이름·lib/design/colors.ts만",
    pattern: /(?<![\w&/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b(?![\w-])/g
  },
  "banned-color": {
    label: "쓰지 않는 색 계열(gray·zinc·neutral·stone·blue·sky·indigo·violet·purple·pink·lime·cyan·red·fuchsia)",
    pattern: /\b(?:bg|text|border|ring|from|via|to|fill|stroke|outline|divide|decoration|accent|caret|shadow)-(?:gray|zinc|neutral|stone|blue|sky|indigo|violet|purple|pink|lime|cyan|red|fuchsia)-\d{2,3}\b/g
  },
  "large-radius": {
    label: "모서리 rounded-xl·2xl·3xl·임의값 rounded-[14px] 등(쓰는 것은 md·lg·full 3가지)",
    pattern: /\brounded(?:-[trblse]{1,2})?-(?:xl|2xl|3xl|\[[^\]]+\])/g
  },
  "raw-button": {
    label: "직접 만든 <button> — 공용 Button 사용",
    // maju-button-primary·secondary·blue CSS 클래스는 공용 Button과 같은 모양(옛 코드 형태)이라 세지 않는다.
    pattern: /<button\b(?!(?:[^>]|=>)*?\bmaju-button-(?:primary|secondary|blue)\b)/g
  },
  "raw-table": {
    label: "직접 만든 <table> — 목록은 CommonDataTable",
    pattern: /<table\b/g,
    // 설명을 붙인 바로 다음 JSX 표만 제외한다.
    accept: (match) => !/\{\/\* design-exception: document-table [^\s\r\n][^\r\n]* \*\/\}[ \t]*\r?\n[ \t]*$/.test(match.input.slice(0, match.index))
  }
};

function walk(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) walk(full, out);
    else if (name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

export function countViolations(source) {
  const counts = {};
  for (const [key, rule] of Object.entries(RULES)) {
    let n = 0;
    for (const match of source.matchAll(rule.pattern)) {
      if (!rule.accept || rule.accept(match)) n += 1;
    }
    if (n > 0) counts[key] = n;
  }
  return counts;
}

function isUiPrimitive(path) {
  // 공용 부품 자체는 <button>·<table>을 만들 수밖에 없다.
  return path.startsWith(`components${sep}ui${sep}`) || path === `components${sep}common-data-table.tsx` || path === `components${sep}sortable-th.tsx`;
}

function scan() {
  const result = {};
  for (const dir of SCAN_DIRS) {
    for (const file of walk(join(ROOT, dir), [])) {
      const rel = relative(ROOT, file);
      if (EXEMPT.some((re) => re.test(rel))) continue;
      const counts = countViolations(readFileSync(file, "utf8"));
      const relPosix = rel.split(sep).join("/");
      for (const [key, patterns] of Object.entries(ALLOW)) if (patterns.some((re) => re.test(relPosix))) delete counts[key];
      if (isUiPrimitive(rel)) {
        delete counts["raw-button"];
        delete counts["raw-table"];
      }
      if (Object.keys(counts).length) result[rel.split(sep).join("/")] = counts;
    }
  }
  return result;
}

function totals(map) {
  const sum = {};
  for (const counts of Object.values(map)) for (const [k, v] of Object.entries(counts)) sum[k] = (sum[k] ?? 0) + v;
  return sum;
}

function main() {
  const args = new Set(process.argv.slice(2));
  const current = scan();

  if (args.has("--update")) {
    const sorted = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(BASELINE_PATH, `${JSON.stringify({ updatedAt: new Date().toISOString().slice(0, 10), totals: totals(current), files: sorted }, null, 2)}\n`);
    console.log("디자인 기준선 갱신:", totals(current));
    return;
  }

  let baseline = { files: {} };
  try {
    baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  } catch {
    console.error(`기준선 파일이 없습니다: ${relative(ROOT, BASELINE_PATH)} — --update로 만드세요.`);
    process.exit(1);
  }

  if (args.has("--summary")) {
    console.log("지금:", totals(current));
    console.log("기준선:", baseline.totals);
    return;
  }

  const failures = [];
  const improved = [];
  const files = new Set([...Object.keys(current), ...Object.keys(baseline.files)]);
  for (const file of [...files].sort()) {
    const now = current[file] ?? {};
    const before = baseline.files[file] ?? {};
    for (const key of Object.keys(RULES)) {
      const a = before[key] ?? 0;
      const b = now[key] ?? 0;
      if (b > a) failures.push(`  ${file}: ${RULES[key].label} ${a} → ${b}`);
      else if (b < a) improved.push(file);
    }
  }

  if (failures.length) {
    console.error("디자인 규칙 위반이 늘었습니다 (docs/design/DESIGN_SYSTEM.md):");
    console.error(failures.join("\n"));
    console.error("\n공용 부품(components/ui/*·CommonDataTable)과 문서 값만 쓰세요. 꼭 필요한 새 모양은 공용 부품에 추가하는 PR을 따로 내세요.");
    process.exit(1);
  }
  const uniqueImproved = new Set(improved).size;
  console.log(`디자인 규칙 검사 통과 (${Object.keys(current).length}개 파일에 기존 위반 남음${uniqueImproved ? ` · ${uniqueImproved}개 파일 줄어듦 — --update로 기준선을 낮추세요` : ""})`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
