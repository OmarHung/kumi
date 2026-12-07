import { describe, expect, it } from 'vitest';
import { knownSite, parseSiteFilter, siteLabel } from './siteFilter';

const SITES = [
  { number: 3, name: '範例官網', archivedAt: null },
  { number: 5, name: '舊官網', archivedAt: '2026-12-01T00:00:00Z' },
];

describe('parseSiteFilter', () => {
  it.each([
    ['12', 12],
    [' 7 ', 7],
  ])('%s 讀成網站編號 %s', (text, expected) => {
    expect(parseSiteFilter(text)).toBe(expected);
  });

  it.each(['', 'abc', '0', '-3', '1.5', '1e3', '12abc', '99999999999999999'])('手打的 %j 略過', (text) => {
    expect(parseSiteFilter(text)).toBeNull();
  });

  it('沒有參數是 null', () => {
    expect(parseSiteFilter(null)).toBeNull();
  });
});

describe('knownSite', () => {
  it('在看得到的網站裡（含封存的）就留著', () => {
    expect(knownSite(3, SITES)).toBe(3);
    expect(knownSite(5, SITES)).toBe(5);
  });

  it('看不到的網站（清單裡沒有、訪客的空清單）拿掉', () => {
    expect(knownSite(9, SITES)).toBeNull();
    expect(knownSite(3, [])).toBeNull();
  });

  it('清單還沒載入（null）時先留著，不誤拿掉', () => {
    expect(knownSite(9, null)).toBe(9);
  });

  it('沒有條件還是沒有', () => {
    expect(knownSite(null, SITES)).toBeNull();
  });
});

describe('siteLabel', () => {
  it('封存的標「已封存」', () => {
    expect(siteLabel(3, SITES)).toBe('範例官網');
    expect(siteLabel(5, SITES)).toBe('舊官網（已封存）');
  });

  it('清單裡沒有或還沒載入時用編號', () => {
    expect(siteLabel(9, SITES)).toBe('網站 #9');
    expect(siteLabel(9, null)).toBe('網站 #9');
  });
});
