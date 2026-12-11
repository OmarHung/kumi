import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPAN_LANE_BUDGET } from './calendarSpans';

// 測試環境不處理 CSS，直接讀檔案的文字（測試從 web/ 底下執行）。jsdom 量不到高度，這裡守住算式裡「窄螢幕拿掉的內距」，
// 實際的高度在瀏覽器量（scripts/ui-audit.js，手機預算 200）。
const css = readFileSync(resolve(process.cwd(), 'src/features/calendar/Calendar.module.css'), 'utf8');

/** 取出窄螢幕（48rem 以下）所有 @media 區塊的文字。 */
function narrowBlock(): string {
  const blocks = css.split('@media (max-width: 48rem)').slice(1).map((part) => part.slice(0, part.indexOf('\n}\n')));
  expect(blocks.length, '找不到 48rem 以下的 @media').toBeGreaterThan(0);
  return blocks.join('\n');
}

describe('窄螢幕行事曆的高度', () => {
  it('月份那一列上下各 12px，不另外設高度', () => {
    // Arrange & Act
    const block = narrowBlock();

    // Assert
    expect(block).toMatch(/\.bar\s*\{[^}]*padding-block:\s*var\(--space-3\);/);
    expect(block).not.toMatch(/min-height|height:/);
  });
});

describe('期間排法的條', () => {
  // 位置只靠 data-col、data-span、data-lane 設的變數（不寫行內樣式）：少一個值，那一種條就停在左上角。
  it('樣式表有一週每一天的起點、一到七天的寬度、每一條車道的位置', () => {
    // Arrange / Act
    const values = (attribute: string) => [...css.matchAll(new RegExp(`\\[data-${attribute}='(\\d+)'\\]`, 'g'))].map((match) => Number(match[1]));

    // Assert
    expect(values('col')).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(values('span')).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(values('lane')).toEqual(Array.from({ length: SPAN_LANE_BUDGET }, (_, lane) => lane));
  });

  it('車道數和程式的預算一致', () => {
    // Arrange / Act / Assert
    expect(css).toMatch(new RegExp(`--lanes:\\s*${String(SPAN_LANE_BUDGET)};`));
  });

  // 後面六格是有定位的、後畫的在上：覆蓋層沒有層級時條被它們的底色蓋住（jsdom 不排版，只能守住樣式表的寫法）。
  it('覆蓋層有層級，在黏住的表頭（--z-sticky）底下', () => {
    // Arrange / Act
    const block = /\.spanLanes\s*\{[^}]*\}/.exec(css)?.[0] ?? '';

    // Assert
    expect(block).toMatch(/z-index:\s*1;/);
  });

  // CSS Modules 同名的類別會合併：條原本也叫 .bar，月份那一列（CalendarBar 的 styles.bar）就跟著多了框、淡底與滑過的變色。
  it('月份那一列的 .bar 沒有條的樣式：條的類別不叫 bar', () => {
    // Arrange / Act
    const selectors = [...css.matchAll(/^\s*(\.[\w:.\-[\]'>= ]+?)\s*\{/gm)].map((match) => match[1]);
    const barRules = [...css.matchAll(/(^|\n)\s*\.bar(:hover)?\s*\{([^}]*)\}/g)].map((match) => match[3] ?? '');

    // Assert
    expect(selectors).toContain('.spanBar');
    expect(barRules.length).toBeGreaterThan(0);
    for (const rule of barRules) expect(rule).not.toMatch(/border:|background:/);
  });
});

describe('今天那一格', () => {
  const compactCss = readFileSync(resolve(process.cwd(), 'src/features/calendar/CompactCalendar.module.css'), 'utf8');

  /** 取出某個 keyframes 的內容（到下一個只有 } 的行為止）。 */
  function keyframes(source: string, name: string): string {
    const start = source.indexOf(`@keyframes ${name} {`);
    expect(start, `找不到 @keyframes ${name}`).toBeGreaterThan(-1);
    const body = source.slice(start + name.length + 13);
    return body.slice(0, body.indexOf('\n}\n'));
  }

  // 閃到一半再按「今天」時 data-flash 換成另一個值，動畫靠換名字重來：兩份內容不一樣，交替的兩次就閃得不一樣。
  it.each([
    ['寬螢幕的月曆', css],
    ['窄螢幕的小月曆', compactCss],
  ])('%s：閃一下的 a、b 兩份 keyframes 內容一樣，時間是 --duration-target', (_, source) => {
    // Arrange / Act
    const a = keyframes(source, 'today-flash-a');
    const b = keyframes(source, 'today-flash-b');

    // Assert
    expect(a).toBe(b);
    expect(source).toMatch(/\[data-flash='a'\]\s*\{\s*animation:\s*today-flash-a var\(--duration-target\) linear;/);
    expect(source).toMatch(/\[data-flash='b'\]\s*\{\s*animation:\s*today-flash-b var\(--duration-target\) linear;/);
  });

  // 減少動態效果時全域樣式把動畫縮成一閃而過；強制色彩時自訂的顏色都被換掉：兩種都要改成不用動畫的外框。
  it.each([
    ['寬螢幕的月曆', css],
    ['窄螢幕的小月曆', compactCss],
  ])('%s：減少動態效果與強制色彩時不用動畫', (_, source) => {
    // Arrange / Act
    const reduced = source.slice(source.indexOf('@media (prefers-reduced-motion: reduce)'));
    const forced = source.slice(source.indexOf('@media (forced-colors: active)'));

    // Assert
    expect(reduced).toMatch(/\[data-flash\]\s*\{\s*animation:\s*none;/);
    expect(forced).toMatch(/\[data-flash\]\s*\{\s*animation:\s*none;\s*outline-color:\s*Highlight;/);
  });

  // 今天落在頭尾補的上下個月的日子（例如 12 月 2 日看 11 月）時，兩個類別都在：同樣的權重，後寫的贏。
  it('今天的淡底寫在補的日子的底色後面', () => {
    // Arrange / Act
    const outside = css.search(/\n\.outside\s*\{/);
    const today = css.search(/\n\.today\s*\{/);

    // Assert
    expect(outside).toBeGreaterThan(-1);
    expect(today).toBeGreaterThan(outside);
  });
});
