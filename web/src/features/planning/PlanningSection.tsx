import { t } from '@lingui/core/macro';
import { useId, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from '../../components/Button/Button';
import { EmptyState, ErrorState, LoadingState, RefetchErrorNotice } from '../../components/StatusViews/StatusViews';
import styles from './Planning.module.css';

interface PlanningSectionProps<T> {
  /** 週期或里程碑：h2、新增鈕、空白狀態與錯誤訊息的用字都由它決定（每一句整句翻譯，不拼接）。 */
  readonly kind: 'cycle' | 'milestone';
  readonly query: UseQueryResult<readonly T[]>;
  /** 沒有 item.update 的人沒有新增的入口。 */
  readonly canEdit: boolean;
  readonly emptyHint: string;
  /** 這一節是頁面第一筆內容：標 data-content-start（scripts/ui-audit.js 量高度預算）。 */
  readonly isContentStart?: boolean;
  readonly onAdd: () => void;
  readonly children: (rows: readonly T[]) => ReactNode;
}

/** 每一句整句翻譯（不用「新增」加名稱拼起來）：語序在不同語言不一樣。 */
function textsOf(kind: 'cycle' | 'milestone') {
  const isCycle = kind === 'cycle';
  return {
    title: isCycle ? t`週期` : t`里程碑`,
    add: isCycle ? t`新增週期` : t`新增里程碑`,
    refetchFailed: isCycle ? t`無法更新週期，畫面上可能是舊的。` : t`無法更新里程碑，畫面上可能是舊的。`,
    loading: isCycle ? t`正在載入週期…` : t`正在載入里程碑…`,
    loadFailed: isCycle ? t`週期載入失敗` : t`里程碑載入失敗`,
    empty: isCycle ? t`還沒有週期` : t`還沒有里程碑`,
  };
}

/** 週期與里程碑一節的外框：標題與新增、載入與失敗、空白狀態（先說這裡會有什麼，再給新增）、清單。 */
export function PlanningSection<T>({ kind, query, canEdit, emptyHint, isContentStart = false, onAdd, children }: PlanningSectionProps<T>) {
  const text = textsOf(kind);
  const headingId = useId();
  const rows = query.data;
  const addButton = (size: 'md' | 'sm') =>
    canEdit ? (
      <Button size={size} onClick={onAdd}>
        {text.add}
      </Button>
    ) : undefined;
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.sectionHeader}>
        <h2 id={headingId} className={styles.sectionTitle}>
          {text.title}
        </h2>
        {rows !== undefined && rows.length > 0 && addButton('sm')}
      </div>
      <RefetchErrorNotice query={query} message={text.refetchFailed} />
      {query.isPending && <LoadingState label={text.loading} />}
      {query.isLoadingError && (
        <ErrorState
          error={query.error}
          title={text.loadFailed}
          onRetry={() => {
            void query.refetch();
          }}
        />
      )}
      {rows !== undefined && (
        <div data-content-start={isContentStart || undefined}>
          {rows.length === 0 ? (
            <EmptyState title={text.empty} action={addButton('md')}>
              {emptyHint}
            </EmptyState>
          ) : (
            children(rows)
          )}
        </div>
      )}
    </section>
  );
}
