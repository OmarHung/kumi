import { useRef, useState, type RefObject, type SubmitEvent } from 'react';
import { useLingui } from '@lingui/react/macro';
import { useNavigate } from 'react-router';
import { createSite, sitePagePath, SITE_NAME_MAX, updateSite, useSiteWrite } from '../../api/sites';
import type { Site, SitePatch } from '../../api/siteTypes';
import { Dialog, DialogFormActions } from '../../components/Dialog/Dialog';
import { TextField } from '../../components/Field/Field';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { firstInvalidField, hasErrors, mapApiErrorToFields, type FieldErrors } from '../../lib/formErrors';
import { SiteUrlField } from './SiteUrlField';
import { SITE_ERROR_MAPPING, SITE_FIELDS, validateSite, type SiteField } from './siteForm';
import styles from './Sites.module.css';

interface SiteFormDialogProps {
  /** 沒給是新增；給了是改這個網站的名稱與網址。 */
  readonly site?: Site;
  readonly onClose: () => void;
}

function useSiteSubmit(site: Site | undefined, onClose: () => void) {
  const navigate = useNavigate();
  const create = useSiteWrite(createSite);
  const update = useSiteWrite((patch: SitePatch) => updateSite(site?.number ?? 0, patch));
  const mutation = site === undefined ? create : update;
  return {
    isPending: mutation.isPending,
    error: mutation.isError ? mutation.error : null,
    reset: mutation.reset,
    submit: (name: string, url: string) => {
      const nextUrl = url.trim() === '' ? null : url.trim();
      if (site === undefined) {
        create.mutate(nextUrl === null ? { name } : { name, url: nextUrl }, {
          onSuccess: (saved) => void navigate(sitePagePath(saved.number)),
        });
        return;
      }
      // 只送有變的欄位（只改名稱就不碰網址，別人剛改的網址不會被蓋回去）；都沒變就關上、不送。
      const patch: SitePatch = {
        ...(name === site.name ? {} : { name }),
        ...(nextUrl === site.url ? {} : { url: nextUrl }),
      };
      if (Object.keys(patch).length === 0) {
        onClose();
        return;
      }
      update.mutate(patch, { onSuccess: onClose });
    },
  };
}

/** 本機檢查的錯誤優先；沒有才用伺服器退回的。 */
function mergedErrors(local: FieldErrors<SiteField>, server: FieldErrors<SiteField> | undefined): FieldErrors<SiteField> {
  return { name: local.name ?? server?.name, url: local.url ?? server?.url };
}

interface FieldsProps {
  readonly name: string;
  readonly url: string;
  readonly errors: FieldErrors<SiteField>;
  readonly nameRef: RefObject<HTMLInputElement | null>;
  readonly urlRef: RefObject<HTMLInputElement | null>;
  readonly onName: (value: string) => void;
  readonly onUrl: (value: string) => void;
}

function SiteFields({ name, url, errors, nameRef, urlRef, onName, onUrl }: FieldsProps) {
  const { t } = useLingui();
  return (
    <>
      <TextField
        ref={nameRef}
        label={t`名稱`}
        value={name}
        maxLength={SITE_NAME_MAX}
        autoComplete="off"
        error={errors.name}
        onChange={(event) => { onName(event.target.value); }}
      />
      <SiteUrlField ref={urlRef} value={url} error={errors.url} onChange={onUrl} />
    </>
  );
}

/**
 * 新增網站（建立後到新網站的頁面），或改名稱與網址。422 與 409 掛在對應的欄位上；
 * 送出中不讓 Esc 或「取消」關掉，結果才不會沒人看到。
 */
export function SiteFormDialog({ site, onClose }: SiteFormDialogProps) {
  const { t } = useLingui();
  const isEditing = site !== undefined;
  const [name, setName] = useState(site?.name ?? '');
  const [url, setUrl] = useState(site?.url ?? '');
  const [localErrors, setLocalErrors] = useState<FieldErrors<SiteField>>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const submission = useSiteSubmit(site, onClose);
  const mapped = submission.error === null ? null : mapApiErrorToFields(submission.error, SITE_ERROR_MAPPING);
  const errors = mergedErrors(localErrors, mapped?.fieldErrors);
  const close = submission.isPending ? () => undefined : onClose;

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const problems = validateSite(name, url);
    setLocalErrors(problems);
    if (hasErrors(problems)) {
      (firstInvalidField(SITE_FIELDS, problems) === 'url' ? urlRef : nameRef).current?.focus();
      return;
    }
    submission.submit(name.trim(), url);
  }

  function edit(setter: (value: string) => void, field: SiteField, value: string) {
    setter(value);
    setLocalErrors((current) => ({ ...current, [field]: undefined }));
    if (submission.error !== null) submission.reset();
  }

  return (
    <Dialog title={isEditing ? t`改名稱與網址` : t`新增網站`} description={isEditing ? undefined : t`一個網站一頁：寫網址、主機、部署方式，案子與維運的項目都能連過來。`} onClose={close}>
      <form className={styles.form} noValidate onSubmit={handleSubmit}>
        <FormAlert message={mapped?.formError ?? null} />
        <SiteFields
          name={name}
          url={url}
          errors={errors}
          nameRef={nameRef}
          urlRef={urlRef}
          onName={(value) => { edit(setName, 'name', value); }}
          onUrl={(value) => { edit(setUrl, 'url', value); }}
        />
        <DialogFormActions submitLabel={isEditing ? t`儲存` : t`建立`} pendingLabel={isEditing ? t`儲存中…` : t`建立中…`} isPending={submission.isPending} keepsFocusWhilePending onCancel={close} />
      </form>
    </Dialog>
  );
}
