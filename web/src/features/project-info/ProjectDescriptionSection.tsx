import { useLingui } from '@lingui/react/macro';
import { useProjectDescription, useReplaceProjectDescription } from '../../api/projectDescription';
import type { ProjectDescription } from '../../api/types';
import { ErrorState, LoadingState, RefetchErrorNotice } from '../../components/StatusViews/StatusViews';
import { draftKey } from '../../lib/draftStorage';
import { DescriptionBlock, type DescriptionCopy } from './DescriptionBlock';
import type { DescriptionSaver } from './useDescriptionEditor';

const ERROR_PATHS = ['text'];

interface LoadedProps {
  readonly projectKey: string;
  readonly description: ProjectDescription;
  readonly canEdit: boolean;
}

function LoadedDescription({ projectKey, description, canEdit }: LoadedProps) {
  const { t } = useLingui();
  const copy: DescriptionCopy = { heading: t`專案說明`, editLabel: t`編輯專案說明`, emptyText: t`還沒有專案說明。` };
  const mutation = useReplaceProjectDescription(projectKey);
  const saver: DescriptionSaver = {
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
    reset: mutation.reset,
    save: (next, _revision, onSaved) => {
      mutation.mutate(next, { onSuccess: (saved) => { onSaved(saved.text); } });
    },
  };
  return (
    <DescriptionBlock
      copy={copy}
      description={{ text: description.text, updatedAt: description.updatedAt, updatedByName: description.updatedBy?.displayName ?? null }}
      // 沒有 project.manage 的人（權限剛被拿掉）不還原：存著的草稿留在分頁裡，不顯示成能編輯。
      canEdit={canEdit}
      editing={{ storageKey: draftKey('project-description', projectKey), saver, errorPaths: ERROR_PATHS }}
    />
  );
}

/** 專案說明一節：載入、失敗、看、編輯、空白時套用格式。換了專案就重新掛上（草稿與編輯狀態跟著專案）。 */
export function ProjectDescriptionSection({ projectKey, canEdit }: { readonly projectKey: string; readonly canEdit: boolean }) {
  const { t } = useLingui();
  const query = useProjectDescription(projectKey);
  if (query.isPending) return <LoadingState label={t`正在載入專案說明…`} />;
  if (query.isLoadingError) {
    return (
      <ErrorState
        error={query.error}
        title={t`專案說明載入失敗`}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  return (
    <>
      <RefetchErrorNotice query={query} message={t`無法更新專案說明，畫面上可能是舊的。`} />
      <LoadedDescription key={projectKey} projectKey={projectKey} description={query.data} canEdit={canEdit} />
    </>
  );
}
