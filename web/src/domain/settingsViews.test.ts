import { describe, expect, it } from 'vitest';
import type { ProjectBlueprint } from '../api/blueprint';
import { agencyFullBlueprint } from '../test/blueprints';
import { buildChangeSet } from './settingsChangeSet';
import { draftFromBlueprint } from './settingsDraft';
import { locateIssue } from './settingsIssues';
import { pendingChangeCount } from './settingsStatus';
import { addView, removedViews, removeView, restoreView, updateView, updateViewFilter, viewChangeCount, viewStatus } from './settingsViews';

const base = agencyFullBlueprint;

describe('設定的草稿：檢視', () => {
  it('沒有修改時每個檢視都沒變，送出的檢視和目前的藍圖是同一份', () => {
    // Arrange
    const draft = draftFromBlueprint(base);

    // Act
    const { blueprint } = buildChangeSet(base, 1, draft, '');

    // Assert
    expect(draft.views.map((view) => viewStatus(base, draft, view.key))).toEqual(['unchanged', 'unchanged']);
    expect(blueprint.views).toEqual(base.views);
    expect(viewChangeCount(base, draft)).toBe(0);
  });

  it('新增檢視：接在最後、算一項修改，送出時名稱去掉前後的空白', () => {
    // Arrange
    const draft = addView(draftFromBlueprint(base), { key: 'mine', name: ' 我的需求 ', type: 'table' });

    // Act
    const { blueprint } = buildChangeSet(base, 1, draft, '');

    // Assert
    expect(viewStatus(base, draft, 'mine')).toBe('added');
    expect(blueprint.views?.map((view) => view.name)).toEqual(['進度看板', '給客戶看', '我的需求']);
    expect(pendingChangeCount(base, draft)).toBe(1);
  });

  it('改名稱、版面、排序、篩選、列給誰都算已修改；改回去就不算', () => {
    // Arrange
    const draft = draftFromBlueprint(base);

    // Act
    const renamed = updateView(draft, 'progress_board', { name: '看板' });
    const sorted = updateView(draft, 'client_view', { sort: [{ field: 'due_date', direction: 'asc' }] });
    const filtered = updateViewFilter(draft, 'client_view', { assignee: 'me' });
    const narrowed = updateView(draft, 'progress_board', { visibleTo: ['admin'] });
    const back = updateView(renamed, 'progress_board', { name: '進度看板' });

    // Assert
    expect(viewStatus(base, renamed, 'progress_board')).toBe('modified');
    expect(viewStatus(base, sorted, 'client_view')).toBe('modified');
    expect(viewStatus(base, filtered, 'client_view')).toBe('modified');
    expect(viewStatus(base, narrowed, 'progress_board')).toBe('modified');
    expect(viewStatus(base, back, 'progress_board')).toBe('unchanged');
  });

  it('沒寫分欄和依狀態分欄是同一件事；條件拿掉（undefined）之後屬性不留著', () => {
    // Arrange
    const draft = updateViewFilter(draftFromBlueprint(base), 'client_view', { assignee: 'me' });

    // Act
    const cleared = updateViewFilter(draft, 'client_view', { assignee: undefined });
    const everyone = updateView(cleared, 'client_view', { visibleTo: undefined });
    const ungrouped = updateView(everyone, 'progress_board', { groupBy: undefined });

    // Assert
    expect(viewStatus(base, cleared, 'client_view')).toBe('unchanged');
    expect(everyone.views.find((view) => view.key === 'client_view')).not.toHaveProperty('visibleTo');
    expect(viewStatus(base, ungrouped, 'progress_board')).toBe('unchanged');
  });

  it('刪除檢視：送出時拿掉、算一項修改；復原後回到原本的位置與內容', () => {
    // Arrange
    const edited = updateView(draftFromBlueprint(base), 'progress_board', { name: '改過的' });

    // Act
    const removed = removeView(edited, 'progress_board');
    const restored = restoreView(base, removed, 'progress_board');

    // Assert
    expect(removedViews(base, removed).map((view) => view.key)).toEqual(['progress_board']);
    expect(buildChangeSet(base, 1, removed, '').blueprint.views?.map((view) => view.key)).toEqual(['client_view']);
    expect(viewChangeCount(base, removed)).toBe(1);
    expect(restored.views).toEqual(base.views);
  });

  it('藍圖原本沒有檢視、草稿也沒有：送出時不帶 views；加了才帶', () => {
    // Arrange
    const bare: ProjectBlueprint = { ...base, views: undefined };
    const draft = draftFromBlueprint(bare);

    // Act
    const untouched = buildChangeSet(bare, 1, draft, '').blueprint;
    const added = buildChangeSet(bare, 1, addView(draft, { key: 'all', name: '全部', type: 'table' }), '').blueprint;

    // Assert
    expect(untouched.views).toBeUndefined();
    expect(added.views).toEqual([{ key: 'all', name: '全部', type: 'table' }]);
  });

  it('伺服器說檢視有問題：標在那個檢視', () => {
    // Arrange
    const draft = draftFromBlueprint(base);
    const request = buildChangeSet(base, 1, draft, '');

    // Act
    const target = locateIssue('/blueprint/views/0/groupBy', request, { base, draft });

    // Assert
    expect(target).toEqual({ kind: 'view', view: 'progress_board' });
  });
});
