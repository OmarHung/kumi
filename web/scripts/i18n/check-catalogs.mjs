// 語系檔的檢查（internal/HANDOFF-i18n-0.md 第 4.3 節）。npm run lint 會跑。
// 每一份非原文的語系檔（擬語系除外）每一句都有翻譯、沒有 fuzzy、佔位符與原文一致；
// 所有語系檔和程式同步：程式裡的每一句都在語系檔裡、語系檔裡沒有程式已經不用的。
// 「程式裡有哪些句子」用 Lingui 的 API 在記憶體裡抽，不寫任何檔案（寫檔是 npm run i18n:extract 的事）。
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MISSING_FROM_FILE = '程式裡有這一句，語系檔沒有（跑 npm run i18n:extract）';
const UNUSED_IN_FILE = '語系檔有這一句，程式已經不用了（跑 npm run i18n:extract）';
const NO_PLACEHOLDER = '（無）';
const HASH_IN_BRANCH = '分支裡用了 #：傳進來的數量常是格式化過的字串，# 會再格式化一次變成 NaN，改寫成 {變數}';
const ARGUMENT_KINDS_WITH_BRANCHES = new Set(['plural', 'select', 'selectordinal']);
// 這些語系的文字不會有漢字：有就是把原文貼了上去（日文、簡中本來就用漢字，不適用）。
const LOCALES_WITHOUT_HAN = new Set(['en', 'fr', 'de', 'es', 'ko']);
const HAN = /\p{Script=Han}/u;
const TAG = /<\/?\d+\s*\/?>/g;
const POSITIONAL = /^\d+$/;

/**
 * ICU 訊息裡的佔位符集合：引數名稱（含 plural、select 每個分支裡的）加上 <0>、</0>、<1/> 這種標籤。
 * # 不算；單引號括起來的 { 與 } 是文字。分支的數量與關鍵字（one、other）不看，各語系的複數分支本來就不同。
 */
export function placeholdersOf(message) {
  const found = new Set();
  for (const tag of message.matchAll(TAG)) found.add(tag[0].replaceAll(/\s+/g, ''));
  collectArguments(message, found);
  return found;
}

/** 分支（plural、select 的 {…}）裡有沒有沒跳脫的 #。 */
function hasHashInBranch(message) {
  return collectArguments(message, new Set()).hasHashInBranch;
}

function collectArguments(message, found) {
  let index = 0;
  let hasHashInBranch = false;
  const readUntil = (stops) => {
    const start = index;
    while (index < message.length && !stops.includes(message[index])) index += 1;
    return message.slice(start, index).trim();
  };
  const skipQuoted = () => {
    // ICU 的跳脫：'{、'}、'# 開始一段文字，到下一個單引號結束；其他的單引號只是撇號。
    if (message[index] !== "'" || !'{}#'.includes(message[index + 1] ?? '')) return false;
    const end = message.indexOf("'", index + 1);
    index = end === -1 ? message.length : end + 1;
    return true;
  };
  const readArgument = () => {
    index += 1; // {
    const name = readUntil([',', '}']);
    if (name !== '') found.add(name);
    if (message[index] === ',') {
      index += 1;
      const kind = readUntil([',', '}']).toLowerCase();
      if (message[index] === ',') index += 1;
      if (ARGUMENT_KINDS_WITH_BRANCHES.has(kind)) readBranches();
      else readUntilClosingBrace();
    }
    if (message[index] === '}') index += 1;
  };
  const readUntilClosingBrace = () => {
    let depth = 0;
    while (index < message.length) {
      if (message[index] === '{') depth += 1;
      else if (message[index] === '}') {
        if (depth === 0) return;
        depth -= 1;
      }
      index += 1;
    }
  };
  const readBranches = () => {
    while (index < message.length && message[index] !== '}') {
      readUntil(['{', '}']); // 分支的關鍵字（one、other、=0、offset:1）
      if (message[index] !== '{') return;
      index += 1;
      readBody(true);
      if (message[index] === '}') index += 1;
    }
  };
  const readBody = (isBranch) => {
    while (index < message.length && message[index] !== '}') {
      if (skipQuoted()) continue;
      if (message[index] === '{') readArgument();
      else {
        if (isBranch && message[index] === '#') hasHashInBranch = true;
        index += 1;
      }
    }
  };
  readBody(false);
  return { hasHashInBranch };
}

function describeSet(set) {
  return set.size === 0 ? NO_PLACEHOLDER : [...set].map((item) => (item.startsWith('<') ? item : `{${item}}`)).join('、');
}

function sameSet(a, b) {
  return a.size === b.size && [...a].every((item) => b.has(item));
}

/** 一句翻譯本身的問題（沒翻、該語言不該有漢字、分支裡用了 #、佔位符與標籤不一致）；沒問題回 null。分批匯入（catalog-batch.mjs）也用這一份。 */
export function translationProblem(locale, message, translation) {
  if (translation.trim() === '') return '沒有翻譯';
  if (LOCALES_WITHOUT_HAN.has(locale) && HAN.test(translation)) return '翻譯裡有漢字（可能是貼上原文）';
  // 複數分支裡的 # 會把值當數字再格式化一次，傳進來的是 formatNumber 之後的字串（「1,234」）時變成 NaN；
  // select 的分支裡則原樣印出 #。原文是中文、沒有複數，只有譯文會寫出這種東西。
  if (hasHashInBranch(translation)) return HASH_IN_BRANCH;
  const expected = placeholdersOf(message);
  const actual = placeholdersOf(translation);
  if (sameSet(expected, actual)) return null;
  return `佔位符不一致：原文有 ${describeSet(expected)}，翻譯有 ${describeSet(actual)}`;
}

function checkTranslation(locale, id, entry) {
  const message = entry.message ?? id;
  if ((entry.extra?.flags ?? []).includes('fuzzy')) return [{ locale, id, message, reason: '標了 fuzzy（要有人確認翻譯）' }];
  const problem = translationProblem(locale, message, entry.translation ?? '');
  return problem === null ? [] : [{ locale, id, message, reason: problem }];
}

/** 原文裡的位置佔位符（{0}）：Lingui 遇到 ${item.key} 這種運算式會這樣命名，譯者看不出是什麼。只看原文，報一次。 */
function checkPositionalPlaceholders(sourceLocale, extractedIds, extractedMessages) {
  return [...extractedIds].flatMap((id) => {
    const message = extractedMessages.get(id);
    const positional = message === undefined ? undefined : [...placeholdersOf(message)].find((name) => POSITIONAL.test(name));
    if (positional === undefined) return [];
    return [{ locale: sourceLocale, id, message, reason: `原文用了位置佔位符 {${positional}}：取成區域變數或用 ph({ 名稱: … })` }];
  });
}

function checkSync(locale, ids, catalog, messages) {
  const present = Object.entries(catalog).filter(([, entry]) => entry.obsolete !== true);
  const presentIds = new Set(present.map(([id]) => id));
  const missing = [...ids].filter((id) => !presentIds.has(id)).map((id) => ({ locale, id, message: messages.get(id), reason: MISSING_FROM_FILE }));
  const unused = Object.entries(catalog)
    .filter(([id]) => !ids.has(id))
    .map(([id, entry]) => ({ locale, id, message: entry.message, reason: UNUSED_IN_FILE }));
  return [...missing, ...unused];
}

/** Lingui 6 的 getConfig 把 pseudoLocale 正規化成 [{ locale, options }]；舊形狀是字串。兩種都認。 */
function pseudoLocaleCodes(pseudoLocale) {
  const list = Array.isArray(pseudoLocale) ? pseudoLocale : [pseudoLocale];
  return new Set(list.map((item) => (typeof item === 'object' && item !== null ? item.locale : item)).filter((code) => typeof code === 'string'));
}

/**
 * 回傳所有問題：{ locale, id, message, reason }。
 * extractedIds：程式裡抽出來的每一句的編號；extractedMessages（選用）：編號 → 原文，報告時用；catalogs：語系 → 讀進來的語系檔（編號 → 條目）。
 */
export function checkCatalogs({ extractedIds, extractedMessages = new Map(), catalogs, sourceLocale, pseudoLocale }) {
  const pseudoLocales = pseudoLocaleCodes(pseudoLocale);
  const positional = checkPositionalPlaceholders(sourceLocale, extractedIds, extractedMessages);
  const perLocale = Object.entries(catalogs).flatMap(([locale, catalog]) => {
    const issues = checkSync(locale, extractedIds, catalog, extractedMessages);
    if (locale === sourceLocale || pseudoLocales.has(locale)) return issues;
    const translated = Object.entries(catalog)
      .filter(([id, entry]) => entry.obsolete !== true && extractedIds.has(id))
      .flatMap(([id, entry]) => checkTranslation(locale, id, entry));
    return [...issues, ...translated];
  });
  return [...positional, ...perLocale];
}

export function formatIssue({ locale, id, message, reason }) {
  const text = message === undefined ? '' : `「${message.length > 40 ? `${message.slice(0, 40)}…` : message}」`;
  return `${locale} ${id}${text}：${reason}`;
}

async function loadFromProject(root) {
  // 重的相依到用的時候才載入：單元測試只用上面的純函式。
  const { getConfig } = await import('@lingui/conf');
  const { getCatalogs } = await import('@lingui/cli/api');
  const config = getConfig({ configPath: join(root, 'lingui.config.ts'), cwd: root });
  const extractedMessages = new Map();
  const catalogs = {};
  for (const catalog of await getCatalogs(config)) {
    // Lingui 抽取失敗時回 undefined（錯誤已印在上面）；當成沒有句子會讓「語系檔都多餘」或乾脆過關，所以直接失敗。
    const collected = await catalog.collect();
    if (collected === undefined) throw new Error('從程式抽取字串失敗（原因在上面）。');
    for (const [id, entry] of Object.entries(collected)) extractedMessages.set(id, entry.message);
    for (const [locale, messages] of Object.entries(await catalog.readAll())) catalogs[locale] = { ...catalogs[locale], ...messages };
  }
  return { extractedIds: new Set(extractedMessages.keys()), extractedMessages, catalogs, sourceLocale: config.sourceLocale, pseudoLocale: config.pseudoLocale };
}

async function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  let input;
  try {
    input = await loadFromProject(root);
  } catch (error) {
    process.stderr.write(`語系檔檢查：${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
    return;
  }
  const issues = checkCatalogs(input);
  if (issues.length === 0) {
    process.stdout.write(`語系檔檢查通過：${String(input.extractedIds.size)} 句、${String(Object.keys(input.catalogs).length)} 份語系檔。\n`);
    return;
  }
  process.stderr.write(`${issues.map(formatIssue).join('\n')}\n語系檔檢查：${String(issues.length)} 個問題。\n`);
  process.exitCode = 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
  // Lingui 的抽取可能留著工作執行緒，檢查做完就結束。
  process.exit(process.exitCode ?? 0);
}
