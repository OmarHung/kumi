import { ph } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Link, useMatch } from 'react-router';
import type { ProjectProposal } from '../../api/aiTypes';
import { useDecideProjectProposal, useProjectProposal } from '../../api/assistant';
import { errorMessage, isApiError } from '../../api/http';
import { Button, buttonClassName } from '../../components/Button/Button';
import { Notice } from '../../components/Notice/Notice';
import { requestAssistantPanel } from '../assistant-panel/panelRequests';
import { projectAssistantPath, projectPagePath } from '../work-items/itemLinks';
import { DescriptionBox } from './ProposalCard';
import { closedText, createdText, dismissedText } from './proposalText';
import styles from './ProposalCard.module.css';

const CLOSED_CODE = 'ai.project_proposal_closed';
const KEY_TAKEN_CODE = 'project.key_taken';

function failureText(error: unknown): string {
  if (isApiError(error) && error.code === CLOSED_CODE) return closedText();
  return errorMessage(error);
}

function Row({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <div className={styles.row}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{children}</dd>
    </div>
  );
}

function ProposalRows({ proposal }: { readonly proposal: ProjectProposal }) {
  const { t } = useLingui();
  return (
    <dl className={styles.rows}>
      <Row label={t`代號`}>{proposal.key}</Row>
      <Row label={t`名稱`}>{proposal.name}</Row>
      <Row label={t`模板`}>{proposal.templateName}</Row>
      <Row label={t`範例項目`}>{proposal.includeExamples ? t`附範例項目` : t`不附範例`}</Row>
      {proposal.description !== null && proposal.description.trim() !== '' && (
        <div className={styles.row}>
          <dt className={styles.label}>{t({ message: '說明', context: '專案的說明欄位' })}</dt>
          <dd className={styles.value}>
            <DescriptionBox label={t`專案說明`} text={proposal.description} linkHosts="always" />
          </dd>
        </div>
      )}
    </dl>
  );
}

function PendingBody({ proposal }: { readonly proposal: ProjectProposal }) {
  const { t } = useLingui();
  const { apply, dismiss } = useDecideProjectProposal(proposal);
  const isWorking = apply.isPending || dismiss.isPending;
  const failure: unknown = apply.error ?? dismiss.error;
  // 代號被用掉：重按只會得到同一個錯誤，要請助理換一個代號。
  const isKeyTaken = isApiError(apply.error) && apply.error.code === KEY_TAKEN_CODE;
  return (
    <>
      <ProposalRows proposal={proposal} />
      <div className={styles.actions}>
        <Button
          variant="primary"
          size="sm"
          aria-disabled={isWorking || isKeyTaken || undefined}
          onClick={() => {
            if (isWorking || isKeyTaken) return;
            dismiss.reset();
            apply.mutate();
          }}
        >
          {apply.isPending ? t`建立中…` : t`建立專案`}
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
      {isKeyTaken && <p className={styles.status}>{t`請在對話裡請助理換一個代號。`}</p>}
    </>
  );
}

/** 建好之後的去處：到專案；在這個專案開 AI 助理（面板切過去；整頁的 AI 助理裡面板收著，改連到專案自己的助理頁）。 */
function CreatedLinks({ projectKey }: { readonly projectKey: string }) {
  const { t } = useLingui();
  const isFullPage = useMatch({ path: '/assistant', end: false }) !== null;
  return (
    <div className={styles.actions}>
      <Link to={projectPagePath(projectKey)} className={buttonClassName('secondary', 'sm')}>
        {t`到專案 ${projectKey}`}
      </Link>
      {isFullPage ? (
        <Link to={projectAssistantPath(projectKey)} className={buttonClassName('secondary', 'sm')}>
          {t`在這個專案開 AI 助理`}
        </Link>
      ) : (
        <Button
          size="sm"
          onClick={() => {
            requestAssistantPanel(projectKey);
          }}
        >
          {t`在這個專案開 AI 助理`}
        </Button>
      )}
    </div>
  );
}

function ClosedBody({ proposal }: { readonly proposal: ProjectProposal }) {
  const createdKey = proposal.status === 'applied' ? proposal.createdProjectKey : null;
  return (
    <>
      <p className={styles.status}>{proposal.status === 'applied' ? createdText(proposal.decidedAt) : dismissedText(proposal.decidedAt)}</p>
      {createdKey !== null && <CreatedLinks projectKey={createdKey} />}
    </>
  );
}

/**
 * 助理的 propose_project：列出代號、名稱、模板與說明，按「建立專案」才以自己的身分建立（internal/HANDOFF-org-assistant.md 第 4 節）。
 * 不是組織管理員的人照樣看得到卡片，按下去收到 403 的說明；失敗時建議維持待處理。
 */
export function ProjectProposalCard({ proposalId }: { readonly proposalId: string }) {
  const { t } = useLingui();
  const proposal = useProjectProposal(proposalId);
  if (proposal.isPending) return <p className={styles.loading}>{t`正在載入新專案建議…`}</p>;
  if (proposal.isError) return <Notice tone="warning">{t`讀不到這份新專案建議：${ph({ error: errorMessage(proposal.error) })}`}</Notice>;
  const loaded = proposal.data;
  const loadedKey = loaded.key;
  return (
    <section className={styles.card} aria-label={t`新專案建議 ${loadedKey}`}>
      <p className={styles.title}>
        <Trans>
          建議建立新專案 <span className={styles.code}>{ph({ projectKey: loaded.key })}</span> {ph({ projectName: loaded.name })}
        </Trans>
      </p>
      {loaded.status === 'pending' ? <PendingBody proposal={loaded} /> : <ClosedBody proposal={loaded} />}
    </section>
  );
}
