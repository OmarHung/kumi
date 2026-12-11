import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../test/api';
import { serveDatedItems } from '../../test/calendar';
import { agyDetail, exampleOwner } from '../../test/fixtures';
import { serveCycles, serveMilestones } from '../../test/planning';
import { renderApp } from '../../test/renderApp';
import { COMPACT_QUERY } from '../../lib/useMediaQuery';

// 計時器照實際的 2.4 秒會讓測試太慢：只縮短標出來的時間，其他照正式的邏輯。
vi.mock('../../lib/targetHighlight', () => ({ TARGET_HIGHLIGHT_MS: 150 }));

// 2026-11-18（週三）。只換掉 Date，閃一下的計時器照常跑。
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 18, 9));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openCalendar(path = '/projects/AGY?view=calendar') {
  signedInAs(exampleOwner, { details: [agyDetail()] });
  serveCycles('AGY', []);
  serveMilestones('AGY', []);
  serveDatedItems('AGY', []);
  const view = renderApp(path);
  const region = await screen.findByRole('region', { name: '行事曆' });
  await waitFor(() => {
    expect(screen.queryByText('正在載入行事曆…')).not.toBeInTheDocument();
  });
  return { ...view, region };
}

/** 月曆上今天那一格（標題多一句「（今天）」）。 */
function todayCell(): HTMLElement {
  const cell = screen.getByRole('heading', { name: '11 月 18 日（週三）（今天）' }).closest('td');
  if (cell === null) throw new Error('找不到今天的格子');
  return cell;
}

describe('按「今天」之後今天那一格閃一下', () => {
  it('平常不閃；按了「今天」標出來，過了標的時間就拿掉', async () => {
    // Arrange
    const { user, region } = await openCalendar();
    expect(todayCell()).not.toHaveAttribute('data-flash');

    // Act
    await user.click(within(region).getByRole('link', { name: '今天' }));

    // Assert
    expect(todayCell()).toHaveAttribute('data-flash', 'a');
    await waitFor(() => {
      expect(todayCell()).not.toHaveAttribute('data-flash');
    });
  });

  it('從別的月按「今天」：回到當月，今天那一格標出來', async () => {
    // Arrange
    const { user, region } = await openCalendar('/projects/AGY?view=calendar&month=2027-02');

    // Act
    await user.click(within(region).getByRole('link', { name: '今天' }));

    // Assert
    expect(await within(region).findByRole('heading', { level: 2, name: '2026 年 11 月' })).toBeInTheDocument();
    expect(todayCell()).toHaveAttribute('data-flash', 'a');
  });

  it('閃到一半再按：值換成另一個，動畫才會重來', async () => {
    // Arrange
    const { user, region } = await openCalendar();
    const today = within(region).getByRole('link', { name: '今天' });

    // Act
    await user.click(today);
    await user.click(today);

    // Assert
    expect(todayCell()).toHaveAttribute('data-flash', 'b');
  });

  it('換月份不閃：只有「今天」會', async () => {
    // Arrange
    const { user, region } = await openCalendar();

    // Act
    await user.click(within(region).getByRole('link', { name: '下個月 ›' }));
    await user.click(within(region).getByRole('link', { name: '‹ 上個月' }));

    // Assert
    expect(await within(region).findByRole('heading', { level: 2, name: '2026 年 11 月' })).toBeInTheDocument();
    expect(todayCell()).not.toHaveAttribute('data-flash');
  });

  it('窄螢幕的小月曆：今天的按鈕一樣閃一下', async () => {
    // Arrange
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === COMPACT_QUERY,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { user, region } = await openCalendar('/projects/AGY?view=calendar&day=2026-11-20');
    const todayButton = () => screen.getByRole('button', { name: /^11 月 18 日（今天）/ });
    expect(todayButton()).not.toHaveAttribute('data-flash');

    // Act
    await user.click(within(region).getByRole('link', { name: '今天' }));

    // Assert
    expect(todayButton()).toHaveAttribute('data-flash', 'a');
    expect(todayButton()).toHaveAttribute('aria-pressed', 'true');
  });
});
