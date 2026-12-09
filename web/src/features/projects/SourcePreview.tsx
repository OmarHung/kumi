import { t } from '@lingui/core/macro';
import type { UseQueryResult } from '@tanstack/react-query';
import { errorMessage } from '../../api/http';
import type { BlueprintPreview } from '../../api/types';
import { Notice } from '../../components/Notice/Notice';
import { BlueprintIssueList } from '../blueprint-file/BlueprintIssueList';
import { splitBlueprintIssues, type BlueprintIssue } from '../blueprint-file/blueprintIssues';
import { TemplatePreview } from './TemplatePreview';
import styles from './TemplateField.module.css';

interface SourcePreviewProps {
  readonly id: string;
  readonly query: UseQueryResult<BlueprintPreview>;
  /** 問題清單的主詞：「藍圖檔」「來源專案的藍圖」。 */
  readonly subject: string;
  /** 送出時才發現的問題（預覽沒擋到的）；預覽自己失敗時用預覽的。 */
  readonly submitIssues: readonly BlueprintIssue[];
}

/** 預覽的結構（id 的那一塊）真的畫出來了嗎：欄位的 aria-describedby 只在這時候指過去，不指到不存在的 id。 */
export function isPreviewShown(query: UseQueryResult<BlueprintPreview>, submitIssues: readonly BlueprintIssue[]): boolean {
  return !query.isError && submitIssues.length === 0 && query.data !== undefined;
}

function PreviewBody({ id, query, subject, submitIssues }: SourcePreviewProps) {
  if (query.isError) {
    const { issues, rest } = splitBlueprintIssues(query.error);
    if (issues.length > 0) return <BlueprintIssueList issues={issues} subject={subject} />;
    return <Notice tone="danger">{errorMessage(rest ?? query.error)}</Notice>;
  }
  if (submitIssues.length > 0) return <BlueprintIssueList issues={submitIssues} subject={subject} />;
  // 只在還沒有資料時才是讀取中：已經有預覽時背景重抓不把它換掉（版面會跳）。
  if (query.data === undefined) return query.isFetching ? <p aria-hidden="true" className={styles.loading}>{t`正在讀取藍圖…`}</p> : null;
  return <TemplatePreview id={id} template={query.data} />;
}

/**
 * 藍圖檔或來源專案的預覽：讀取中一行字、成功畫結構、失敗逐條列出藍圖的問題（不是藍圖的問題就是一則說明）。
 * 讀取中的說明走一直在的 aria-live 區塊（docs/design/08-interaction.md），所以這個元件在還沒有來源時也要掛著；
 * 區塊視覺上隱藏、不佔版面（畫面上看的是上面那一行字）。
 */
export function SourcePreview(props: SourcePreviewProps) {
  const isLoading = !props.query.isError && props.submitIssues.length === 0 && props.query.data === undefined && props.query.isFetching;
  return (
    <>
      <p aria-live="polite" className="visually-hidden">{isLoading ? t`正在讀取藍圖…` : ''}</p>
      <PreviewBody {...props} />
    </>
  );
}
