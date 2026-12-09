import { t } from '@lingui/core/macro';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { errorMessage } from '../../api/http';
import { Notice } from '../../components/Notice/Notice';
import styles from './ProposalCard.module.css';

interface ProposalShellProps<T> {
  readonly query: UseQueryResult<T>;
  /** 是哪一種建議：讀不到、載入中的文字依它寫（整句各自翻譯，不拼名詞）。 */
  readonly kind: 'projectChange' | 'itemRestore' | 'action' | 'comment' | 'planning';
  readonly children: (proposal: T) => ReactNode;
}

function failedText(kind: ProposalShellProps<unknown>['kind'], reason: string): string {
  switch (kind) {
    case 'projectChange':
      return t`讀不到這份專案變更建議：${reason}`;
    case 'itemRestore':
      return t`讀不到這份復原建議：${reason}`;
    case 'comment':
      return t`讀不到這份留言建議：${reason}`;
    case 'planning':
      return t`讀不到這份週期與里程碑建議：${reason}`;
    case 'action':
      return t`讀不到這份動作建議：${reason}`;
  }
}

function loadingText(kind: ProposalShellProps<unknown>['kind']): string {
  switch (kind) {
    case 'projectChange':
      return t`正在載入專案變更建議…`;
    case 'itemRestore':
      return t`正在載入復原建議…`;
    case 'comment':
      return t`正在載入留言建議…`;
    case 'planning':
      return t`正在載入週期與里程碑建議…`;
    case 'action':
      return t`正在載入動作建議…`;
  }
}

/** 新種類的建議卡片共用的載入與讀不到：背景重讀失敗時 data 還在，有資料就照舊顯示。 */
export function ProposalShell<T>({ query, kind, children }: ProposalShellProps<T>) {
  if (query.data === undefined) {
    if (query.isError) return <Notice tone="warning">{failedText(kind, errorMessage(query.error))}</Notice>;
    return <p className={styles.loading}>{loadingText(kind)}</p>;
  }
  return <>{children(query.data)}</>;
}
