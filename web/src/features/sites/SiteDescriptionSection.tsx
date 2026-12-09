import { t } from '@lingui/core/macro';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../api/queryKeys';
import { getSite, updateSite, useSiteWrite, SITE_DESCRIPTION_CONFLICT } from '../../api/sites';
import type { Site } from '../../api/siteTypes';
import { draftKey } from '../../lib/draftStorage';
import { DescriptionBlock, type DescriptionCopy } from '../project-info/DescriptionBlock';
import type { DescriptionSaver } from '../project-info/useDescriptionEditor';

const ERROR_PATHS = ['description'];

function siteDescriptionCopy(): DescriptionCopy {
  return { heading: t`說明`, editLabel: t`編輯網站說明`, emptyText: t`還沒有網站說明。` };
}

/** 網站的說明：和專案說明同一套操作（DescriptionBlock），儲存帶 expectedDescriptionRevision，別人先改了就 409、留著使用者寫的字。 */
export function SiteDescriptionSection({ site, canEdit }: { readonly site: Site; readonly canEdit: boolean }) {
  const queryClient = useQueryClient();
  const mutation = useSiteWrite((request: { description: string | null; revision: number | undefined }) =>
    updateSite(site.number, {
      description: request.description,
      ...(request.revision === undefined ? {} : { expectedDescriptionRevision: request.revision }),
    }),
  );
  const saver: DescriptionSaver = {
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
    reset: mutation.reset,
    save: (next, revision, onSaved) => {
      mutation.mutate(
        { description: next, revision: revision === undefined ? undefined : Number(revision) },
        { onSuccess: (saved) => { onSaved(saved.description); } },
      );
    },
  };
  return (
    <DescriptionBlock
      copy={siteDescriptionCopy()}
      description={{
        text: site.description,
        updatedAt: site.descriptionUpdatedAt,
        updatedByName: site.descriptionUpdatedBy?.displayName ?? null,
      }}
      canEdit={canEdit}
      editing={{
        storageKey: draftKey('site-description', String(site.number)),
        revision: String(site.descriptionRevision),
        saver,
        errorPaths: ERROR_PATHS,
        conflict: {
          code: SITE_DESCRIPTION_CONFLICT,
          // 重新載入：重抓這個網站，快取跟著換成最新的。
          reload: async () => {
            const latest = await queryClient.query({
              queryKey: queryKeys.site(site.number),
              queryFn: ({ signal }) => getSite(site.number, signal),
              staleTime: 0,
            });
            return { text: latest.description, revision: String(latest.descriptionRevision) };
          },
        },
      }}
    />
  );
}
