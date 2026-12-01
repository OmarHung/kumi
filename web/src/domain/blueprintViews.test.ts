import { describe, expect, it } from 'vitest';
import type { ProjectBlueprint, ViewDefinition } from '../api/blueprint';
import { agencyBlueprint } from '../test/blueprints';
import { blueprintViewPresets, isBlueprintViewId } from './blueprintViews';
import { paramsOfViewState } from './savedViews';

function blueprintWith(views: readonly ViewDefinition[]): ProjectBlueprint {
  return { ...agencyBlueprint, views };
}

/** 套用這個檢視會導去的查詢字串：畫面上看到的就是它。 */
function paramsOf(view: ViewDefinition, role: string | null = 'admin', blueprint = blueprintWith([view])): string | null {
  const [preset] = blueprintViewPresets(blueprint, role);
  return preset === undefined ? null : decodeURIComponent(paramsOfViewState(preset, blueprint).toString());
}

describe('藍圖的檢視換成專案頁的檢視', () => {
  it('沒有寫檢視的藍圖沒有預設檢視', () => {
    // Arrange
    const blueprint: ProjectBlueprint = { ...agencyBlueprint, views: undefined };

    // Act
    const presets = blueprintViewPresets(blueprint, 'admin');

    // Assert
    expect(presets).toEqual([]);
  });

  it('照藍圖的順序列出，名稱照藍圖，編號認得出是藍圖的', () => {
    // Arrange
    const blueprint = blueprintWith([
      { key: 'board', name: '進度看板', type: 'board', groupBy: 'state' },
      { key: 'all', name: '所有項目', type: 'table' },
    ]);

    // Act
    const presets = blueprintViewPresets(blueprint, 'admin');

    // Assert
    expect(presets.map((preset) => [preset.name, preset.layout])).toEqual([['進度看板', 'board'], ['所有項目', 'table']]);
    expect(presets.every((preset) => isBlueprintViewId(preset.id))).toBe(true);
    expect(isBlueprintViewId('view-本週要交')).toBe(false);
  });

  it('表格：一個類型、一個狀態、負責人與第一個排序都帶到條件上', () => {
    // Arrange
    const view: ViewDefinition = {
      key: 'mine',
      name: '我在開發的需求',
      type: 'table',
      sort: [{ field: 'due_date', direction: 'desc' }, { field: 'title', direction: 'asc' }],
      filter: { itemTypes: ['requirement'], states: ['developing'], assignee: 'me' },
    };

    // Act
    const params = paramsOf(view);

    // Assert
    expect(params).toBe('type=requirement&state=developing&assignee=me&sort=due_date:desc');
  });

  it('依自訂欄位排序寫成 field.<key>；不能排序的欄位（負責人）不帶排序', () => {
    // Arrange
    const byField: ViewDefinition = { key: 'a', name: '依報價', type: 'table', sort: [{ field: 'quote_amount', direction: 'asc' }] };
    const byAssignee: ViewDefinition = { key: 'b', name: '依負責人', type: 'table', sort: [{ field: 'assignee', direction: 'asc' }] };

    // Act
    const fieldParams = paramsOf(byField);
    const assigneeParams = paramsOf(byAssignee);

    // Assert
    expect(fieldParams).toBe('sort=field.quote_amount:asc');
    expect(assigneeParams).toBe('');
  });

  it('列了全部的類型等於沒有篩類型', () => {
    // Arrange
    const view: ViewDefinition = { key: 'all', name: '全部', type: 'table', filter: { itemTypes: ['requirement', 'change_request', 'task'] } };

    // Act
    const params = paramsOf(view);

    // Assert
    expect(params).toBe('');
  });

  it('狀態類別剛好是還沒結束的那些狀態時，換成「只看還沒結束的」', () => {
    // Arrange
    const view: ViewDefinition = {
      key: 'open',
      name: '未完成的需求',
      type: 'table',
      filter: { itemTypes: ['requirement'], stateCategories: ['not_started', 'in_progress'] },
    };

    // Act
    const params = paramsOf(view);

    // Assert
    expect(params).toBe('type=requirement&open=1');
  });

  it('好幾個類型、好幾個狀態照藍圖的順序用逗號接起來', () => {
    // Arrange
    const types: ViewDefinition = { key: 'a', name: '兩種類型', type: 'table', filter: { itemTypes: ['change_request', 'requirement'] } };
    const states: ViewDefinition = { key: 'b', name: '兩個狀態', type: 'table', filter: { itemTypes: ['requirement'], states: ['developing', 'confirming'] } };

    // Act
    const params = [paramsOf(types), paramsOf(states)];

    // Assert
    expect(params).toEqual(['type=requirement,change_request', 'type=requirement&state=confirming,developing']);
  });

  it('條件對不到任何狀態的檢視不列出來', () => {
    // Arrange
    const blueprint = blueprintWith([
      { key: 'none', name: '對不到', type: 'table', filter: { itemTypes: ['task'], states: ['developing'] } },
      { key: 'ok', name: '需求', type: 'table', filter: { itemTypes: ['requirement'] } },
    ]);

    // Act
    const presets = blueprintViewPresets(blueprint, 'admin');

    // Assert
    expect(presets.map((preset) => preset.name)).toEqual(['需求']);
  });

  it('看板：依負責人、依單選欄位分欄帶到 group；依類型分欄看板沒有，退回依狀態', () => {
    // Arrange
    const single = agencyBlueprint.fields.find((field) => field.type === 'single_select');
    const byAssignee: ViewDefinition = { key: 'a', name: '依負責人', type: 'board', groupBy: 'assignee' };
    const byField: ViewDefinition = { key: 'b', name: '依欄位', type: 'board', groupBy: single?.key };
    const byType: ViewDefinition = { key: 'c', name: '依類型', type: 'board', groupBy: 'item_type' };

    // Act
    const params = [paramsOf(byAssignee), paramsOf(byField), paramsOf(byType)];

    // Assert
    expect(single).toBeDefined();
    expect(params).toEqual(['view=board&group=assignee', `view=board&group=field.${single?.key ?? ''}`, 'view=board']);
  });

  it('看板：類型剛好是預設流程的類型時列出來；篩狀態或別的流程的類型不列', () => {
    // Arrange
    const blueprint = blueprintWith([
      { key: 'default', name: '需求看板', type: 'board', filter: { itemTypes: ['requirement', 'change_request'] } },
      { key: 'other', name: '任務看板', type: 'board', filter: { itemTypes: ['task'] } },
      { key: 'states', name: '開發中', type: 'board', filter: { states: ['developing'] } },
    ]);

    // Act
    const presets = blueprintViewPresets(blueprint, 'admin');

    // Assert
    expect(presets.map((preset) => preset.name)).toEqual(['需求看板']);
  });

  it('表格寫了欄位：換成表格的欄位編號（標題一定顯示，不算）；沒寫欄位或看板是 null', () => {
    // Arrange
    const blueprint = blueprintWith([
      { key: 'a', name: '需求清單', type: 'table', columns: ['title', 'state', 'item_type', 'quote_amount', 'gone_field'] },
      { key: 'b', name: '全部', type: 'table', columns: [] },
      { key: 'c', name: '看板', type: 'board', columns: ['state'] },
    ]);

    // Act
    const columns = blueprintViewPresets(blueprint, 'admin').map((preset) => preset.columns);

    // Assert
    expect(columns).toEqual([['state', 'type', 'field:quote_amount'], null, null]);
  });

  it('visibleTo 只列給名單上的角色；沒有專案角色的組織管理員全部看得到', () => {
    // Arrange
    const blueprint = blueprintWith([
      { key: 'all', name: '所有項目', type: 'table' },
      { key: 'client', name: '給客戶看', type: 'table', visibleTo: ['client', 'project_manager'] },
    ]);

    // Act
    const forEditor = blueprintViewPresets(blueprint, 'editor');
    const forClient = blueprintViewPresets(blueprint, 'client');
    const forOrganizationAdmin = blueprintViewPresets(blueprint, null);

    // Assert
    expect(forEditor.map((preset) => preset.name)).toEqual(['所有項目']);
    expect(forClient.map((preset) => preset.name)).toEqual(['所有項目', '給客戶看']);
    expect(forOrganizationAdmin.map((preset) => preset.name)).toEqual(['所有項目', '給客戶看']);
  });
});
