import { screen } from '@testing-library/react';
import { setSystemVersionPollForTests, type SystemVersion } from '../../api/systemVersion';
import { signedInAs } from '../../test/api';
import { exampleOwner } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';
import { serveSystemVersion, systemVersionOf } from '../../test/systemVersion';

export const SYSTEM_PATH = '/system';
export const FAST_POLL_MS = 40;

/** 擁有者打開「版本與升級」，等到「目前的版本」出現。輪詢縮短成 40 毫秒（用完要 resetPoll）。 */
export async function openSystemVersion(state: SystemVersion = systemVersionOf()) {
  signedInAs(exampleOwner);
  setSystemVersionPollForTests(FAST_POLL_MS);
  const backend = serveSystemVersion(state);
  const view = renderApp(SYSTEM_PATH);
  // i18n-ignore：測試固定繁中，比對畫面上的區塊名稱
  await screen.findByRole('region', { name: '目前的版本' });
  return { ...view, backend };
}

export function resetPoll(): void {
  setSystemVersionPollForTests(null);
}
