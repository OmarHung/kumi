import { describe, expect, it } from 'vitest';
import { cycleOf, milestoneOf } from '../../test/planning';
import { cycleOptions, milestoneOptions, planningVisibility } from './planningOptions';

const READY = { isPending: false, isFailed: false };
const SPRINT = cycleOf('衝刺 1', '2026-11-02', '2026-11-15', { id: 'c1' });

describe('cycleOptions', () => {
  it('固定三個選項，再來是每一個週期', () => {
    expect(cycleOptions([SPRINT], null, READY).map((option) => option.label)).toEqual(['所有週期', '目前的週期', '沒有週期', '衝刺 1']);
  });

  it('指到清單裡沒有的：補「已刪除的週期」；讀不到時補「某個週期」；還在載入時不補', () => {
    expect(cycleOptions([SPRINT], 'gone', READY).at(-1)).toEqual({ value: 'gone', label: '已刪除的週期' });
    expect(cycleOptions([], 'gone', { isPending: false, isFailed: true }).at(-1)).toEqual({ value: 'gone', label: '某個週期' });
    expect(cycleOptions([], 'gone', { isPending: true, isFailed: false })).toHaveLength(3);
  });
});

describe('milestoneOptions', () => {
  it('所有、沒有，再來是每一個；指到刪除的補「已刪除的里程碑」', () => {
    const milestone = milestoneOf('v1.0', '2026-12-20', { id: 'm1' });
    expect(milestoneOptions([milestone], null, READY).map((option) => option.label)).toEqual(['所有里程碑', '沒有里程碑', 'v1.0']);
    expect(milestoneOptions([milestone], 'gone', READY).at(-1)?.label).toBe('已刪除的里程碑');
  });
});

describe('planningVisibility', () => {
  it('沒有週期（里程碑）、網址也沒指著時不畫；指著時照畫', () => {
    expect(planningVisibility({ cycles: 0, milestones: 0 }, { cycle: null, milestone: null })).toEqual({ hasCycles: false, hasMilestones: false });
    expect(planningVisibility({ cycles: 0, milestones: 0 }, { cycle: 'x', milestone: 'none' })).toEqual({ hasCycles: true, hasMilestones: true });
    expect(planningVisibility({ cycles: 2, milestones: 1 }, { cycle: null, milestone: null })).toEqual({ hasCycles: true, hasMilestones: true });
  });
});
