import { useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import type { CommentChange, CommentProposal } from '../../api/aiTypes';
import { useCommentProposal, useDecideCommentProposal } from '../../api/commentProposals';
import { Icon } from '../../components/Icon/Icon';
import { Markdown } from '../../components/Markdown/Markdown';
import { Notice } from '../../components/Notice/Notice';
import { formatInstant } from '../../domain/time';
import { appliedText, dismissedText } from './proposalText';
import { itemPagePath } from '../work-items/itemLinks';
import { ClosedByOtherNotice, ProposalActions } from './ProposalActions';
import { ProposalShell } from './ProposalShell';
import styles from './ProposalCard.module.css';

const NO_MENTIONS: ReadonlyMap<string, string> = new Map();

/** 一則留言的作者與時間。 */
function commentMeta(change: CommentChange): string {
  const author = change.authorName;
  const when = formatInstant(change.commentedAt);
  return `${author} · ${when}`;
}

function ChangeList({ projectKey, changes, showResult = false }: { readonly projectKey: string; readonly changes: readonly CommentChange[]; readonly showResult?: boolean }) {
  const { t } = useLingui();
  return (
    <ol className={styles.drafts}>
      {changes.map((change) => (
        <li key={`${change.itemKey}:${change.commentId}`} className={styles.draft}>
          <p className={styles.draftTitle}>
            {change.action === 'edit' ? t`編輯留言 · ` : change.action === 'delete' ? t`刪除留言 · ` : t`復原留言 · `}
            <Link to={itemPagePath(projectKey, change.itemKey)} className={styles.code}>
              {change.itemKey}
            </Link>
          </p>
          <p className={styles.draftMeta}>{commentMeta(change)}</p>
          {change.excerpt === null ? (
            <p className={styles.draftMeta}>{t`（已刪除，看不到內容）`}</p>
          ) : (
            <blockquote className={styles.quote}>{change.excerpt}</blockquote>
          )}
          {change.action === 'edit' && change.body !== null && (
            <>
              <p className={styles.draftMeta}>{t`改成`}</p>
              <blockquote className={styles.quote}>
                <Markdown text={change.body} mentionNames={NO_MENTIONS} hasAttachments={false} linkHosts="always" />
              </blockquote>
            </>
          )}
          {change.error !== null && <Notice tone="warning">{change.error}</Notice>}
          {showResult && change.error === null && (
            <p className={styles.entryResult}>
              <Icon name="check" />
              <span>{t`已套用`}</span>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function PendingBody({ proposal }: { readonly proposal: CommentProposal }) {
  const { t } = useLingui();
  const { apply, dismiss } = useDecideCommentProposal(proposal);
  return (
    <>
      <ChangeList projectKey={proposal.projectKey} changes={proposal.changes} />
      <ProposalActions apply={apply} dismiss={dismiss} applyLabel={t`套用`} busyLabel={t`套用中…`} closedCode="ai.comment_proposal_closed" />
    </>
  );
}

function ClosedBody({ proposal }: { readonly proposal: CommentProposal }) {
  if (proposal.status === 'dismissed') return <p className={styles.status}>{dismissedText(proposal.decidedAt)}</p>;
  return (
    <>
      <p className={styles.summary}>{appliedText(proposal.decidedAt)}</p>
      <ChangeList projectKey={proposal.projectKey} changes={proposal.changes} showResult />
      {proposal.error !== null && <Notice tone="warning">{proposal.error}</Notice>}
    </>
  );
}

function LoadedCard({ proposal }: { readonly proposal: CommentProposal }) {
  const { t } = useLingui();
  const projectKey = proposal.projectKey;
  const count = proposal.changes.length;
  return (
    <section className={styles.card} aria-label={t`留言建議 ${projectKey}`}>
      <p className={styles.title}>{t`建議處理 ${count} 則留言（${projectKey}）`}</p>
      {proposal.status === 'pending' && <PendingBody proposal={proposal} />}
      <div role="status">
        {proposal.status !== 'pending' && <ClosedByOtherNotice proposalId={proposal.id} />}
        {proposal.status === 'applying' && <p className={styles.status}>{t`套用中…`}</p>}
        {(proposal.status === 'applied' || proposal.status === 'dismissed') && <ClosedBody proposal={proposal} />}
      </div>
    </section>
  );
}

/** 助理的 propose_comment_changes：編輯、刪除、復原留言，按「套用」才以自己的身分寫入（internal/HANDOFF-ai-coverage.md 第 5.5 節）。 */
export function CommentProposalCard({ proposalId }: { readonly proposalId: string }) {
  const query = useCommentProposal(proposalId);
  return (
    <ProposalShell query={query} kind="comment">
      {(proposal) => <LoadedCard proposal={proposal} />}
    </ProposalShell>
  );
}
