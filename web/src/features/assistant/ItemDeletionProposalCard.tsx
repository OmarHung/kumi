import { ph } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import type { ItemDeletionProposal } from '../../api/aiTypes';
import { useDecideItemDeletionProposal, useItemDeletionProposal } from '../../api/itemRevisionProposals';
import { errorMessage, isApiError } from '../../api/http';
import { Button } from '../../components/Button/Button';
import { Notice } from '../../components/Notice/Notice';
import { formatInstant } from '../../domain/time';
import { itemPagePath, projectPagePath } from '../work-items/itemLinks';
import { closedText, deleteAccessibleName, deleteLabel, dismissedText } from './proposalText';
import styles from './ProposalCard.module.css';
import { listSeparator } from '../../domain/listText';

const CLOSED_CODE = 'ai.item_deletion_proposal_closed';

function failureText(error: unknown): string | null {
  if (error === null || error === undefined) return null;
  if (isApiError(error) && error.code === CLOSED_CODE) return closedText();
  return errorMessage(error);
}

function PendingBody({ proposal }: { readonly proposal: ItemDeletionProposal }) {
  const { t } = useLingui();
  const { apply, dismiss } = useDecideItemDeletionProposal(proposal);
  const isWorking = apply.isPending || dismiss.isPending;
  return (
    <>
      {proposal.reason !== null && <p className={styles.draftMeta}>{proposal.reason}</p>}
      <ol className={styles.drafts}>
        {proposal.items.map((item) => (
          <li key={item.itemKey} className={styles.draft}>
            <p className={styles.draftTitle}>
              <Link to={itemPagePath(proposal.projectKey, item.itemKey)} className={styles.code}>
                {item.itemKey}
              </Link>{' '}
              {item.title}
            </p>
          </li>
        ))}
      </ol>
      <div className={styles.actions}>
        <Button
          variant="danger"
          size="sm"
          aria-label={apply.isPending ? undefined : deleteAccessibleName(proposal.items.map((item) => item.itemKey))}
          aria-disabled={isWorking || undefined}
          onClick={() => {
            if (isWorking) return;
            dismiss.reset();
            apply.mutate();
          }}
        >
          {apply.isPending ? t`刪除中…` : deleteLabel(proposal.items.length)}
        </Button>
        <Button
          size="sm"
          aria-disabled={isWorking || undefined}
          onClick={() => {
            if (isWorking) return;
            apply.reset();
            dismiss.mutate();
          }}
        >
          {t`不要`}
        </Button>
      </div>
      <Notice tone="danger">{failureText(apply.error ?? dismiss.error)}</Notice>
    </>
  );
}

function DeletedSummary({ proposal }: { readonly proposal: ItemDeletionProposal }) {
  const { t } = useLingui();
  const when = proposal.decidedAt === null ? '' : formatInstant(proposal.decidedAt);
  if (proposal.deletedKeys.length === 0) {
    return <p className={styles.summary}>{when === '' ? t`沒有刪除任何項目` : t`沒有刪除任何項目 · ${when}`}</p>;
  }
  return (
    <p className={styles.summary}>
      {t`已刪除`}{' '}
      {proposal.deletedKeys.map((key, index) => (
        <span key={key}>
          {index > 0 && listSeparator()}
          {key}
        </span>
      ))}
      <Trans>
        ，可以在<Link to={`${projectPagePath(proposal.projectKey)}/deleted`}>「已刪除」</Link>復原
      </Trans>
      {when !== '' && ` · ${when}`}
    </p>
  );
}

function ClosedBody({ proposal }: { readonly proposal: ItemDeletionProposal }) {
  if (proposal.status === 'applied') {
    return (
      <>
        <DeletedSummary proposal={proposal} />
        {proposal.error !== null && <Notice tone="warning">{proposal.error}</Notice>}
      </>
    );
  }
  return <p className={styles.status}>{dismissedText(proposal.decidedAt)}</p>;
}

/**
 * 助理的 propose_item_deletions：列出要刪的項目，按「刪除」才以自己的身分批次刪除（軟刪除，能在「已刪除」復原；
 * internal/HANDOFF-ai-revise.md 第 7 節）。
 */
export function ItemDeletionProposalCard({ proposalId }: { readonly proposalId: string }) {
  const { t } = useLingui();
  const query = useItemDeletionProposal(proposalId);
  // 背景重讀失敗時 data 還在、status 卻是 error：有資料就照舊顯示，只有完全沒資料才換成讀不到。
  const proposal: ItemDeletionProposal | undefined = query.data;
  if (proposal === undefined) {
    if (query.isError) return <Notice tone="warning">{t`讀不到這份刪除建議：${ph({ error: errorMessage(query.error) })}`}</Notice>;
    return <p className={styles.loading}>{t`正在載入刪除建議…`}</p>;
  }
  const projectKey = proposal.projectKey;
  const count = proposal.items.length;
  return (
    <section className={styles.card} aria-label={t`刪除建議 ${projectKey}`}>
      <p className={styles.title}>{t`建議刪除 ${count} 個項目（${projectKey}）`}</p>
      {proposal.status === 'pending' && <PendingBody proposal={proposal} />}
      <div role="status">{proposal.status !== 'pending' && <ClosedBody proposal={proposal} />}</div>
    </section>
  );
}
