import { useLingui } from '@lingui/react/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage, isApiError } from '../../api/http';
import { getOrganization, setOrganizationDefaultLocale } from '../../api/organization';
import { queryKeys } from '../../api/queryKeys';
import type { OrganizationProfile, SessionUser } from '../../api/types';
import { isOrganizationAdmin, useCurrentUser } from '../../auth/CurrentUser';
import { SelectField } from '../../components/Field/Field';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { NoPermission } from '../../components/StatusViews/NoPermission';
import { ErrorState, LoadingState } from '../../components/StatusViews/StatusViews';
import { isLocale, LOCALES } from '../../i18n/locales';
import styles from './OrganizationPage.module.css';

const HTTP_FORBIDDEN = 403;
const LANGUAGE_OPTIONS = LOCALES.map((locale) => ({ value: locale.code, label: locale.name }));

function useChangeDefaultLocale() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setOrganizationDefaultLocale,
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.organization, saved);
      // 沒自己選語言、瀏覽器的語言也不在清單裡的人（包括自己）用的就是這一個：登入狀態跟著換，語言由 useSessionLocale 接手。
      queryClient.setQueryData<SessionUser | null>(queryKeys.session, (current) =>
        current === undefined || current === null ? current : { ...current, organizationLocale: saved.defaultLocale },
      );
    },
  });
}

function Facts({ organization }: { readonly organization: OrganizationProfile }) {
  const { t } = useLingui();
  const facts: readonly (readonly [string, string])[] = [
    [t`名稱`, organization.name],
    [t`時區`, organization.timeZone],
  ];
  return (
    <SettingsSection title={t`基本資料`} description={t`組織的名稱與時區目前還不能修改。`} isContentStart>
      <dl className={styles.facts}>
        {facts.map(([term, value]) => (
          <div key={term} className={styles.fact}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </SettingsSection>
  );
}

function DefaultLanguage({ organization }: { readonly organization: OrganizationProfile }) {
  const { t } = useLingui();
  const change = useChangeDefaultLocale();
  const [failure, setFailure] = useState<string | null>(null);

  function choose(value: string) {
    // 送出中不再送第二次；選單只標 aria-disabled，焦點留得住。
    if (change.isPending || !isLocale(value)) return;
    setFailure(null);
    change.mutate(value, {
      onError: (error) => {
        setFailure(errorMessage(error));
      },
    });
  }

  return (
    <SettingsSection title={t`預設語言`} description={t`沒有自己選語言、瀏覽器的語言也不在清單裡的成員，看到的是這個語言。`}>
      <div className={styles.stack}>
        <SelectField
          label={t`預設語言`}
          isLabelHidden
          value={organization.defaultLocale}
          options={LANGUAGE_OPTIONS}
          aria-disabled={change.isPending || undefined}
          aria-busy={change.isPending || undefined}
          // 網頁的登入狀態不會自己重抓，別人要重新載入頁面才套用新的設定。
          hint={t`成員自己選的語言不受影響；其他成員下次載入頁面時套用。`}
          onChange={choose}
        />
        <FormAlert message={failure} />
      </div>
    </SettingsSection>
  );
}

function OrganizationContent() {
  const { t } = useLingui();
  const organization = useQuery({ queryKey: queryKeys.organization, queryFn: ({ signal }) => getOrganization(signal) });
  if (organization.isPending) return <LoadingState label={t`正在載入組織的資料…`} />;
  if (organization.isLoadingError && isApiError(organization.error) && organization.error.status === HTTP_FORBIDDEN) {
    return <NoPermission message={t`只有組織的擁有者與管理員可以看組織的設定。`} />;
  }
  if (organization.isLoadingError) {
    return (
      <ErrorState
        error={organization.error}
        title={t`組織的資料載入失敗`}
        onRetry={() => {
          void organization.refetch();
        }}
      />
    );
  }
  return (
    <>
      <Facts organization={organization.data} />
      <DefaultLanguage organization={organization.data} />
    </>
  );
}

/**
 * 組織（設定中心，只有組織管理員）：組織的名稱與時區（只讀）、成員預設的介面語言（選了就存）。
 * 不是管理員打了網址：說沒有權限，也不去讀資料（真正的檢查在後端）。
 */
export function OrganizationPage() {
  const { t } = useLingui();
  const user = useCurrentUser();
  if (!isOrganizationAdmin(user)) return <NoPermission message={t`只有組織的擁有者與管理員可以看組織的設定。`} />;
  return <OrganizationContent />;
}
