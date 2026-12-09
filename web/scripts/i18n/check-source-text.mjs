// 防止新的中文字串不經翻譯就加進程式的棘輪（internal/HANDOFF-i18n-0.md 第 4.3 節）。npm run lint 會跑：只用 Node 內建的模組與已裝的 typescript。
// 用 TypeScript 的剖析器數每個檔案裡含中文的字串常值、樣板字串、JSX 文字（只有全形分隔符號的也算）；包在 Lingui macro 裡的不算，註解不算。
// 和 source-text-baseline.json（每個檔案的數量）比：任何檔案比基準多、或基準裡沒有的檔案出現中文就失敗；
// 比基準少也失敗：基準永遠貼著現況，才擋得住「清掉幾處、又加回幾處」。抽字串後用 --update 照實重寫，審查時看差異（只該變少）。
// 同一行或上一行的註解寫了「i18n-ignore：原因」的不算（資料、協定用的中文）；沒寫原因不算數。
// 另外不管基準：模組層級（不在任何函式裡）呼叫 t、plural、select 一律失敗，檔案載入時還不知道語系，會把原文凍結住。
// --list <路徑…>：只列那些檔案或資料夾裡還沒包的中文與模組層級的 macro，不比對基準（internal/HANDOFF-i18n-1.md）。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const BASELINE_FILE = 'scripts/i18n/source-text-baseline.json';
const HAN = /\p{Script=Han}/u;
// 只有全形分隔符號的字串（names.join('、')）：沒有漢字，但一樣是要翻的介面文字，該用 domain/listText.ts。
const SEPARATOR_ONLY = /^\s*[、；。／]+\s*$/u;

// 這些檔案與資料夾裡的中文不用翻譯：測試、語系檔、語系的名稱（要用那個語言自己的寫法）、元件展示頁（之後再決定）。
const EXCLUDED_PREFIXES = ['src/test/', 'src/locales/', 'src/features/design/'];
const EXCLUDED_FILES = new Set(['src/i18n/locales.ts']);

// Lingui 的 macro：函式與標籤（t`…`、t({ message })、t(i18n)`…`、plural(…)）和 JSX 元件。
const MACRO_FUNCTIONS = new Set(['t', 'msg', 'defineMessage', 'plural', 'select', 'selectOrdinal']);
const MACRO_COMPONENTS = new Set(['Trans', 'Plural', 'Select', 'SelectOrdinal']);
// JSX 的 macro 只認從這些模組匯入的：專案自己也有 Select 元件，只看名稱會把它底下的中文全部略過。
const MACRO_MODULES = new Set(['@lingui/react/macro', '@lingui/macro']);
// 呼叫的當下就翻譯的 macro（msg、defineMessage 只是定義，不算）。
const EAGER_MACROS = new Set(['t', 'plural', 'select', 'selectOrdinal']);
// 註解裡的「i18n-ignore：原因」或「i18n-ignore: 原因」；冒號後面要有字。
const IGNORE_MARKER = /\/[/*][^\n]*i18n-ignore\s*[：:]\s*[^\s*/]/;

/** 要不要檢查這個檔案（路徑以 web/ 為根、用 /）。 */
export function isCheckedFile(path) {
  if (!/\.(ts|tsx)$/.test(path) || path.endsWith('.d.ts') || /\.test\.(ts|tsx)$/.test(path)) return false;
  if (!path.startsWith('src/')) return false;
  if (EXCLUDED_FILES.has(path)) return false;
  return !EXCLUDED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function calleeName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  // t(i18n)`…`、t.plural(…) 這類：看最左邊的名稱。
  if (ts.isCallExpression(expression)) return calleeName(expression.expression);
  if (ts.isPropertyAccessExpression(expression)) return calleeName(expression.expression);
  return null;
}

/** 這個檔案裡指到 Lingui JSX macro 的本地名稱（含 import { Trans as T } 這種改名）。 */
function macroComponentsOf(file) {
  const names = new Set();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    if (!MACRO_MODULES.has(statement.moduleSpecifier.text)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      const imported = (element.propertyName ?? element.name).text;
      if (MACRO_COMPONENTS.has(imported)) names.add(element.name.text);
    }
  }
  return names;
}

function isMacroNode(node, macroComponents) {
  if (ts.isTaggedTemplateExpression(node)) return MACRO_FUNCTIONS.has(calleeName(node.tag) ?? '');
  if (ts.isCallExpression(node)) return MACRO_FUNCTIONS.has(calleeName(node.expression) ?? '');
  if (ts.isJsxElement(node)) return macroComponents.has(node.openingElement.tagName.getText());
  if (ts.isJsxSelfClosingElement(node)) return macroComponents.has(node.tagName.getText());
  return false;
}

/** 這個節點本身（不含子節點）是不是一處含中文的文字，是的話回傳那段文字。 */
function textOf(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join('');
  if (ts.isJsxText(node)) return node.text;
  return null;
}

function parse(path, source) {
  const kind = path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
}

function lineOf(file, node) {
  return file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
}

/** 寫了 i18n-ignore（含原因）的行號：這一行與下一行的中文不算。 */
function ignoredLines(source) {
  const lines = new Set();
  source.split('\n').forEach((text, index) => {
    if (IGNORE_MARKER.test(text)) {
      lines.add(index + 1);
      lines.add(index + 2);
    }
  });
  return lines;
}

/** 回傳這個檔案裡每一處含中文的文字：{ line, text }，不含 macro 裡的、註解與 i18n-ignore 的。 */
export function findChineseText(path, source) {
  const file = parse(path, source);
  const ignored = ignoredLines(source);
  const macroComponents = macroComponentsOf(file);
  const found = [];
  const visit = (node) => {
    if (isMacroNode(node, macroComponents)) return;
    const text = textOf(node);
    if (text !== null && (HAN.test(text) || SEPARATOR_ONLY.test(text)) && !ignored.has(lineOf(file, node))) {
      found.push({ line: lineOf(file, node), text: text.trim() });
      // 樣板字串的 ${…} 裡面還可能有別的字串，繼續往下走。
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function isEagerMacro(node) {
  if (ts.isTaggedTemplateExpression(node)) return EAGER_MACROS.has(calleeName(node.tag) ?? '');
  if (ts.isCallExpression(node)) return EAGER_MACROS.has(calleeName(node.expression) ?? '');
  return false;
}

/** 不在任何函式（含方法、getter、箭頭函式）裡呼叫的 t、plural、select：{ line, text }。 */
export function findModuleLevelMacros(path, source) {
  const file = parse(path, source);
  const found = [];
  const visit = (node, insideFunction) => {
    if (!insideFunction && isEagerMacro(node)) {
      found.push({ line: lineOf(file, node), text: node.getText(file).slice(0, 40) });
      return;
    }
    const inside = insideFunction || ts.isFunctionLike(node);
    ts.forEachChild(node, (child) => {
      visit(child, inside);
    });
  };
  visit(file, false);
  return found;
}

function listFiles(root, directory) {
  let entries;
  try {
    entries = readdirSync(join(root, directory), { recursive: true });
  } catch {
    return [];
  }
  return entries.map((entry) => join(directory, String(entry)).split(sep).join('/')).filter((path) => !path.split('/').includes('node_modules'));
}

function checkedFiles(root) {
  return listFiles(root, 'src').filter(isCheckedFile).toSorted();
}

/** --list：paths（檔案或資料夾，以 web/ 為根）底下還沒包的中文與模組層級的 macro，依檔案與行號排序。 */
export function listRemaining(root, paths) {
  const prefixes = paths.map((path) => path.replace(/\/+$/, ''));
  const selected = checkedFiles(root).filter((file) => prefixes.some((prefix) => file === prefix || file.startsWith(`${prefix}/`)));
  return selected.flatMap((file) => {
    const source = readFileSync(join(root, file), 'utf8');
    const texts = findChineseText(file, source).map(({ line, text }) => ({ file, line, text, kind: 'text' }));
    const eager = findModuleLevelMacros(file, source).map(({ line, text }) => ({ file, line, text, kind: 'module-level' }));
    return [...texts, ...eager].toSorted((a, b) => a.line - b.line);
  });
}

/** 整個專案裡模組層級的 t、plural、select：{ file, line, text }。 */
function moduleLevelProject(root) {
  return checkedFiles(root).flatMap((file) =>
    findModuleLevelMacros(file, readFileSync(join(root, file), 'utf8')).map(({ line, text }) => ({ file, line, text })),
  );
}

/** 掃過 root（web/）底下的 src：每個含中文的檔案 → 處數。 */
export function countProject(root) {
  const counts = new Map();
  for (const path of checkedFiles(root)) {
    const found = findChineseText(path, readFileSync(join(root, path), 'utf8'));
    if (found.length > 0) counts.set(path, found.length);
  }
  return counts;
}

/** excess：比基準多的（含基準裡沒有的檔案）；reduced：比基準少的，提醒用 --update 收緊。 */
export function compareWithBaseline(counts, baseline) {
  const excess = [];
  for (const [file, count] of counts) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) excess.push({ file, count, allowed });
  }
  const reduced = Object.keys(baseline).filter((file) => (counts.get(file) ?? 0) < (baseline[file] ?? 0));
  return { excess, reduced };
}

function readBaseline(root) {
  try {
    return JSON.parse(readFileSync(join(root, BASELINE_FILE), 'utf8'));
  } catch {
    return {};
  }
}

function baselineText(counts) {
  return `${JSON.stringify(Object.fromEntries(counts), null, 2)}\n`;
}

function sumOf(counts) {
  return [...counts.values()].reduce((total, count) => total + count, 0);
}

function reportExcess(root, excess) {
  const lines = excess.flatMap(({ file, count, allowed }) => {
    const found = findChineseText(file, readFileSync(join(root, file), 'utf8'));
    return [`${file}：${String(count)} 處中文，基準是 ${String(allowed)}`, ...found.map((item) => `  ${file}:${String(item.line)} ${item.text.slice(0, 40)}`)];
  });
  process.stderr.write(
    `${lines.join('\n')}\n新的中文字串要用 Lingui 的 macro（t、msg、<Trans>）包起來並補上翻譯（internal/HANDOFF-i18n-0.md）。\n`,
  );
}

/**
 * 掃描並和基準比對：status 是 ok、excess（有檔案比基準多）、misused（有模組層級的 t）或 reduced（有檔案比基準少，基準要收緊）。
 * 前兩種同時發生時 status 是 excess，moduleLevel 照樣列出。
 */
export function evaluateProject(root) {
  const counts = countProject(root);
  const { excess, reduced } = compareWithBaseline(counts, readBaseline(root));
  const moduleLevel = moduleLevelProject(root);
  const status = excess.length > 0 ? 'excess' : moduleLevel.length > 0 ? 'misused' : reduced.length > 0 ? 'reduced' : 'ok';
  return { status, counts, excess, reduced, moduleLevel };
}

function reportModuleLevel(moduleLevel) {
  const lines = moduleLevel.map(({ file, line, text }) => `${file}:${String(line)} ${text}`);
  process.stderr.write(
    `${lines.join('\n')}\n以上在模組層級呼叫 t、plural 或 select：檔案載入時還不知道語系，會把原文凍結住。改用 msg（用到時 i18n._），或移進函式與元件。\n`,
  );
}

function printList(root, paths) {
  const remaining = listRemaining(root, paths);
  for (const { file, line, text, kind } of remaining) {
    const label = kind === 'module-level' ? '［模組層級的 macro］' : '';
    process.stdout.write(`${file}:${String(line)} ${label}${text.slice(0, 60)}\n`);
  }
  process.stdout.write(`共 ${String(remaining.length)} 處。\n`);
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  if (process.argv.includes('--update')) {
    const counts = countProject(root);
    writeFileSync(join(root, BASELINE_FILE), baselineText(counts));
    process.stdout.write(`已重寫基準：${String(counts.size)} 個檔案、${String(sumOf(counts))} 處中文。\n`);
    return;
  }
  const listAt = process.argv.indexOf('--list');
  if (listAt !== -1) {
    printList(root, process.argv.slice(listAt + 1));
    return;
  }
  const { status, counts, excess, reduced, moduleLevel } = evaluateProject(root);
  if (moduleLevel.length > 0) reportModuleLevel(moduleLevel);
  if (status === 'excess') {
    reportExcess(root, excess);
    process.exitCode = 1;
    return;
  }
  if (status === 'misused') {
    process.exitCode = 1;
    return;
  }
  if (status === 'reduced') {
    process.stderr.write(
      `${reduced.join('\n')}\n以上的檔案中文比基準少：請跑 node scripts/i18n/check-source-text.mjs --update 把基準收緊並一起提交。\n`,
    );
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`未翻譯的中文字串檢查通過：${String(counts.size)} 個檔案、${String(sumOf(counts))} 處。\n`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
