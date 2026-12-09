import { i18n } from '@lingui/core';
import { useLingui } from '@lingui/react/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { setLocalePreference } from '../../api/account';
import { errorMessage } from '../../api/http';
import { queryKeys } from '../../api/queryKeys';
import type { SessionUser } from '../../api/types';
import { useCurrentUser } from '../../auth/CurrentUser';
import { SelectField } from '../../components/Field/Field';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import type { SelectOption } from '../../components/Select/Select';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { applyLocale } from '../../i18n/applyLocale';
import { resolveLocale } from '../../i18n/localeResolution';
import { firstSupportedLocale, isLocale, LOCALES, localeName, type Locale } from '../../i18n/locales';
import { invalidateAfterLocaleChange } from '../../i18n/useSessionLocale';
import styles from './AccountPage.module.css';

/** 「跟著瀏覽器」在選單裡的值：不是任何語系代碼。 */
const FOLLOW_BROWSER = '';

/**
 * 存下偏好、更新登入狀態的快取、換語言，最後讓伺服器回的文字重抓。
 * 先存再換：存失敗時畫面與選單都維持原本的語言；換成功了才算完成。
 * 快取要在換語言之前更新：換語言會讓整棵重新掛載（LocaleBoundary），重新掛上的 useSessionLocale 讀到舊偏好會把語言換回去。
 */
function useChangeLocalePreference(user: SessionUser) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (locale: Locale | null) => {
      const saved = await setLocalePreference(locale);
      // 送出期間還在飛的登入狀態請求帶的是舊偏好：先取消，免得它晚到把剛存的覆蓋掉。
      await queryClient.cancelQueries({ queryKey: queryKeys.session });
      queryClient.setQueryData<SessionUser | null>(queryKeys.session, (current) =>
        current === undefined || current === null ? current : { ...current, localePreference: saved.localePreference },
      );
      const target = resolveLocale({
        preference: saved.localePreference,
        browserLanguages: globalThis.navigator.languages,
        organizationLocale: user.organizationLocale,
      });
      const isChanged = target !== i18n.locale;
      await applyLocale(target);
      return { isChanged };
    },
    onSuccess: async ({ isChanged }) => {
      // 算出來的語言沒變（例如從「繁中」改成「跟著瀏覽器」而瀏覽器也是繁中）時，伺服器回的文字不用重抓。
      if (isChanged) await invalidateAfterLocaleChange(queryClient);
    },
  });
}

/**
 * 「語言」：自己的介面語言。選了立刻存、立刻換（不重新整理頁面，不用按儲存）；第一個選項「跟著瀏覽器」，
 * 其餘的名稱用那個語言自己的寫法，不懂目前介面語言的人也找得到自己的。失敗時選單回到原本的值並說明原因。
 */
export function LanguageSection() {
  const { t } = useLingui();
  const user = useCurrentUser();
  const change = useChangeLocalePreference(user);
  const [failure, setFailure] = useState<string | null>(null);

  const options: readonly SelectOption[] = [
    { value: FOLLOW_BROWSER, label: t`跟著瀏覽器` },
    ...LOCALES.map((locale) => ({ value: locale.code, label: locale.name })),
  ];
  const browserLocale = firstSupportedLocale(globalThis.navigator.languages);
  // 說明現在實際是哪一種：跟著瀏覽器時，瀏覽器的語言不在清單裡就是組織的預設。
  const hint = userHint();

  function userHint(): string {
    if (user.localePreference !== null) return t`這是你自己的設定，在任何瀏覽器登入都一樣。`;
    if (browserLocale !== null) {
      const language = localeName(browserLocale);
      return t`目前依瀏覽器的語言顯示：${language}。`;
    }
    const language = localeName(user.organizationLocale);
    return t`瀏覽器的語言不在清單裡，目前使用組織的預設語言：${language}。`;
  }

  function choose(value: string) {
    // 送出中不再送第二次（兩個請求的回應可能亂序，後到的舊值會蓋掉新的）。選單只標 aria-disabled：焦點留得住。
    if (change.isPending) return;
    setFailure(null);
    change.mutate(isLocale(value) ? value : null, {
      onError: (error) => {
        setFailure(errorMessage(error));
      },
    });
  }

  return (
    <SettingsSection title={t`語言`} description={t`選了立刻生效，不用按儲存。`}>
      <SelectField
        label={t`語言`}
        isLabelHidden
        className={styles.languageField}
        value={user.localePreference ?? FOLLOW_BROWSER}
        options={options}
        aria-disabled={change.isPending || undefined}
        aria-busy={change.isPending || undefined}
        hint={hint}
        onChange={choose}
      />
      <FormAlert message={failure} />
    </SettingsSection>
  );
}
