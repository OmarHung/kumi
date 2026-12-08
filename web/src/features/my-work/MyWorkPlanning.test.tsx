import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../test/api';
import { serveCrossProjectItems } from '../../test/crossProjectItems';
import { agyDetail, agyItem, exampleOwner, smkDetail, smkItem } from '../../test/fixtures';
import { cycleOf, milestoneOf, serveCycles, serveMilestones } from '../../test/planning';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';

// 2026-11-18 在 AGY 的「衝刺 2」（11/16～11/29）裡。
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 18, 9));
});

afterEach(() => {
  vi.useRealTimers();
});

const ME = { personId: exampleOwner.personId, displayName: exampleOwner.displayName };
const SPRINT_1 = '0190a000-0000-7000-8000-0000000000d1';
const SPRINT_2 = '0190a000-0000-7000-8000-0000000000d2';
const SMK_SPRINT = '0190a000-0000-7000-8000-0000000000d3';
const V1 = '0190a000-0000-7000-8000-0000000000e1';

const AGY_CYCLES = [
  cycleOf('衝刺 1', '2026-11-02', '2026-11-15', { id: SPRINT_1 }),
  cycleOf('衝刺 2', '2026-11-16', '2026-11-29', { id: SPRINT_2 }),
];
const SMK_CYCLES = [cycleOf('冒煙衝刺', '2026-11-16', '2026-11-29', { id: SMK_SPRINT })];
const MILESTONES = [milestoneOf('v1.0 上線', '2026-12-20', { id: V1 })];

const ITEMS = [
  agyItem({ number: 1, title: '官網需求', assignee: ME, cycleId: SPRINT_2, milestoneId: V1 }),
  agyItem({ number: 2, title: '上一輪的事', assignee: ME, cycleId: SPRINT_1 }),
  smkItem({ number: 3, title: '冒煙的事', assignee: ME, cycleId: SMK_SPRINT }),
];

function arrange(path: string) {
  signedInAs(exampleOwner, { details: [smkDetail(), agyDetail()], items: ITEMS });
  serveCycles('AGY', AGY_CYCLES);
  serveCycles('SMK', SMK_CYCLES);
  serveMilestones('AGY', MILESTONES);
  serveMilestones('SMK', []);
  const requests = serveCrossProjectItems(ITEMS, exampleOwner.personId, { cyclesByProject: { AGY: AGY_CYCLES, SMK: SMK_CYCLES } });
  return { requests, ...renderApp(path) };
}

async function openMore(user: ReturnType<typeof renderApp>['user']): Promise<HTMLElement> {
  const bar = await screen.findByRole('group', { name: '篩選項目' });
  await user.click(await within(bar).findByRole('button', { name: /^更多條件/ }));
  return screen.findByRole('dialog', { name: '更多條件' });
}

function lastParams(requests: readonly URL[]): URLSearchParams {
  return requests.at(-1)?.searchParams ?? new URLSearchParams();
}

describe('我的工作的週期與里程碑篩選', () => {
  it('沒有選專案：週期只有三個跨專案的選項；選「目前的週期」送 cycle=current，網址帶 cycle', async () => {
    // Arrange
    const { user, router, requests } = arrange('/my-work');
    const more = await openMore(user);
    const select = await within(more).findByRole('combobox', { name: '週期' });

    // Act
    const options = await openOptions(user, select);
    expect(options.map((option) => option.textContent)).toEqual(['所有週期', '目前的週期', '沒有週期']);
    await chooseOption(user, select, '目前的週期');

    // Assert
    await waitFor(() => { expect(lastParams(requests).get('cycle')).toBe('current'); });
    expect(new URLSearchParams(router.state.location.search).get('cycle')).toBe('current');
    expect(await screen.findByText('官網需求')).toBeInTheDocument();
    expect(screen.queryByText('上一輪的事')).not.toBeInTheDocument();
    expect(within(more).queryByRole('combobox', { name: '里程碑' })).not.toBeInTheDocument();
  });

  it('選了專案：週期多列那個專案的每一個，里程碑出現；選了就送編號', async () => {
    // Arrange
    const { user, requests } = arrange('/my-work?project=AGY');
    const more = await openMore(user);
    const cycle = await within(more).findByRole('combobox', { name: '週期' });

    // Act
    await waitFor(async () => {
      const options = await openOptions(user, cycle);
      expect(options.map((option) => option.textContent)).toEqual(['所有週期', '目前的週期', '沒有週期', '衝刺 1', '衝刺 2']);
    });
    await chooseOption(user, cycle, '衝刺 1');
    const milestone = await within(more).findByRole('combobox', { name: '里程碑' });
    await chooseOption(user, milestone, '沒有里程碑');

    // Assert
    await waitFor(() => {
      expect(lastParams(requests).get('cycle')).toBe(SPRINT_1);
      expect(lastParams(requests).get('milestone')).toBe('none');
    });
  });

  it('選了專案、但專案沒有里程碑：不畫里程碑', async () => {
    // Arrange
    const { user } = arrange('/my-work?project=SMK');

    // Act
    const more = await openMore(user);

    // Assert
    await within(more).findByRole('combobox', { name: '週期' });
    expect(within(more).queryByRole('combobox', { name: '里程碑' })).not.toBeInTheDocument();
  });

  it('網址指到不屬於這個專案的週期（含已刪除的）：讀到清單之後拿掉，不留著送出去', async () => {
    // Arrange
    const gone = '0190a000-0000-7000-8000-0000000000ff';
    const { user, router } = arrange(`/my-work?project=AGY&cycle=${gone}`);

    // Act
    const more = await openMore(user);

    // Assert
    await waitFor(() => { expect(new URLSearchParams(router.state.location.search).has('cycle')).toBe(false); });
    expect(within(more).getByRole('combobox', { name: '週期' })).toHaveTextContent('所有週期');
  });

  it('不選專案了：週期的編號與里程碑拿掉，目前的週期留著', async () => {
    // Arrange
    const { user, router } = arrange(`/my-work?project=AGY&cycle=${SPRINT_1}&milestone=${V1}`);
    const more = await openMore(user);
    const project = await within(more).findByRole('combobox', { name: '專案' });

    // Act
    await chooseOption(user, project, '所有專案');

    // Assert
    await waitFor(() => {
      const params = new URLSearchParams(router.state.location.search);
      expect(params.has('project')).toBe(false);
      expect(params.has('cycle')).toBe(false);
      expect(params.has('milestone')).toBe(false);
    });
  });

  it('換到別的專案：不屬於它的週期與里程碑拿掉，屬於它的留著', async () => {
    // Arrange
    const { router } = arrange(`/my-work?project=AGY&cycle=${SPRINT_1}&milestone=${V1}`);
    await screen.findByRole('group', { name: '篩選項目' });

    // Act
    await router.navigate(`/my-work?project=SMK&cycle=${SPRINT_1}&milestone=${V1}`);

    // Assert
    await waitFor(() => {
      const params = new URLSearchParams(router.state.location.search);
      expect(params.get('project')).toBe('SMK');
      expect(params.has('cycle')).toBe(false);
      expect(params.has('milestone')).toBe(false);
    });
  });

  it('換到別的專案：屬於它的週期留著', async () => {
    // Arrange
    const { router, requests } = arrange(`/my-work?project=AGY&cycle=${SPRINT_1}`);
    await screen.findByRole('group', { name: '篩選項目' });

    // Act
    await router.navigate(`/my-work?project=SMK&cycle=${SMK_SPRINT}`);

    // Assert
    await waitFor(() => { expect(lastParams(requests).get('cycle')).toBe(SMK_SPRINT); });
    expect(new URLSearchParams(router.state.location.search).get('cycle')).toBe(SMK_SPRINT);
  });

  it('沒有專案、網址有週期的編號：略過，不送 cycle', async () => {
    // Arrange / Act
    const { requests } = arrange(`/my-work?cycle=${SPRINT_1}&milestone=${V1}`);

    // Assert
    await waitFor(() => { expect(requests.length).toBeGreaterThan(0); });
    expect(requests.every((url) => !url.searchParams.has('cycle') && !url.searchParams.has('milestone'))).toBe(true);
  });
});
