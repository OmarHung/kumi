import { ph } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { MemberChange, MemberProposal } from '../../api/aiTypes';
import { useDecideMemberProposal, useMemberProposal } from '../../api/memberProposals';
import { errorMessage, isApiError } from '../../api/http';
import { Button } from '../../components/Button/Button';
import { Notice } from '../../components/Notice/Notice';
import { appliedText, closedText, dismissedText, memberChangeText } from './proposalText';
import styles from './ProposalCard.module.css';

const CLOSED_CODE = 'ai.member_proposal_closed';

function failureText(error: unknown): string {
  if (isApiError(error) && error.code === CLOSED_CODE) return closedText();
  return errorMessage(error);
}

function ChangeList({ changes }: { readonly changes: readonly MemberChange[] }) {
  return (
    <ol className={styles.drafts}>
      {changes.map((change) => (
        <li key={change.personId} className={styles.draft}>
          <p className={styles.draftTitle}>{change.displayName}</p>
          <p className={styles.draftMeta}>{memberChangeText(change)}</p>
        </li>
      ))}
    </ol>
  );
}

function PendingBody({ proposal }: { readonly proposal: MemberProposal }) {
  const { t } = useLingui();
  const { apply, dismiss } = useDecideMemberProposal(proposal);
  const isWorking = apply.isPending || dismiss.isPending;
  const failure: unknown = apply.error ?? dismiss.error;
  return (
    <>
      <ChangeList changes={proposal.changes} />
      <div className={styles.actions}>
        <Button
          variant="primary"
          size="sm"
          aria-disabled={isWorking || undefined}
          onClick={() => {
            if (isWorking) return;
            dismiss.reset();
            apply.mutate();
          }}
        >
          {apply.isPending ? t`套用中…` : t`套用`}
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
      <Notice tone="danger">{failure === null || failure === undefined ? null : failureText(failure)}</Notice>
    </>
  );
}

function ClosedBody({ proposal }: { readonly proposal: MemberProposal }) {
  if (proposal.status === 'applied') {
    return (
      <>
        <p className={styles.summary}>{appliedText(proposal.decidedAt)}</p>
        {proposal.error !== null && <Notice tone="warning">{proposal.error}</Notice>}
      </>
    );
  }
  return <p className={styles.status}>{dismissedText(proposal.decidedAt)}</p>;
}

/**
 * 助理的 propose_member_changes：列出要加入、改角色、移出的成員，按「套用」才以自己的身分寫入
 * （internal/HANDOFF-ai-assign.md 第 9 節）。
 */
export function MemberProposalCard({ proposalId }: { readonly proposalId: string }) {
  const { t } = useLingui();
  const query = useMemberProposal(proposalId);
  // 背景重讀失敗時 data 還在、status 卻是 error：有資料就照舊顯示，只有完全沒資料才換成讀不到。
  const proposal: MemberProposal | undefined = query.data;
  if (proposal === undefined) {
    if (query.isError) return <Notice tone="warning">{t`讀不到這份成員建議：${ph({ error: errorMessage(query.error) })}`}</Notice>;
    return <p className={styles.loading}>{t`正在載入成員建議…`}</p>;
  }
  const projectKey = proposal.projectKey;
  return (
    <section className={styles.card} aria-label={t`成員建議 ${projectKey}`}>
      <p className={styles.title}>{t`建議成員變動（${projectKey}）`}</p>
      {proposal.status === 'pending' && <PendingBody proposal={proposal} />}
      <div role="status">{proposal.status !== 'pending' && <ClosedBody proposal={proposal} />}</div>
    </section>
  );
}
