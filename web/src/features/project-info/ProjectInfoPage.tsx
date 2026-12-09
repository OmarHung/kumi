import type { ReactNode } from 'react';
import { useLingui } from '@lingui/react/macro';
import { useParams } from 'react-router';
import { useProjectDescription } from '../../api/projectDescription';
import { useProject } from '../../api/queries';
import type { ProjectDetail } from '../../api/types';
import { PageBar } from '../../components/PageBar/PageBar';
import { PageLayout } from '../../components/PageLayout/PageLayout';
import { LoadingState, RefetchErrorNotice } from '../../components/StatusViews/StatusViews';
import { StatusPage } from '../../components/StatusPage/StatusPage';
import { ArchivedNotice } from '../projects/ArchivedNotice';
import { ProjectLoadError } from '../projects/ProjectLoadError';
import { useProjectPageLink } from '../projects/projectViewPreference';
import { ProjectSitesSection, useProjectSitesData } from '../sites/ProjectSitesSection';
import { ProjectDescriptionSection } from './ProjectDescriptionSection';

function ProjectInfoContent({ detail, notice }: { readonly detail: ProjectDetail; readonly notice: ReactNode }) {
  const { t } = useLingui();
  // 封存的專案，專案說明照樣能改，提示不能再說「不能修改」。
  const archivedEditable = t`這個專案已經封存，項目只能看；專案說明還是可以改。`;
  const projectKey = detail.project.key;
  const crumbs = [{ label: detail.project.name, to: useProjectPageLink(projectKey) }];
  // 封存的專案也能改說明：網站上線之後還在跑，主機照樣會換（後端 project.manage 在封存時還在）。
  const canEdit = detail.myPermissions.includes('project.manage');
  // 網站區與專案說明等兩個查詢都有結果（成功或失敗）才一起畫：網站區載入後才長出來的話，會把說明往下推。
  const sites = useProjectSitesData(projectKey, canEdit);
  const description = useProjectDescription(projectKey);
  if (sites.isPending || description.isPending) {
    return (
      <PageLayout variant="reading" bar={<PageBar title={t`資訊`} crumbs={crumbs} />}>
        {notice}
        <LoadingState label={t`正在載入資訊…`} />
      </PageLayout>
    );
  }
  return (
    <PageLayout variant="reading" bar={<PageBar title={t`資訊`} crumbs={crumbs} />}>
      {notice}
      <ArchivedNotice detail={detail} message={canEdit ? archivedEditable : undefined} />
      <ProjectSitesSection projectKey={projectKey} projectName={detail.project.name} canManage={canEdit} data={sites} />
      <ProjectDescriptionSection projectKey={projectKey} canEdit={canEdit} />
    </PageLayout>
  );
}

/** 資訊頁（/projects/:projectKey/info）：專案說明，網址、部署環境、主機這類同事要找的資訊。看得到專案的人都能看，改要 project.manage。 */
export function ProjectInfoPage() {
  const { t } = useLingui();
  const { projectKey = '' } = useParams();
  const project = useProject(projectKey);
  if (project.isPending) {
    return (
      <StatusPage title={t`資訊`}>
        <LoadingState label={t`正在載入資訊…`} />
      </StatusPage>
    );
  }
  if (project.isLoadingError) {
    return <ProjectLoadError projectKey={projectKey} error={project.error} onRetry={() => { void project.refetch(); }} />;
  }
  const notice = <RefetchErrorNotice query={project} message={t`無法更新專案的最新資料，畫面上可能是舊的。`} />;
  return <ProjectInfoContent key={projectKey} detail={project.data} notice={notice} />;
}
