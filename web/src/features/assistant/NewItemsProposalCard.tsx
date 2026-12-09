import { ph, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { MemberAddition, NewItemProposal } from '../../api/aiTypes';
import { useDecideNewItemProposal, useNewItemProposal, useProposalPlanningNames } from '../../api/assistant';
import { errorMessage, isApiError } from '../../api/http';
import { useProject } from '../../api/queries';
import { Button } from '../../components/Button/Button';
import { Notice } from '../../components/Notice/Notice';
import { formatInstant } from '../../domain/time';
import { itemPagePath } from '../work-items/itemLinks';
import { newItemRows, type NewItemRow, type ProjectLoadState } from './newItemRows';
import { DescriptionBox } from './ProposalCard';
import { cx } from '../../lib/cx';
import { closedText, dismissedText } from './proposalText';
import styles from './ProposalCard.module.css';
import { joinNames, listSeparator } from '../../domain/listText';

const DEPTH_CLASSES = [undefined, styles.depth1, styles.depth2, styles.depth3] as const;

const CLOSED_CODE = 'ai.new_item_proposal_closed';

function failureText(error: unknown): string | null {
  if (error === null || error === undefined) return null;
  if (isApiError(error) && error.code === CLOSED_CODE) return closedText();
  return errorMessage(error);
}

/** 「會先把 甲（執行者）、乙（編輯者）加入專案」；角色名稱是建立建議時的，沒有就用角色的 key。 */
function addMembersText(additions: readonly MemberAddition[]): string {
  const unknownName = t`（未知）`;
  const entries = additions.map((addition) => {
    const name = addition.displayName ?? unknownName;
    const role = addition.roleName ?? addition.role;
    return t`${name}（${role}）`;
  });
  const names = joinNames(entries);
  return t`會先把 ${names} 加入專案`;
}

function AddMembersNote({ additions }: { readonly additions: readonly MemberAddition[] }) {
  return additions.length === 0 ? null : <p className={styles.summary}>{addMembersText(additions)}</p>;
}

function ParentNote({ row, projectKey }: { readonly row: NewItemRow; readonly projectKey: string }) {
  if (row.parentKey !== null) {
    return (
      <>
        <Trans>
          在 <Link to={itemPagePath(projectKey, row.parentKey)}>{ph({ parentKey: row.parentKey })}</Link> 底下
        </Trans>
      </>
    );
  }
  const parentTitle = row.parentTitle;
  return parentTitle === null ? null : <>{t`在「${parentTitle}」底下`}</>;
}

function ItemRow({ row, projectKey }: { readonly row: NewItemRow; readonly projectKey: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const descriptionId = useId();
  const rowTitle = row.title;
  const hasParent = row.parentKey !== null || row.parentTitle !== null;
  return (
    <li className={cx(styles.draft, DEPTH_CLASSES[row.depth])}>
      <p className={styles.draftTitle}>
        <span className={styles.draftType}>{row.typeName}</span> {row.title}
      </p>
      {(hasParent || row.details.length > 0) && (
        <p className={styles.draftMeta}>
          {hasParent && <ParentNote row={row} projectKey={projectKey} />}
          {hasParent && row.details.length > 0 && ' · '}
          {row.details.join(' · ')}
        </p>
      )}
      {row.description !== null && (
        <>
          <Button
            variant="ghost"
            size="sm"
            className={styles.draftToggle}
            aria-label={t`說明：${rowTitle}`}
            aria-expanded={isOpen}
            aria-controls={isOpen ? descriptionId : undefined}
            onClick={() => {
              setIsOpen((open) => !open);
            }}
          >
            {isOpen ? t`收起說明` : t`展開說明`}
          </Button>
          {isOpen && (
            <div id={descriptionId}>
              <DescriptionBox label={t`說明內容：${rowTitle}`} text={row.description} linkHosts="always" />
            </div>
          )}
        </>
      )}
    </li>
  );
}

function PendingBody({
  proposal,
  rows,
  projectState,
}: {
  readonly proposal: NewItemProposal;
  readonly rows: readonly NewItemRow[];
  readonly projectState: ProjectLoadState;
}) {
  const { apply, dismiss } = useDecideNewItemProposal(proposal);
  const isWorking = apply.isPending || dismiss.isPending;
  const isBlocked = isWorking || projectState === 'loading'; // 專案還沒讀到時負責人、類型不可靠，不讓人按建立
  return (
    <>
      <AddMembersNote additions={proposal.addMembers} />
      <ol className={styles.drafts}>
        {rows.map((row, index) => (
          <ItemRow key={index} row={row} projectKey={proposal.projectKey} />
        ))}
      </ol>
      {projectState === 'loading' && <p className={styles.loading}>{t`正在載入專案的成員與欄位…`}</p>}
      <div className={styles.actions}>
        <Button
          variant="primary"
          size="sm"
          aria-disabled={isBlocked || undefined}
          onClick={() => {
            if (isBlocked) return;
            dismiss.reset();
            apply.mutate();
          }}
        >
          {apply.isPending ? t`建立中…` : rows.length === 1 ? t`建立` : t`全部建立`}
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

function CreatedKeys({ proposal }: { readonly proposal: NewItemProposal }) {
  const keys = proposal.createdKeys.filter((key): key is string => key !== null);
  const when = proposal.decidedAt === null ? '' : formatInstant(proposal.decidedAt);
  if (keys.length === 0) return <p className={styles.summary}>{when === '' ? t`沒有建立任何項目` : t`沒有建立任何項目 · ${when}`}</p>;
  return (
    <p className={styles.summary}>
      {t`已建立`}{' '}
      {keys.map((key, index) => (
        <span key={key}>
          {index > 0 && listSeparator()}
          <Link to={itemPagePath(proposal.projectKey, key)} className={styles.code}>
            {key}
          </Link>
        </span>
      ))}
      {when !== '' && ` · ${when}`}
    </p>
  );
}

function ClosedBody({ proposal }: { readonly proposal: NewItemProposal }) {
  if (proposal.status === 'applied') {
    return (
      <>
        <CreatedKeys proposal={proposal} />
        {proposal.error !== null && <Notice tone="warning">{proposal.error}</Notice>}
      </>
    );
  }
  return <p className={styles.status}>{dismissedText(proposal.decidedAt)}</p>;
}

function LoadedCard({ proposal }: { readonly proposal: NewItemProposal }) {
  const project = useProject(proposal.projectKey);
  const projectState: ProjectLoadState = project.data !== undefined ? 'ready' : project.isError ? 'error' : 'loading';
  const planning = useProposalPlanningNames(
    proposal.projectKey,
    proposal.items.some((item) => item.cycleId !== null),
    proposal.items.some((item) => item.milestoneId !== null),
  );
  const projectKey = proposal.projectKey;
  const count = proposal.items.length;
  const rows = newItemRows(proposal.items, project.data, projectState, planning, proposal.addMembers);
  return (
    <section className={styles.card} aria-label={t`新增項目建議 ${projectKey}`}>
      <p className={styles.title}>{t`建議新增 ${count} 個項目（${projectKey}）`}</p>
      {proposal.status === 'pending' && <PendingBody proposal={proposal} rows={rows} projectState={projectState} />}
      <div role="status">
        {proposal.status === 'applying' && <p className={styles.status}>{t`建立中…`}</p>}
        {(proposal.status === 'applied' || proposal.status === 'dismissed') && <ClosedBody proposal={proposal} />}
      </div>
    </section>
  );
}

/**
 * 助理的 propose_new_items：列出要新增的項目（類型、標題、上層、欄位），按「全部建立」才依序以自己的身分建立
 * （internal/HANDOFF-ai-new-items.md 第 6 節）。不能只勾其中幾個；不要的話請助理重提。
 */
export function NewItemsProposalCard({ proposalId }: { readonly proposalId: string }) {
  const query = useNewItemProposal(proposalId);
  // 背景重讀失敗時 data 還在、status 卻是 error：有資料就照舊顯示，只有完全沒資料才換成讀不到。
  const data: NewItemProposal | undefined = query.data;
  if (data !== undefined) return <LoadedCard proposal={data} />;
  if (query.isError) return <Notice tone="warning">{t`讀不到這份新增項目建議：${ph({ error: errorMessage(query.error) })}`}</Notice>;
  return <p className={styles.loading}>{t`正在載入新增項目建議…`}</p>;
}
