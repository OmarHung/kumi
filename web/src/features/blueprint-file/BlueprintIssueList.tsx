import { useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { Button } from '../../components/Button/Button';
import { Notice } from '../../components/Notice/Notice';
import { type BlueprintIssue } from './blueprintIssues';
import styles from './BlueprintFile.module.css';

/** 一開始列出的問題數；其餘收起來，對話框才不會被一長串問題撐出畫面。 */
export const VISIBLE_ISSUE_COUNT = 5;

interface BlueprintIssueListProps {
  readonly issues: readonly BlueprintIssue[];
  /** 名稱（「藍圖檔」「來源專案的藍圖」），標題是「X 有 N 個問題」。 */
  readonly subject: string;
}

/** 藍圖檔或來源藍圖的問題，一條一行：檔案裡的位置（等寬字）與說明。超過 5 條時其餘收起來，按「顯示全部」展開。 */
export function BlueprintIssueList({ issues, subject }: BlueprintIssueListProps) {
  const { t } = useLingui();
  const [isExpanded, setIsExpanded] = useState(false);
  const isCollapsible = issues.length > VISIBLE_ISSUE_COUNT;
  const shown = isCollapsible && !isExpanded ? issues.slice(0, VISIBLE_ISSUE_COUNT) : issues;
  const issueCount = issues.length;
  return (
    <Notice tone="danger" title={t`${subject}有 ${issueCount} 個問題`}>
      <ul className={styles.issues}>
        {shown.map((issue, index) => (
          <li key={`${issue.path}-${String(index)}`} className={styles.issue}>
            <code className={styles.path}>{issue.path === '' ? t`整份檔案` : issue.path}</code>
            <span>{issue.message}</span>
          </li>
        ))}
      </ul>
      {isCollapsible && (
        <Button
          size="sm"
          variant="ghost"
          className={styles.toggle}
          aria-expanded={isExpanded}
          onClick={() => {
            setIsExpanded((current) => !current);
          }}
        >
          {isExpanded ? t`收起來` : t`顯示全部 ${issueCount} 個`}
        </Button>
      )}
    </Notice>
  );
}
