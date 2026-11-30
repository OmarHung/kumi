import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import type { Template } from '../../api/types';
import type { useDescriptionFormat } from './DescriptionFormatField';
import { useExamplesChoice } from './ExamplesField';
import type { ProjectField } from './projectForm';
import { sourceRequest, type ProjectSource } from './projectSource';
import { useCreateProject } from './useCreateProject';
import { useProjectSource } from './useProjectSource';

/** 對話框裡填的內容：代號、名稱、模板（還沒選的時候預設第一個，從清單推出來，不必等載入完再用 effect 補值）與範例的勾選。 */
function useProjectDraft(templates: UseQueryResult<readonly Template[]>, onEdit: (field: ProjectField) => void) {
  const [draft, setDraft] = useState({ key: '', name: '', template: '' });
  const template = draft.template || (templates.data?.[0]?.key ?? '');
  const examples = useExamplesChoice(templates.data?.find((candidate) => candidate.key === template));
  function update(field: 'key' | 'name' | 'template', value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    onEdit(field);
  }
  return { draft, template, examples, update };
}

/** 新增專案對話框的全部狀態：起點、代號與名稱、範例、送出。起點換了或換了檔案、來源專案，上一次送出留下的來源錯誤就清掉。 */
export function useNewProjectForm(templates: UseQueryResult<readonly Template[]>, format: ReturnType<typeof useDescriptionFormat>) {
  const [kind, setKind] = useState<ProjectSource>('template');
  const create = useCreateProject(kind);
  const { draft, template, examples, update } = useProjectDraft(templates, create.clearError);
  const source = useProjectSource(kind, template, examples.includeExamples, create.clearSourceErrors);

  function submit() {
    create.submit({
      key: draft.key,
      name: draft.name.trim(),
      ...sourceRequest(source.choice),
      // format.description 是選好的說明格式的內容；沒有（不套用、讀不到）就不送。
      description: format.description,
    });
  }

  function changeKind(next: ProjectSource) {
    setKind(next);
    create.clearSourceErrors();
  }

  return { kind, changeKind, create, draft, template, examples, update, source, submit };
}
