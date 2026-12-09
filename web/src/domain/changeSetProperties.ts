import { t } from '@lingui/core/macro';
import type { Permission, ProjectBlueprint } from '../api/blueprint';
import type { Change } from '../api/types';
import { listSeparator } from './listText';
import { nameIn, roleName, type ChangeSetBlueprints } from './changeSetNames';
import { fieldName, quotedList, transitionIn, workflowTransitionsText } from './changeSetTransitions';
import { viewFilterText } from './changeSetViewFilter';
import { orderedPermissions, PERMISSION_LABELS } from './labels';

/**
 * 轉換、類型、角色、檢視裡清單型的屬性（允許的角色、要先填的欄位、上層、權限、看得到的角色、篩選條件）與流程的轉換說成句子：
 * 改成了哪些，或多了哪些、少了哪些。名稱先看改之後的藍圖（新的角色、類型），再看改之前的。
 */

function allowedRolesText(change: Change, context: ChangeSetBlueprints): string {
  const roles = transitionIn(context.after, change)?.allowedRoles ?? [];
  if (roles.length === 0) return t`改成不限角色`;
  const list = quotedList(roles.map((role) => roleName(context, role)));
  return t`允許的角色改成${list}`;
}

function requireFieldsText(change: Change, context: ChangeSetBlueprints): string {
  const fields = transitionIn(context.after, change)?.requireFields ?? [];
  if (fields.length === 0) return t`改成不必先填任何欄位`;
  const list = quotedList(fields.map((field) => fieldName(context, field)));
  return t`要先填的欄位改成${list}`;
}

function typeWorkflowText(change: Change, { before, after }: ChangeSetBlueprints): string {
  const workflowOf = (blueprint: ProjectBlueprint) => blueprint.itemTypes.find((type) => type.key === change.key)?.workflow ?? '';
  const from = nameIn(before, after, 'workflow', workflowOf(before));
  const to = nameIn(after, before, 'workflow', workflowOf(after));
  return t`流程從「${from}」改成「${to}」`;
}

function parentsText(change: Change, context: ChangeSetBlueprints): string {
  const parents = context.after.itemTypes.find((type) => type.key === change.key)?.parents ?? [];
  const names = parents.map((parent) => nameIn(context.after, context.before, 'item_type', parent));
  if (names.length === 0) return t`不能掛在任何類型底下`;
  const list = quotedList(names);
  return t`可以掛的上層類型改成${list}`;
}

/** 權限多了哪些、少了哪些；同一組只是換了順序就說順序。 */
function permissionsText(change: Change, { before, after }: ChangeSetBlueprints): string {
  const permissionsOf = (blueprint: ProjectBlueprint): readonly Permission[] =>
    blueprint.roles?.find((role) => role.key === change.key)?.permissions ?? [];
  const old = permissionsOf(before);
  const next = permissionsOf(after);
  const labels = (permissions: readonly Permission[]) => quotedList(permissions.map((permission) => PERMISSION_LABELS[permission]));
  const added = next.filter((permission) => !old.includes(permission));
  const removed = old.filter((permission) => !next.includes(permission));
  if (added.length === 0 && removed.length === 0) return t`調整了權限的順序`;
  const addedList = labels(added);
  const removedList = labels(removed);
  if (removed.length === 0) return t`權限多了${addedList}`;
  if (added.length === 0) return t`權限少了${removedList}`;
  return t`權限多了${addedList}，少了${removedList}`;
}

/** 檢視沒寫 visibleTo 是所有成員都看得到；空陣列是一個角色都沒列（和沒寫不一樣）。 */
function visibleToText(change: Change, context: ChangeSetBlueprints): string {
  const roles = context.after.views?.find((view) => view.key === change.key)?.visibleTo;
  if (roles === undefined) return t`改成所有成員都看得到`;
  if (roles.length === 0) return t`看得到的角色改成一個都沒列`;
  const list = quotedList(roles.map((role) => roleName(context, role)));
  return t`看得到的角色改成${list}`;
}

/** 新增的角色後面接權限（照固定的順序）：「，權限：查看項目、留言」。 */
export function addedRoleSuffix(change: Change, { after }: ChangeSetBlueprints): string {
  const permissions = orderedPermissions(after.roles?.find((role) => role.key === change.key)?.permissions ?? []);
  if (permissions.length === 0) return t`，沒有任何權限`;
  const list = permissions.map((permission) => PERMISSION_LABELS[permission]).join(listSeparator());
  return t`，權限：${list}`;
}

/** 以「資源.屬性」為鍵。 */
export const LIST_PROPERTY_TEXTS: Readonly<Record<string, (change: Change, context: ChangeSetBlueprints) => string>> = {
  'transition.allowedRoles': allowedRolesText,
  'transition.requireFields': requireFieldsText,
  'item_type.workflow': typeWorkflowText,
  'item_type.parents': parentsText,
  'role.permissions': permissionsText,
  'view.visibleTo': visibleToText,
  'view.filter': viewFilterText,
  'workflow.transitions': workflowTransitionsText,
};
