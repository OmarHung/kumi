import { useLingui } from '@lingui/react/macro';
import type { PlanningChange, PlanningProposal } from '../../api/aiTypes';
import { useDecidePlanningProposal, usePlanningProposal } from '../../api/planningProposals';
import { Notice } from '../../components/Notice/Notice';
import { appliedText, dismissedText } from './proposalText';
import { planningHeading, planningLine } from './planningRows';
import { ClosedByOtherNotice, ProposalActions } from './ProposalActions';
import { ProposalShell } from './ProposalShell';
import styles from './ProposalCard.module.css';

function ChangeList({ changes }: { readonly changes: readonly PlanningChange[] }) {
  const { t } = useLingui();
  return (
    <ol className={styles.drafts}>
      {changes.map((change, index) => {
        const line = planningLine(change);
        return (
          // 同一份建議裡可以有好幾筆新增，沒有別的穩定的鍵；清單不會重排。
          <li key={`${String(index)}:${change.target}`} className={styles.draft}>
            <p className={styles.draftTitle}>{planningHeading(change)}</p>
            <p className={styles.draftMeta}>
              {line.before !== null && (
                <>
                  <span className={styles.before}>{line.before}</span>
                  <span className="visually-hidden"> {t({ message: '改成', context: '畫面閱讀器：修改前後的值之間' })} </span>
                  <span aria-hidden="true" className={styles.arrow}>
                    {' → '}
                  </span>
                </>
              )}
              <span className={styles.after}>{line.after}</span>
            </p>
            {line.note !== null && <p className={styles.draftMeta}>{line.note}</p>}
            {change.error !== null && <Notice tone="warning">{change.error}</Notice>}
          </li>
        );
      })}
    </ol>
  );
}

function PendingBody({ proposal }: { readonly proposal: PlanningProposal }) {
  const { t } = useLingui();
  const { apply, dismiss } = useDecidePlanningProposal(proposal);
  return (
    <>
      {proposal.reason !== null && <p className={styles.draftMeta}>{proposal.reason}</p>}
      <ChangeList changes={proposal.changes} />
      <ProposalActions apply={apply} dismiss={dismiss} applyLabel={t`套用`} busyLabel={t`套用中…`} closedCode="ai.planning_proposal_closed" />
    </>
  );
}

function ClosedBody({ proposal }: { readonly proposal: PlanningProposal }) {
  if (proposal.status === 'dismissed') return <p className={styles.status}>{dismissedText(proposal.decidedAt)}</p>;
  return (
    <>
      <p className={styles.summary}>{appliedText(proposal.decidedAt)}</p>
      <ChangeList changes={proposal.changes} />
      {proposal.error !== null && <Notice tone="warning">{proposal.error}</Notice>}
    </>
  );
}

function LoadedCard({ proposal }: { readonly proposal: PlanningProposal }) {
  const { t } = useLingui();
  const projectKey = proposal.projectKey;
  return (
    <section className={styles.card} aria-label={t`週期與里程碑建議 ${projectKey}`}>
      <p className={styles.title}>{t`建議調整週期與里程碑（${projectKey}）`}</p>
      {proposal.status === 'pending' && <PendingBody proposal={proposal} />}
      <div role="status">
        {proposal.status !== 'pending' && <ClosedByOtherNotice proposalId={proposal.id} />}
        {proposal.status === 'applying' && <p className={styles.status}>{t`套用中…`}</p>}
        {(proposal.status === 'applied' || proposal.status === 'dismissed') && <ClosedBody proposal={proposal} />}
      </div>
    </section>
  );
}

/**
 * 助理的 propose_planning_changes：列出週期與里程碑的新增、修改、刪除，按「套用」才依序以自己的身分寫入
 * （internal/HANDOFF-ai-coverage.md 第 5.3 節）。新增不能重做，所以另一個分頁按了之後是「套用中」。
 */
export function PlanningProposalCard({ proposalId }: { readonly proposalId: string }) {
  const query = usePlanningProposal(proposalId);
  return (
    <ProposalShell query={query} kind="planning">
      {(proposal) => <LoadedCard proposal={proposal} />}
    </ProposalShell>
  );
}
