import { useLingui } from '@lingui/react/macro';
import type { ProjectChangeProposal } from '../../api/aiTypes';
import { useDecideProjectChangeProposal, useProjectChangeProposal } from '../../api/projectChangeProposals';
import { Notice } from '../../components/Notice/Notice';
import { clearedValue } from './proposalChanges';
import { DescriptionBox } from './ProposalCard';
import { ClosedByOtherNotice, ProposalActions } from './ProposalActions';
import { appliedText, archivedStateText, dismissedText } from './proposalText';
import { ProposalShell } from './ProposalShell';
import styles from './ProposalCard.module.css';

function ValueRow({ label, before, after }: { readonly label: string; readonly before: string; readonly after: string }) {
  const { t } = useLingui();
  return (
    <div className={styles.row}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>
        <span className={styles.before}>{before}</span>
        <span className="visually-hidden"> {t({ message: '改成', context: '畫面閱讀器：修改前後的值之間' })} </span>
        <span aria-hidden="true" className={styles.arrow}>
          →
        </span>
        <span className={styles.after}>{after}</span>
      </dd>
    </div>
  );
}

function DescriptionRow({ proposal }: { readonly proposal: ProjectChangeProposal }) {
  const { t } = useLingui();
  if (proposal.description === null || proposal.description.trim() === '') {
    return (
      <div className={styles.row}>
        <dt className={styles.label}>{t`專案說明`}</dt>
        <dd className={styles.value}>
          <span className={styles.after}>{clearedValue()}</span>
        </dd>
      </div>
    );
  }
  return (
    <div className={styles.row}>
      <dt className={styles.label}>{t`專案說明`}</dt>
      <dd className={styles.value}>
        <div className={styles.compare}>
          <DescriptionBox label={t`現在的專案說明`} heading={t`現在的`} text={proposal.before.description ?? ''} />
          <DescriptionBox label={t`建議的專案說明`} heading={t`建議的`} text={proposal.description} linkHosts="always" />
        </div>
      </dd>
    </div>
  );
}

function ChangeRows({ proposal }: { readonly proposal: ProjectChangeProposal }) {
  const { t } = useLingui();
  const { before } = proposal;
  if (proposal.name === null && proposal.archived === null && !proposal.changesDescription) return null;
  return (
    <dl className={styles.rows}>
      {proposal.name !== null && <ValueRow label={t`名稱`} before={before.name} after={proposal.name} />}
      {proposal.archived !== null && (
        <ValueRow label={t({ message: '狀態', context: '專案的封存狀態' })} before={archivedStateText(before.archived)} after={archivedStateText(proposal.archived)} />
      )}
      {proposal.changesDescription && <DescriptionRow proposal={proposal} />}
    </dl>
  );
}

function PendingBody({ proposal }: { readonly proposal: ProjectChangeProposal }) {
  const { t } = useLingui();
  const { apply, dismiss } = useDecideProjectChangeProposal(proposal);
  return (
    <>
      {proposal.reason !== null && <p className={styles.draftMeta}>{proposal.reason}</p>}
      <ChangeRows proposal={proposal} />
      <ProposalActions apply={apply} dismiss={dismiss} applyLabel={t`套用`} busyLabel={t`套用中…`} closedCode="ai.project_change_proposal_closed" />
    </>
  );
}

function ClosedBody({ proposal }: { readonly proposal: ProjectChangeProposal }) {
  if (proposal.status === 'dismissed') return <p className={styles.status}>{dismissedText(proposal.decidedAt)}</p>;
  return (
    <>
      <p className={styles.summary}>{appliedText(proposal.decidedAt)}</p>
      {proposal.error !== null && <Notice tone="warning">{proposal.error}</Notice>}
    </>
  );
}

function LoadedCard({ proposal }: { readonly proposal: ProjectChangeProposal }) {
  const { t } = useLingui();
  const projectKey = proposal.projectKey;
  return (
    <section className={styles.card} aria-label={t`專案變更建議 ${projectKey}`}>
      <p className={styles.title}>{t`建議修改專案（${projectKey}）`}</p>
      {proposal.status === 'pending' && <PendingBody proposal={proposal} />}
      <div role="status">
        {proposal.status !== 'pending' && <ClosedByOtherNotice proposalId={proposal.id} />}
        {proposal.status === 'applying' && <p className={styles.status}>{t`套用中…`}</p>}
        {(proposal.status === 'applied' || proposal.status === 'dismissed') && <ClosedBody proposal={proposal} />}
      </div>
    </section>
  );
}

/** 助理的 propose_project_changes：名稱、封存、專案說明（資訊頁），按「套用」才以自己的身分寫入（internal/HANDOFF-ai-coverage.md 第 5.4 節）。 */
export function ProjectChangeProposalCard({ proposalId }: { readonly proposalId: string }) {
  const query = useProjectChangeProposal(proposalId);
  return (
    <ProposalShell query={query} kind="projectChange">
      {(proposal) => <LoadedCard proposal={proposal} />}
    </ProposalShell>
  );
}
