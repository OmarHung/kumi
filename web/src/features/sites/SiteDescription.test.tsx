import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../test/api';
import { exampleOwner } from '../../test/fixtures';
import { orgTemplate } from '../../test/projectDescription';
import { renderApp } from '../../test/renderApp';
import { clearEditor, editorText, findEditor, typeInEditor } from '../../test/richText';
import { chooseOption } from '../../test/select';
import { exampleSite, SITE_EDITOR, serveSites } from '../../test/sites';
import { serveDescriptionTemplates } from '../../test/projectDescription';
import { formatInstant } from '../../domain/time';

const DRAFT_KEY = 'draft.site-description.1';
const SAVED_AT = '2026-12-07T03:00:00Z';

function openSite(site = exampleSite()) {
  signedInAs(exampleOwner);
  serveDescriptionTemplates();
  const backend = serveSites([site]);
  return { backend, ...renderApp('/sites/1') };
}

/**
 * 儲存成功、編輯器關掉之後畫出來的說明。編輯器裡也有同樣的字：直接 findByText 會先找到編輯器裡的那一段，
 * 那時儲存可能還沒完成，接著編輯器一關、那一段就不在畫面上了（CI 慢的時候才會發生）。
 */
async function findSavedText(text: string | RegExp): Promise<HTMLElement> {
  await waitFor(() => {
    expect(screen.queryByRole('textbox', { name: '說明' })).not.toBeInTheDocument();
  });
  return screen.findByText(text);
}

describe('網站頁：說明', () => {
  it('有說明：照 Markdown 畫，下面寫最後由誰在什麼時候更新', async () => {
    // Arrange / Act
    openSite(
      exampleSite({
        description: '## 主機\n- 正式：example-host',
        descriptionRevision: 2,
        descriptionUpdatedAt: SAVED_AT,
        descriptionUpdatedBy: SITE_EDITOR,
      }),
    );

    // Assert
    expect(await screen.findByRole('heading', { name: '主機' })).toBeInTheDocument();
    expect(screen.getByText(`最後由 範例擁有者 於 ${formatInstant(SAVED_AT)} 更新`)).toBeInTheDocument();
  });

  it('還沒寫：「開始寫」前可以選說明格式，格式的內容填進編輯器', async () => {
    // Arrange
    const { user } = openSite();
    await screen.findByText('還沒有網站說明。');

    // Act
    await chooseOption(user, await screen.findByRole('combobox', { name: '說明格式' }), '網站案子');
    await user.click(screen.getByRole('button', { name: '開始寫' }));

    // Assert
    const editor = await findEditor('說明');
    expect(editorText(editor)).toContain('基本資料');
  });

  it('儲存帶開始編輯時的版本（expectedDescriptionRevision），成功後顯示新的說明', async () => {
    // Arrange
    const { user, backend } = openSite();
    await screen.findByText('還沒有網站說明。');
    await user.click(await screen.findByRole('button', { name: '開始寫' }));
    const editor = await findEditor('說明');

    // Act
    await clearEditor(user, editor);
    await typeInEditor(user, editor, '正式站在示範主機');
    await user.click(screen.getByRole('button', { name: '儲存' }));

    // Assert
    expect(await findSavedText('正式站在示範主機')).toBeInTheDocument();
    expect(backend.writes[0]?.body).toEqual({ description: '正式站在示範主機', expectedDescriptionRevision: 0 });
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('編輯器下面固定提醒不要貼密碼', async () => {
    // Arrange
    const { user } = openSite(exampleSite({ description: '內容', descriptionRevision: 1 }));

    // Act
    await user.click(await screen.findByRole('button', { name: '編輯網站說明' }));

    // Assert
    expect(await screen.findByText('不要貼密碼或金鑰，寫密碼管理器裡的項目名稱就好。')).toBeInTheDocument();
  });

  it('別人先改了：409 之後留著使用者寫的字、提示別人改過', async () => {
    // Arrange
    const site = exampleSite({ description: '舊的說明', descriptionRevision: 1 });
    const { user, backend } = openSite(site);
    await user.click(await screen.findByRole('button', { name: '編輯網站說明' }));
    const editor = await findEditor('說明');
    backend.replaceOnServer({ ...site, description: '別人改的說明', descriptionRevision: 2 });

    // Act
    await clearEditor(user, editor);
    await typeInEditor(user, editor, '我寫的字');
    await user.click(screen.getByRole('button', { name: '儲存' }));

    // Assert
    expect(await screen.findByText(/這份說明在你編輯時被別人改過了/)).toBeInTheDocument();
    expect(editorText(await findEditor('說明'))).toContain('我寫的字');
    expect(screen.getByRole('button', { name: '看新的內容' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '用我的版本覆蓋' })).toBeInTheDocument();
  });

  it('衝突之後「看新的內容」：換成最新的說明與版本，再儲存就成功', async () => {
    // Arrange
    const site = exampleSite({ description: '舊的說明', descriptionRevision: 1 });
    const { user, backend } = openSite(site);
    await user.click(await screen.findByRole('button', { name: '編輯網站說明' }));
    const editor = await findEditor('說明');
    backend.replaceOnServer({ ...site, description: '別人改的說明', descriptionRevision: 2 });
    await clearEditor(user, editor);
    await typeInEditor(user, editor, '我寫的字');
    await user.click(screen.getByRole('button', { name: '儲存' }));
    await user.click(await screen.findByRole('button', { name: '看新的內容' }));

    // Act
    await waitFor(() => {
      expect(screen.queryByText(/這份說明在你編輯時被別人改過了/)).not.toBeInTheDocument();
    });
    const reloaded = await findEditor('說明');
    expect(editorText(reloaded)).toContain('別人改的說明');
    await typeInEditor(user, reloaded, '，補一句');
    await user.click(screen.getByRole('button', { name: '儲存' }));

    // Assert
    expect(await findSavedText(/別人改的說明，補一句/)).toBeInTheDocument();
    expect(backend.writes.at(-1)?.body).toMatchObject({ expectedDescriptionRevision: 2 });
  });

  it('衝突之後「用我的版本覆蓋」：讀最新的版本號，用自己寫的內容再送一次', async () => {
    // Arrange
    const site = exampleSite({ description: '舊的說明', descriptionRevision: 1 });
    const { user, backend } = openSite(site);
    await user.click(await screen.findByRole('button', { name: '編輯網站說明' }));
    const editor = await findEditor('說明');
    backend.replaceOnServer({ ...site, description: '別人改的說明', descriptionRevision: 2 });
    await clearEditor(user, editor);
    await typeInEditor(user, editor, '我寫的字');
    await user.click(screen.getByRole('button', { name: '儲存' }));
    await user.click(await screen.findByRole('button', { name: '用我的版本覆蓋' }));

    // Assert
    expect(await findSavedText('我寫的字')).toBeInTheDocument();
    expect(backend.writes.at(-1)?.body).toEqual({ description: '我寫的字', expectedDescriptionRevision: 2 });
    expect(backend.current()[0]?.description).toBe('我寫的字');
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('衝突沒選之前草稿一直留著', async () => {
    // Arrange
    const site = exampleSite({ description: '舊的說明', descriptionRevision: 1 });
    const { user, backend } = openSite(site);
    await user.click(await screen.findByRole('button', { name: '編輯網站說明' }));
    const editor = await findEditor('說明');
    backend.replaceOnServer({ ...site, description: '別人改的說明', descriptionRevision: 2 });

    // Act
    await clearEditor(user, editor);
    await typeInEditor(user, editor, '我寫的字');
    await user.click(screen.getByRole('button', { name: '儲存' }));
    await screen.findByRole('button', { name: '用我的版本覆蓋' });

    // Assert
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toContain('我寫的字');
  });

  it('還原的草稿依據的版本比伺服器舊：儲存送出草稿的版本，被擋成衝突，別人的修改不會被蓋掉', async () => {
    // Arrange：A 寫了沒存就離開（草稿依據版本 1），B 之後把說明改成版本 2。
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ text: '我寫的字', base: '舊的說明', revision: '1' }));
    const { user, backend } = openSite(exampleSite({ description: '別人改的說明', descriptionRevision: 2 }));
    // 提示不能說「儲存會蓋掉新的說明」：網站說明記了版本，儲存會被擋下、讓人選。
    expect(await screen.findByText(/說明在你離開之後被別人改過.*儲存時會先問你/)).toBeInTheDocument();

    // Act
    await user.click(await screen.findByRole('button', { name: '儲存' }));

    // Assert
    expect(await screen.findByText(/這份說明在你編輯時被別人改過了/)).toBeInTheDocument();
    // 衝突的提示出來之後，還原草稿的提示收掉，不會兩段互相矛盾。
    expect(screen.queryByText(/說明在你離開之後被別人改過/)).not.toBeInTheDocument();
    expect(backend.writes[0]?.body).toEqual({ description: '我寫的字', expectedDescriptionRevision: 1 });
    expect(backend.current()[0]?.description).toBe('別人改的說明');
  });

  it('沒有記版本的舊草稿：照現在的版本送', async () => {
    // Arrange
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ text: '我寫的字', base: '舊的說明' }));
    const { user, backend } = openSite(exampleSite({ description: '舊的說明', descriptionRevision: 3 }));

    // Act
    await user.click(await screen.findByRole('button', { name: '儲存' }));

    // Assert
    expect(await screen.findByText('我寫的字')).toBeInTheDocument();
    expect(backend.writes[0]?.body).toMatchObject({ expectedDescriptionRevision: 3 });
  });

  it('網站封存了（409 site.archived）：儲存說明顯示伺服器說的原因，寫的字留著', async () => {
    // Arrange
    const { user, backend } = openSite(exampleSite({ description: '舊的說明', descriptionRevision: 1 }));
    await user.click(await screen.findByRole('button', { name: '編輯網站說明' }));
    const editor = await findEditor('說明');
    backend.rejectNext({ status: 409, code: 'site.archived', message: '這個網站已經封存，只能看。' });

    // Act
    await clearEditor(user, editor);
    await typeInEditor(user, editor, '我寫的字');
    await user.click(screen.getByRole('button', { name: '儲存' }));

    // Assert
    expect(await screen.findByText('這個網站已經封存，只能看。')).toBeInTheDocument();
    expect(editorText(await findEditor('說明'))).toContain('我寫的字');
  });

  it('組織自己的說明格式也列在「開始寫」的下拉裡', async () => {
    // Arrange
    signedInAs(exampleOwner);
    serveDescriptionTemplates([orgTemplate()]);
    serveSites([exampleSite()]);
    const { user } = renderApp('/sites/1');
    await screen.findByText('還沒有網站說明。');

    // Act
    await chooseOption(user, await screen.findByRole('combobox', { name: '說明格式' }), '維運案子');
    await user.click(screen.getByRole('button', { name: '開始寫' }));

    // Assert
    expect(editorText(await findEditor('說明'))).toContain('主機');
  });
});
