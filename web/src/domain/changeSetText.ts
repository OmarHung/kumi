import { t } from '@lingui/core/macro';
import type { ProjectBlueprint } from '../api/blueprint';
import type { Change, ChangeResource } from '../api/types';
import { nameIn, workflowSuffix, type ChangeSetBlueprints } from './changeSetNames';
import { addedRoleSuffix, LIST_PROPERTY_TEXTS } from './changeSetProperties';
import { addedTransitionSuffix, quotedList, restrictionDetails } from './changeSetTransitions';
import { listSeparator } from './listText';
import { FIELD_TYPE_LABELS, STATE_CATEGORY_LABELS } from './labels';

export type { ChangeSetBlueprints } from './changeSetNames';

/**
 * 文件裡的屬性名稱轉成看得懂的說法（伺服器比對的屬性見 Kumi.Blueprint 的 BlueprintDiffer）。
 * 清單型的（states、options…）在 orderLabel；有自己句子的（名稱、狀態的類別、欄位的型別與幣別、類型的欄位）在 propertyText。
 */
function propertyLabel(property: string): string | undefined {
  switch (property) {
    case 'key':
      return 'key'; // i18n-ignore：藍圖的屬性名稱 key，原樣顯示
    case 'description':
      return t`說明`;
    case 'currency':
      return t`幣別`;
    case 'basedOn':
      return t`來源模板`;
    case 'color':
      return t`顏色`;
    case 'workflow':
      return t`流程`;
    case 'parents':
      return t`可以掛的上層類型`;
    case 'icon':
      return t`圖示`;
    case 'type':
      return t({ message: '類型', comment: '藍圖屬性：項目類型' });
    case 'groupBy':
      return t`分組方式`;
    case 'columns':
      return t`顯示的欄位`;
    case 'sort':
      return t`排序`;
    case 'filter':
      return t`篩選條件`;
    case 'visibleTo':
      return t`看得到的角色`;
    case 'enabled':
      return t`啟用與否`;
    case 'trigger':
      return t`觸發條件`;
    case 'conditions':
      return t`條件`;
    case 'actions':
      return t`動作`;
    case 'permissions':
      return t`權限`;
    case 'allowedRoles':
      return t`允許的角色`;
    case 'requireFields':
      return t`必填的欄位`;
    default:
      return undefined;
  }
}

/** 同一個屬性名稱在某些資源有不同的意思：檢視的 type 是表格或看板，不是項目的類型。 */
function resourcePropertyLabel(resource: ChangeResource, property: string): string | undefined {
  return resource === 'view' && property === 'type' ? t`顯示方式` : undefined;
}

/** 清單型的屬性：出現在差異裡表示兩版都有的項目換了先後，或是這個清單從沒寫變成有寫（反過來也是）。 */
function orderLabel(property: string): string | undefined {
  switch (property) {
    case 'fields':
      return t`欄位`;
    case 'workflows':
      return t`流程`;
    case 'itemTypes':
      return t({ message: '類型', comment: '藍圖清單：項目類型' });
    case 'views':
      return t({ message: '檢視', comment: '名詞：藍圖裡的檢視' });
    case 'automations':
      return t`自動化`;
    case 'roles':
      return t({ message: '角色', context: '藍圖裡的清單名稱' });
    case 'bindings':
      return t`整合`;
    case 'states':
      return t({ message: '狀態', comment: '藍圖清單：流程裡的狀態' });
    case 'transitions':
      return t`轉換`;
    case 'options':
      return t`選項`;
    default:
      return undefined;
  }
}

/** 「某種資源加上它的名稱」的說法；名稱已經是帶引號的。 */
function resourcePhrase(resource: ChangeResource, name: string): string {
  switch (resource) {
    case 'blueprint':
      return t`藍圖「${name}」`;
    case 'metadata':
      return t`專案資訊「${name}」`;
    case 'field':
      return t`欄位「${name}」`;
    case 'field_option':
      return t`選項「${name}」`;
    case 'workflow':
      return t`流程「${name}」`;
    case 'state':
      return t({ message: `狀態「${name}」`, comment: '藍圖的一個狀態' });
    case 'transition':
      return t`轉換${name}`;
    case 'item_type':
      return t({ message: `類型「${name}」`, comment: '藍圖的一個項目類型' });
    case 'view':
      return t({ message: `檢視「${name}」`, comment: '名詞：藍圖裡的檢視' });
    case 'automation':
      return t`自動化「${name}」`;
    case 'role':
      return t`角色「${name}」`;
    case 'binding':
      return t`整合「${name}」`;
  }
}

function transitionName(blueprint: ProjectBlueprint, other: ProjectBlueprint, change: Change): string {
  const [from = '', to = ''] = change.key.split('->');
  const fromName = nameIn(blueprint, other, 'state', from, change.parentKey);
  const toName = nameIn(blueprint, other, 'state', to, change.parentKey);
  return t`「${fromName}」→「${toName}」`;
}

/** 這個資源叫什麼：「欄位「分類」的選項「新功能」」「狀態「待辦」（交付流程）」。first 是先找名稱的那一份藍圖。 */
function subject(change: Change, context: ChangeSetBlueprints, first: ProjectBlueprint): string {
  const second = first === context.after ? context.before : context.after;
  switch (change.resource) {
    case 'transition': {
      const phrase = resourcePhrase('transition', transitionName(first, second, change));
      const suffix = workflowSuffix(context, change.parentKey);
      return t`${phrase}${suffix}`;
    }
    case 'state': {
      const phrase = resourcePhrase('state', nameIn(first, second, 'state', change.key, change.parentKey));
      const suffix = workflowSuffix(context, change.parentKey);
      return t`${phrase}${suffix}`;
    }
    case 'field_option': {
      const fieldName = nameIn(first, second, 'field', change.parentKey ?? '');
      const optionName = nameIn(first, second, 'field_option', change.key, change.parentKey);
      return t`欄位「${fieldName}」的選項「${optionName}」`;
    }
    case 'binding':
      return resourcePhrase('binding', change.key);
    default:
      return resourcePhrase(change.resource, nameIn(first, second, change.resource, change.key, change.parentKey));
  }
}

function fieldTypeSuffix(change: Change, after: ProjectBlueprint): string {
  const type = after.fields.find((field) => field.key === change.key)?.type;
  if (type === undefined) return '';
  const label = FIELD_TYPE_LABELS[type];
  return t`（${label}）`;
}

/** 新增的東西核准的人要看得到內容：欄位的型別、轉換的限制、角色的權限。 */
function addedDetail(change: Change, context: ChangeSetBlueprints): string {
  switch (change.resource) {
    case 'field':
      return fieldTypeSuffix(change, context.after);
    case 'transition':
      return addedTransitionSuffix(change, context);
    case 'role':
      return addedRoleSuffix(change, context);
    default:
      return '';
  }
}

function addedText(change: Change, context: ChangeSetBlueprints): string {
  if (change.resource === 'field_option') {
    const fieldName = nameIn(context.before, context.after, 'field', change.parentKey ?? '');
    const optionName = nameIn(context.after, context.before, 'field_option', change.key, change.parentKey);
    return t`在欄位「${fieldName}」新增選項「${optionName}」`;
  }
  const target = subject(change, context, context.after);
  const detail = addedDetail(change, context);
  return t`新增${target}${detail}`;
}

function categoryText(change: Change, { before, after }: ChangeSetBlueprints): string {
  const find = (blueprint: ProjectBlueprint) =>
    blueprint.workflows.find((workflow) => workflow.key === change.parentKey)?.states.find((state) => state.key === change.key);
  const from = find(before)?.category;
  const to = find(after)?.category;
  const fromLabel = from ? STATE_CATEGORY_LABELS[from] : '';
  const toLabel = to ? STATE_CATEGORY_LABELS[to] : '';
  return t`類別從「${fromLabel}」改成「${toLabel}」`;
}

function fieldTypeText(change: Change, { before, after }: ChangeSetBlueprints): string {
  const from = before.fields.find((field) => field.key === change.key)?.type;
  const to = after.fields.find((field) => field.key === change.key)?.type;
  const fromLabel = from ? FIELD_TYPE_LABELS[from] : '';
  const toLabel = to ? FIELD_TYPE_LABELS[to] : '';
  return t`型別從「${fromLabel}」改成「${toLabel}」`;
}

function currencyText(change: Change, { before, after }: ChangeSetBlueprints): string {
  const currencyOf = (blueprint: ProjectBlueprint) => blueprint.fields.find((field) => field.key === change.key)?.currency;
  const from = currencyOf(before);
  const to = currencyOf(after);
  if (from === undefined) {
    const currency = to ?? '';
    return t`幣別設為「${currency}」`;
  }
  if (to === undefined) return t`拿掉了幣別`;
  return t`幣別從「${from}」改成「${to}」`;
}

/** 可以不寫的清單（欄位的 options；流程的 transitions 有自己的句子）；其他的清單一定有，當成兩版都寫了。 */
function listOf(blueprint: ProjectBlueprint, change: Change, property: string): readonly unknown[] | undefined {
  if (change.resource === 'field' && property === 'options') {
    return blueprint.fields.find((field) => field.key === change.key)?.options;
  }
  return [];
}

/** 兩版都有這個清單是順序變了；只有一版有是加上或拿掉（例如欄位改成選項型時多了選項）。 */
function listText(change: Change, property: string, label: string, { before, after }: ChangeSetBlueprints): string {
  const had = listOf(before, change, property) !== undefined;
  const has = listOf(after, change, property) !== undefined;
  if (had === has) return t`調整了${label}的順序`;
  return has ? t`加上了${label}` : t`拿掉了${label}`;
}

/** 類型的 fields 改了：說出多了哪些、少了哪些欄位；只是換了順序就說順序。 */
function typeFieldsText(change: Change, { before, after }: ChangeSetBlueprints): string {
  const fieldsOf = (blueprint: ProjectBlueprint) => blueprint.itemTypes.find((type) => type.key === change.key)?.fields ?? [];
  const old = fieldsOf(before);
  const next = fieldsOf(after);
  const names = (keys: readonly string[]) => quotedList(keys.map((key) => nameIn(after, before, 'field', key)));
  const added = next.filter((key) => !old.includes(key));
  const removed = old.filter((key) => !next.includes(key));
  if (added.length === 0 && removed.length === 0) return t`調整了欄位的順序`;
  const addedList = names(added);
  const removedList = names(removed);
  if (removed.length === 0) return t`多了欄位${addedList}`;
  if (added.length === 0) return t`少了欄位${removedList}`;
  return t`多了欄位${addedList}，少了欄位${removedList}`;
}

/** 有自己句子的屬性，以「資源.屬性」為鍵。 */
const PROPERTY_TEXTS: Readonly<Record<string, (change: Change, context: ChangeSetBlueprints) => string>> = {
  'state.category': categoryText,
  'field.type': fieldTypeText,
  'field.currency': currencyText,
  'item_type.fields': typeFieldsText,
  ...LIST_PROPERTY_TEXTS,
};

/** 這些資源的說明常是一串名稱（用「、」分開），好幾個屬性之間改用「；」才分得清楚。 */
const LIST_DETAIL_RESOURCES: ReadonlySet<ChangeResource> = new Set(['transition', 'item_type', 'role', 'view']);

function propertyText(change: Change, property: string, context: ChangeSetBlueprints): string {
  if (property === 'name') {
    const newName = nameIn(context.after, context.before, change.resource, change.key, change.parentKey);
    return t`改名為「${newName}」`;
  }
  const special = PROPERTY_TEXTS[`${change.resource}.${property}`];
  if (special !== undefined) return special(change, context);
  const order = orderLabel(property);
  if (order !== undefined) return listText(change, property, order, context);
  const label = resourcePropertyLabel(change.resource, property) ?? propertyLabel(property) ?? property;
  return t`${label}有調整`;
}

function modifiedText(change: Change, context: ChangeSetBlueprints): string {
  if (change.resource === 'blueprint') {
    const lists = change.changedProperties.map((property) => orderLabel(property) ?? property).join(listSeparator());
    return t`調整了${lists}的順序`;
  }
  const target = subject(change, context, context.before);
  const [only] = change.changedProperties;
  if (change.changedProperties.length === 1 && only === 'name') {
    const renamed = propertyText(change, only, context);
    return t`把${target}${renamed}`;
  }
  const details = change.changedProperties.map((property) => propertyText(change, property, context));
  const joined = details.join(LIST_DETAIL_RESOURCES.has(change.resource) ? t`；` : listSeparator());
  return t`修改${target}：${joined}`;
}

/** 一個差異說成一句話，例如「新增狀態「內部驗收」」「刪除欄位「備註」」「把狀態「審查中」改名為「內部審查」」。 */
export function describeBlueprintChange(change: Change, context: ChangeSetBlueprints): string {
  switch (change.kind) {
    case 'added':
      return addedText(change, context);
    case 'removed': {
      const target = subject(change, context, context.before);
      return t`刪除${target}`;
    }
    case 'modified':
      return modifiedText(change, context);
  }
}

/** 句子底下一行一條的內容（從不限制切成限制、轉換太多寫不進一句時）；大多數的修改沒有。 */
export function blueprintChangeDetails(change: Change, context: ChangeSetBlueprints): readonly string[] {
  return restrictionDetails(change, context);
}
