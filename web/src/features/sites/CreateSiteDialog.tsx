import { useRef, useState, type RefObject, type SubmitEvent } from 'react';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { createSite, linkSiteProject, SITE_NAME_TAKEN, useSiteWrite } from '../../api/sites';
import type { NewSite, Site } from '../../api/siteTypes';
import { CheckboxField } from '../../components/CheckboxField/CheckboxField';
import { Dialog, DialogFormActions } from '../../components/Dialog/Dialog';
import { TextField } from '../../components/Field/Field';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { mapApiErrorToFields } from '../../lib/formErrors';
import { SITE_ERROR_MAPPING, validateSiteUrl } from './siteForm';
import { SiteUrlField } from './SiteUrlField';
import { errorMessage, isApiError } from '../../api/http';
import styles from './CreateSiteDialog.module.css';

interface CreateSiteDialogProps {
  readonly projectKey: string;
  readonly projectName: string;
  /** 專案說明的 Markdown；沒有或還沒載入是 null，這時不給「複製」的選項。 */
  readonly projectDescription: string | null;
  readonly onClose: () => void;
}

interface CreateAndLink {
  readonly isPending: boolean;
  /** 已經建立的網站：連結失敗後再按一次只補連結。 */
  readonly created: Site | null;
  readonly nameError: string | null;
  readonly urlError: string | null;
  readonly formError: string | null;
  readonly submit: (draft: NewSite) => void;
  readonly resetServerError: () => void;
}

/**
 * 先建立、再連結這個專案。連結失敗時網站已經建立了：記下它，再按一次只補連結，不會建出第二個同名的網站。
 */
function useCreateAndLink(projectKey: string, onDone: () => void): CreateAndLink {
  const { t } = useLingui();
  const [created, setCreated] = useState<Site | null>(null);
  const create = useSiteWrite(createSite);
  const link = useSiteWrite((site: Site) => linkSiteProject(site.number, projectKey));
  const mapped = create.isError ? mapApiErrorToFields(create.error, SITE_ERROR_MAPPING) : null;
  const linkErrorText = link.isError ? errorMessage(link.error) : '';
  const linkFailure = link.isError ? t`網站已經建立，但連結這個專案失敗：${linkErrorText}` : null;

  function linkCreated(site: Site) {
    link.mutate(site, { onSuccess: onDone });
  }

  return {
    isPending: create.isPending || link.isPending,
    created,
    nameError: nameErrorOf(create.isError ? create.error : null, mapped?.fieldErrors.name ?? null),
    formError: linkFailure ?? mapped?.formError ?? null,
    urlError: mapped?.fieldErrors.url ?? null,
    resetServerError: () => {
      if (create.isError) create.reset();
    },
    submit: (draft) => {
      if (created !== null) {
        linkCreated(created);
        return;
      }
      create.mutate(draft, {
        onSuccess: (site) => {
          setCreated(site);
          linkCreated(site);
        },
      });
    },
  };
}

function nameErrorOf(error: unknown, mappedMessage: string | null): string | null {
  if (mappedMessage === null) return null;
  // 建立成功、連結失敗之後關掉對話框再開，同名會被擋：告訴使用者網站其實已經在了。
  return isApiError(error) && error.code === SITE_NAME_TAKEN ? t`同名的網站已經在了，可以從「連結網站」選它。` : mappedMessage;
}

function CopyDescriptionField({ checked, onChange }: { readonly checked: boolean; readonly onChange: (checked: boolean) => void }) {
  const { t } = useLingui();
  return (
    <CheckboxField
      label={t`把專案說明複製過去`}
      hint={t`只複製一份，之後兩邊各改各的。`}
      checked={checked}
      onChange={(event) => {
        onChange(event.target.checked);
      }}
    />
  );
}

interface CreateFieldsProps {
  readonly name: string;
  readonly url: string;
  /** 建立好了（只剩補連結）：兩欄都鎖住。 */
  readonly isCreated: boolean;
  readonly nameError: string | undefined;
  readonly urlError: string | undefined;
  readonly nameRef: RefObject<HTMLInputElement | null>;
  readonly urlRef: RefObject<HTMLInputElement | null>;
  readonly onName: (value: string) => void;
  readonly onUrl: (value: string) => void;
}

function CreateFields({ name, url, isCreated, nameError, urlError, nameRef, urlRef, onName, onUrl }: CreateFieldsProps) {
  const { t } = useLingui();
  return (
    <>
      <TextField
        ref={nameRef}
        label={t`名稱`}
        value={name}
        autoComplete="off"
        disabled={isCreated}
        error={nameError}
        onChange={(event) => { onName(event.target.value); }}
      />
      <SiteUrlField ref={urlRef} value={url} disabled={isCreated} error={urlError} onChange={onUrl} />
    </>
  );
}

/** 名稱與網址的輸入、本機檢查的錯誤、焦點；送出前的檢查（checkBeforeSubmit）有問題就把焦點放到那一欄並回傳 false。 */
function useCreateFields(projectName: string) {
  const { t } = useLingui();
  const [name, setName] = useState(projectName);
  const [url, setUrl] = useState('');
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [urlError, setUrlError] = useState<string | undefined>(undefined);
  const nameRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  return {
    name,
    url,
    nameError,
    urlError,
    nameRef,
    urlRef,
    changeName: (value: string) => {
      setName(value);
      setNameError(undefined);
    },
    changeUrl: (value: string) => {
      setUrl(value);
      setUrlError(undefined);
    },
    checkBeforeSubmit: (isCreated: boolean): boolean => {
      // 建立好了只剩補連結：不再檢查名稱與網址。
      if (isCreated) return true;
      const urlProblem = validateSiteUrl(url);
      setUrlError(urlProblem);
      if (urlProblem !== undefined) {
        urlRef.current?.focus();
        return false;
      }
      if (name.trim() !== '') return true;
      setNameError(t`請填網站名稱。`);
      nameRef.current?.focus();
      return false;
    },
  };
}

/**
 * 從專案的資訊頁建立網站：名稱預先填專案名稱、網址空著（選填），專案有說明時可以勾「把專案說明複製過去」（預設勾）。
 * 建立後連結這個專案，留在資訊頁。
 */
export function CreateSiteDialog({ projectKey, projectName, projectDescription, onClose }: CreateSiteDialogProps) {
  const { t } = useLingui();
  const [copies, setCopies] = useState(true);
  const fields = useCreateFields(projectName);
  const flow = useCreateAndLink(projectKey, onClose);
  const close = flow.isPending ? () => undefined : onClose;
  const hasDescription = projectDescription !== null && projectDescription.trim() !== '';
  const isCreated = flow.created !== null;

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (flow.isPending || !fields.checkBeforeSubmit(isCreated)) return;
    const url = fields.url.trim();
    flow.submit({
      name: fields.name.trim(),
      ...(url === '' ? {} : { url }),
      ...(hasDescription && copies ? { description: projectDescription } : {}),
    });
  }

  return (
    <Dialog title={t`建立網站`} description={t`建立後連到 ${projectName}。網站屬於整個組織，之後其他專案與項目也能連過來。`} onClose={close}>
      <form className={styles.form} noValidate onSubmit={handleSubmit}>
        <CreateFields
          name={fields.name}
          url={fields.url}
          isCreated={isCreated}
          nameError={fields.nameError ?? flow.nameError ?? undefined}
          urlError={fields.urlError ?? flow.urlError ?? undefined}
          nameRef={fields.nameRef}
          urlRef={fields.urlRef}
          onName={(value) => { fields.changeName(value); flow.resetServerError(); }}
          onUrl={(value) => { fields.changeUrl(value); flow.resetServerError(); }}
        />
        {hasDescription && !isCreated && <CopyDescriptionField checked={copies} onChange={setCopies} />}
        <FormAlert message={flow.formError} />
        <DialogFormActions
          submitLabel={isCreated ? t`連結專案` : t`建立並連結`}
          pendingLabel={isCreated ? t`連結中…` : t`建立中…`}
          isPending={flow.isPending}
          keepsFocusWhilePending
          onCancel={close}
        />
      </form>
    </Dialog>
  );
}
