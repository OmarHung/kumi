import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { previewProjectBlueprint } from '../../api/projects';
import { queryKeys } from '../../api/queryKeys';
import { useBlueprintFile } from '../blueprint-file/useBlueprintFile';
import { previewRequestOf, previewSourceIdOf, type ProjectSource, type SourceChoice } from './projectSource';

/**
 * 對話框裡「起點」的狀態：選哪一種、藍圖檔、來源專案。每一種各記各的（切過去再切回來不必重選），
 * 藍圖檔與複製專案的預覽（POST /v1/projects/blueprint-preview）在選好之後才問，模板自己帶預覽。
 */
export function useProjectSource(kind: ProjectSource, template: string, includeExamples: boolean, onEdit: () => void) {
  const [copyFrom, setCopyFrom] = useState('');
  const file = useBlueprintFile(onEdit);
  const choice: SourceChoice = { kind, template, blueprint: file.loaded?.blueprint ?? null, blueprintId: file.loaded?.id ?? null, copyFrom, includeExamples };
  const request = previewRequestOf(choice);
  const sourceId = previewSourceIdOf(choice);
  const preview = useQuery({
    queryKey: queryKeys.blueprintPreview(sourceId ?? ''),
    queryFn: ({ signal }) => previewProjectBlueprint(request ?? {}, signal),
    enabled: request !== null && sourceId !== null,
    // 檔案或來源的問題不會因為重試而好：失敗就直接說。
    retry: false,
    // 視窗重新取得焦點時重問會讓預覽閃成「正在讀取」、版面跳動；同一次讀進來的檔案，答案也不會變。
    refetchOnWindowFocus: false,
    ...(choice.kind === 'blueprint' ? { staleTime: Infinity } : {}),
  });
  return {
    choice,
    file,
    preview,
    setCopyFrom: (next: string) => {
      setCopyFrom(next);
      onEdit();
    },
  };
}
