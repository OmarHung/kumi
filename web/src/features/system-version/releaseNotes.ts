import type { Instant } from '../../api/types';
import { formatDate, toCalendarDate } from '../../domain/dates';

const HEADING_LINE = /^#{1,6}\s+(.+?)\s*#*\s*$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 發行說明的開頭常是一行寫著版本號的標題（「# Kumi 0.2.0」），卡片的標題已經寫了，重複一次又是全段最大的字，
 * 看起來像頁面的結構：開頭的那一行標題含這個版本號（前後不接數字或點，0.2.0.1、10.2.0 不算）時拿掉。
 */
export function withoutRepeatedTitle(notes: string, version: string): string {
  const lines = notes.split('\n');
  const first = lines.findIndex((line) => line.trim() !== '');
  if (first === -1) return notes;
  const heading = HEADING_LINE.exec(lines[first]?.trim() ?? '');
  const mentionsVersion = new RegExp(`(?<![\\d.])v?${escapeRegExp(version)}(?![\\d.])`, 'i');
  if (heading?.[1] === undefined || !mentionsVersion.test(heading[1])) return notes;
  const rest = lines.slice(first + 1);
  const start = rest.findIndex((line) => line.trim() !== '');
  return start === -1 ? '' : rest.slice(start).join('\n');
}

/** 發布的日期（使用者所在地的日曆日），不寫幾點幾分：發行版的時間到分鐘沒有意義。 */
export function formatReleaseDate(at: Instant): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at : formatDate(toCalendarDate(date));
}
