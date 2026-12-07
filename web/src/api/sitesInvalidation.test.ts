import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { queryKeys } from './queryKeys';
import { invalidateSiteQueries } from './sites';

function seeded(): QueryClient {
  const client = new QueryClient();
  client.setQueryData(queryKeys.items('SMK', { site: 3 }), {});
  client.setQueryData(queryKeys.items('SMK', { type: ['task'] }), {});
  client.setQueryData(queryKeys.boardColumn('SMK', { site: 3 }), {});
  client.setQueryData(queryKeys.myWorkItems({ site: 3 }), {});
  client.setQueryData(queryKeys.myWorkItems({ assignee: 'me' }), {});
  client.setQueryData(queryKeys.projectItemSites('SMK'), []);
  return client;
}

function isStale(client: QueryClient, key: readonly unknown[]): boolean {
  return client.getQueryState(key)?.isInvalidated === true;
}

describe('invalidateSiteQueries', () => {
  it('依網站篩的項目清單（專案的、我的工作的）與「網站」欄的資料一起失效', () => {
    // Arrange
    const client = seeded();

    // Act
    invalidateSiteQueries(client);

    // Assert
    expect(isStale(client, queryKeys.items('SMK', { site: 3 }))).toBe(true);
    expect(isStale(client, queryKeys.boardColumn('SMK', { site: 3 }))).toBe(true);
    expect(isStale(client, queryKeys.myWorkItems({ site: 3 }))).toBe(true);
    expect(isStale(client, queryKeys.projectItemSites('SMK'))).toBe(true);
  });

  it('沒有網站條件的清單不動：連結網站不會改變它們的結果', () => {
    // Arrange
    const client = seeded();

    // Act
    invalidateSiteQueries(client);

    // Assert
    expect(isStale(client, queryKeys.items('SMK', { type: ['task'] }))).toBe(false);
    expect(isStale(client, queryKeys.myWorkItems({ assignee: 'me' }))).toBe(false);
  });
});
