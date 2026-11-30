import { useMutation, useQueryClient } from '@tanstack/react-query';
import { importBlueprintChangeSet } from '../../api/changesets';
import { queryKeys } from '../../api/queryKeys';
import type { BlueprintFile } from '../../api/types';

/**
 * 把藍圖檔匯進專案：以專案目前的版本為基準送出變更集。成功後交給呼叫端（onImported，帶變更集編號）：
 * 導頁在設定頁那一層做，因為設定頁的「還有沒送出的修改」攔截要先放行才導得過去。
 */
export function useImportBlueprint(projectKey: string, onImported: (changeSetNumber: number) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: { readonly blueprint: BlueprintFile; readonly summary?: string }) => importBlueprintChangeSet(projectKey, request),
    onSuccess: (detail) => {
      queryClient.setQueryData(queryKeys.changeSet(projectKey, detail.changeSet.number), detail);
      void queryClient.invalidateQueries({ queryKey: queryKeys.changeSets(projectKey), exact: true });
      onImported(detail.changeSet.number);
    },
  });
}
