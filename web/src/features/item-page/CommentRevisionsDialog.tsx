import { ph } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { useCommentRevisions } from '../../api/queries';
import type { Activity } from '../../api/types';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { Dialog, DialogActions } from '../../components/Dialog/Dialog';
import { Markdown } from '../../components/Markdown/Markdown';
import { Skeleton } from '../../components/Skeleton/Skeleton';
import { ErrorState } from '../../components/StatusViews/StatusViews';
import { formatInstant } from '../../domain/time';
import { useMentionNames } from './useMentionNames';
import timeline from './ActivitySection.module.css';
import styles from './CommentEntry.module.css';

interface RevisionsProps {
  readonly itemKey: string;
  readonly activity: Activity;
}

function RevisionList({ itemKey, activity }: RevisionsProps) {
  const { t } = useLingui();
  const query = useCommentRevisions(itemKey, activity.id);
  const mentionNames = useMentionNames();
  if (query.isPending) {
    return <Skeleton label={t`正在載入版本…`} variant="text" />;
  }
  if (query.data === undefined) {
    return (
      <ErrorState
        error={query.error}
        title={t`版本載入失敗`}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  return (
    <ol className={styles.revisions} aria-label={t({ message: '版本', context: '留言的版本清單' })}>
      {query.data.items.map((revision) => (
        <li key={revision.number} className={styles.revision}>
          <p className={styles.revisionHead}>
            <span className={styles.revisionNumber}>{t`第 ${ph({ revisionNumber: revision.number })} 版`}</span>
            <time dateTime={revision.at}>{formatInstant(revision.at)}</time>
            {revision.isCurrent && <Badge tone="accent">{t`目前`}</Badge>}
          </p>
          <div className={timeline.comment}>
            <Markdown text={revision.body} mentionNames={mentionNames} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** 「留言的版本」：新的在前，第一筆是現在的內容；沒有「還原到這個版本」（HANDOFF-comment-edit 第 2 節第 14 點）。 */
function RevisionsDialog({ itemKey, activity, onClose }: RevisionsProps & { readonly onClose: () => void }) {
  const { t } = useLingui();
  const authorName = activity.actor.displayName;
  return (
    <Dialog title={t`留言的版本`} description={t`${authorName} 的留言，新的在前。`} onClose={onClose} size="lg">
      <RevisionList itemKey={itemKey} activity={activity} />
      <DialogActions>
        <Button onClick={onClose}>{t({ message: '關閉', context: '對話框的按鈕' })}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** 時間後面的「已編輯」：小的文字按鈕，滑過看編輯的時間，按了開版本的對話框。刪除的留言不顯示（呼叫端擋）。 */
export function EditedMark({ itemKey, activity }: RevisionsProps) {
  const { t } = useLingui();
  const [isOpen, setIsOpen] = useState(false);
  const { editedAt } = activity;
  if (editedAt === null) return null;
  const editedTime = formatInstant(editedAt);
  const authorName = activity.actor.displayName;
  return (
    <>
      <span className={styles.editedSeparator} aria-hidden="true">
        ・
      </span>
      <button
        type="button"
        className={styles.editedButton}
        title={t`編輯於 ${editedTime}`}
        // 名稱以看得見的字開頭（label in name），後面補是哪一則：一串留言裡有好幾顆。
        aria-label={t`已編輯（查看 ${authorName} 的留言的版本）`}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t`已編輯`}
      </button>
      {isOpen && (
        <RevisionsDialog
          itemKey={itemKey}
          activity={activity}
          onClose={() => {
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
}
