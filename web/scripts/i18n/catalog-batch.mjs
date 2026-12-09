// 分批翻譯語系檔（internal/HANDOFF-i18n-1.md 第 6 節）：把還沒翻的句子匯出成 JSON，翻好之後匯回 PO。
// 一次幾百句，翻譯的人（或模型）不用直接改 PO；匯回時逐句檢查佔位符與標籤，不對的不寫、列出來。
//   node scripts/i18n/catalog-batch.mjs status
//   node scripts/i18n/catalog-batch.mjs export --locale ja [--limit 300] [--all] [--out 檔案]
//   node scripts/i18n/catalog-batch.mjs import --locale ja 檔案
//   node scripts/i18n/catalog-batch.mjs check --locale ja 檔案（只檢查不寫：同一種語言分給幾個人同時翻時，各自檢查、最後才一份一份 import）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { translationProblem } from './check-catalogs.mjs';

const SOURCE_LOCALE = 'zh-Hant';
const PSEUDO_LOCALE = 'pseudo';

function isLive(entry) {
  return entry.obsolete !== true;
}

function filesOf(entry) {
  return [...new Set((entry.origin ?? []).map(([file]) => file))];
}

function firstFile(entry) {
  return filesOf(entry)[0] ?? '';
}

/** 要翻的句子：沒過時的、還沒翻的（all 時全部），依第一個出現的檔案排序，讓同一頁的字排在一起。 */
export function pendingEntries(catalog, { all = false } = {}) {
  return Object.entries(catalog)
    .filter(([, entry]) => isLive(entry) && (all || (entry.translation ?? '').trim() === ''))
    .toSorted(([idA, a], [idB, b]) => firstFile(a).localeCompare(firstFile(b)) || idA.localeCompare(idB))
    .map(([id, entry]) => ({
      id,
      source: entry.message ?? id,
      ...(entry.context === undefined ? {} : { context: entry.context }),
      ...((entry.comments ?? []).length === 0 ? {} : { comment: entry.comments.join('\n') }),
      files: filesOf(entry),
      translation: entry.translation ?? '',
    }));
}

/** 把翻好的寫進一份新的語系檔（不改原本的）：回傳 { catalog, applied, issues }。空的翻譯略過。 */
export function applyTranslations(catalog, records, locale) {
  const next = { ...catalog };
  const issues = [];
  let applied = 0;
  for (const { id, translation } of records) {
    if (typeof translation !== 'string' || translation.trim() === '') continue;
    const entry = catalog[id];
    if (entry === undefined || !isLive(entry)) {
      issues.push({ id, reason: '語系檔裡沒有這個編號（可能已經不用了，重新匯出）' });
      continue;
    }
    const problem = translationProblem(locale, entry.message ?? id, translation);
    if (problem !== null) {
      issues.push({ id, reason: problem });
      continue;
    }
    next[id] = { ...entry, translation };
    applied += 1;
  }
  return { catalog: next, applied, issues };
}

/** 只檢查不寫：{ ready, untranslated, issues }。ready 是 import 時會寫進去的句數。 */
export function reviewTranslations(catalog, records, locale) {
  const { applied, issues } = applyTranslations(catalog, records, locale);
  const untranslated = records.filter(({ translation }) => typeof translation !== 'string' || translation.trim() === '').map(({ id }) => id);
  return { ready: applied, untranslated, issues };
}

function argumentOf(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

async function poFormatter() {
  const { formatter } = await import('@lingui/format-po');
  return formatter({ lineNumbers: false });
}

function catalogPath(root, locale) {
  return join(root, 'src', 'locales', locale, 'messages.po');
}

async function readCatalog(root, locale) {
  const text = readFileSync(catalogPath(root, locale), 'utf8');
  const catalog = await (await poFormatter()).parse(text, { locale, sourceLocale: SOURCE_LOCALE, filename: catalogPath(root, locale) });
  return { text, catalog };
}

function requireTranslatableLocale(locale) {
  if (locale === undefined) throw new Error('要給 --locale。');
  if (locale === SOURCE_LOCALE || locale === PSEUDO_LOCALE) throw new Error(`${locale} 不用翻譯。`);
  return locale;
}

async function translatableLocales() {
  const { LOCALES } = await import('../../src/i18n/locales.ts');
  return LOCALES.map(({ code }) => code).filter((code) => code !== SOURCE_LOCALE);
}

async function status(root) {
  for (const locale of await translatableLocales()) {
    const { catalog } = await readCatalog(root, locale);
    const live = Object.values(catalog).filter(isLive).length;
    const missing = pendingEntries(catalog).length;
    process.stdout.write(`${locale}：${String(live)} 句，還沒翻 ${String(missing)} 句\n`);
  }
}

async function exportBatch(root, args) {
  const locale = requireTranslatableLocale(argumentOf(args, '--locale'));
  const limit = Number(argumentOf(args, '--limit') ?? Number.POSITIVE_INFINITY);
  const { catalog } = await readCatalog(root, locale);
  const batch = pendingEntries(catalog, { all: args.includes('--all') }).slice(0, limit);
  const text = `${JSON.stringify(batch, null, 2)}\n`;
  const out = argumentOf(args, '--out');
  if (out === undefined) process.stdout.write(text);
  else writeFileSync(out, text);
  process.stderr.write(`匯出 ${String(batch.length)} 句（${locale}）。\n`);
}

function readRecords(args) {
  const file = args.filter((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--locale').at(-1);
  if (file === undefined) throw new Error('要給翻好的 JSON 檔。');
  const records = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(records)) throw new Error('JSON 要是陣列（export 匯出的形狀）。');
  return records;
}

async function importBatch(root, args) {
  const locale = requireTranslatableLocale(argumentOf(args, '--locale'));
  const records = readRecords(args);
  const { text, catalog } = await readCatalog(root, locale);
  const { catalog: next, applied, issues } = applyTranslations(catalog, records, locale);
  const serialized = await (await poFormatter()).serialize(next, { locale, sourceLocale: SOURCE_LOCALE, filename: catalogPath(root, locale), existing: text });
  writeFileSync(catalogPath(root, locale), serialized);
  for (const { id, reason } of issues) process.stderr.write(`${id}：${reason}\n`);
  process.stdout.write(`寫回 ${String(applied)} 句，${String(issues.length)} 句有問題沒寫（${locale}）。\n`);
  if (issues.length > 0) process.exitCode = 1;
}

async function checkBatch(root, args) {
  const locale = requireTranslatableLocale(argumentOf(args, '--locale'));
  const records = readRecords(args);
  const { catalog } = await readCatalog(root, locale);
  const { ready, untranslated, issues } = reviewTranslations(catalog, records, locale);
  for (const { id, reason } of issues) process.stderr.write(`${id}：${reason}\n`);
  for (const id of untranslated) process.stderr.write(`${id}：沒有翻譯\n`);
  process.stdout.write(`可以寫的 ${String(ready)} 句，有問題 ${String(issues.length)} 句，沒翻 ${String(untranslated.length)} 句（${locale}，沒有寫入）。\n`);
  if (issues.length > 0 || untranslated.length > 0) process.exitCode = 1;
}

async function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const [command, ...args] = process.argv.slice(2);
  const commands = { status: () => status(root), export: () => exportBatch(root, args), import: () => importBatch(root, args), check: () => checkBatch(root, args) };
  const run = commands[command];
  if (run === undefined) {
    process.stderr.write('用法：catalog-batch.mjs status | export --locale <語言> [--limit N] [--all] [--out 檔案] | import --locale <語言> <檔案> | check --locale <語言> <檔案>\n');
    process.exitCode = 1;
    return;
  }
  try {
    await run();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
