import { http } from 'msw';
import type { PersonRef } from '../api/types';
import type { ItemSites, NewSite, Site, SiteItemLink, SiteListEntry, SitePatch, SiteProjectLink, SiteRef } from '../api/siteTypes';
import { failure, ok } from './api';
import type { RecordedRequest } from './items';
import { server } from './server';

/**
 * 網站清單的假後端（internal/HANDOFF-sites.md 第 3 節）。有狀態：寫入之後讀到新的。
 * 權限只模擬三件事：訪客看不到（清單空的、單一網站 404）、封存的網站不能改與連結、以及測試用 rejectNext 排的錯誤。
 */

export const SITE_EDITOR: PersonRef = { personId: 'p-owner', displayName: '範例擁有者' };

const CREATED_AT = '2026-12-01T02:00:00Z';
const SAVED_AT = '2026-12-07T03:00:00Z';

/** 一個網站的完整資料；沒給的用合理的預設值。 */
export function exampleSite(overrides: Partial<Site> = {}): Site {
  return {
    number: 1,
    name: '範例官網',
    url: 'https://www.example.com',
    archivedAt: null,
    createdAt: CREATED_AT,
    createdBy: SITE_EDITOR,
    updatedAt: CREATED_AT,
    updatedBy: SITE_EDITOR,
    description: null,
    descriptionRevision: 0,
    descriptionUpdatedAt: null,
    descriptionUpdatedBy: null,
    projects: [],
    items: [],
    itemCount: 0,
    ...overrides,
  };
}

export function exampleSiteProject(overrides: Partial<SiteProjectLink> = {}): SiteProjectLink {
  return { key: 'WEB', name: '官網改版', isArchived: false, canUnlink: true, ...overrides };
}

export function exampleSiteItem(overrides: Partial<SiteItemLink> = {}): SiteItemLink {
  return {
    key: 'MNT-7',
    projectKey: 'MNT',
    title: '更新外掛',
    state: 'waiting_client',
    stateName: '等客戶',
    stateCategory: 'in_progress',
    assignee: { personId: 'p-wang', displayName: '王小明' },
    updatedAt: '2026-12-06T08:00:00Z',
    canUnlink: true,
    ...overrides,
  };
}

export function toSiteRef(site: Site): SiteRef {
  return { number: site.number, name: site.name, url: site.url, archivedAt: site.archivedAt };
}

function toListEntry(site: Site): SiteListEntry {
  return {
    ...toSiteRef(site),
    updatedAt: site.updatedAt,
    updatedBy: site.updatedBy,
    projects: site.projects.map(({ key, name, isArchived }) => ({ key, name, isArchived })),
    snippet: null,
  };
}

interface Rejection {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  /** 422 與 409 的細項掛在哪個欄位（name、url、description、projectKey、itemKey）。 */
  readonly path?: string;
}

export interface SitesServer {
  /** 目前伺服器上的網站，依流水號。 */
  readonly current: () => readonly Site[];
  /** 寫入的請求（POST、PATCH、DELETE），照順序。 */
  readonly writes: RecordedRequest[];
  /** 別人改了這個網站（畫面還開著舊的）。 */
  readonly replaceOnServer: (next: Site) => void;
  /** 下一次寫入回這個錯誤（只一次）。 */
  readonly rejectNext: (error: Rejection) => void;
}

interface ServeSitesOptions {
  /** 訪客：清單空的、單一網站 404、建立 403。 */
  readonly asGuest?: boolean;
  /** 連結項目時，項目在哪個專案、標題是什麼；沒列的項目連結時回 site.item_not_found。 */
  readonly items?: readonly SiteItemLink[];
  /** 連結專案時，專案的名稱；沒列的專案回 knowledge.project_not_found。 */
  readonly projects?: readonly SiteProjectLink[];
}

const NOT_FOUND = () => failure(404, 'site.not_found', '找不到這個網站。');
const ARCHIVED = () => failure(409, 'site.archived', '這個網站已經封存，只能看。');

function rejectionResponse({ status, code, message, path }: Rejection) {
  return failure(status, code, message, path === undefined ? [] : [{ code, message, path }]);
}

function byName(a: Site, b: Site): number {
  return Number(a.archivedAt !== null) - Number(b.archivedAt !== null) || a.name.localeCompare(b.name) || a.number - b.number;
}

function matches(site: Site, text: string): boolean {
  const needle = text.trim().toLowerCase();
  if (needle === '') return true;
  return [site.name, site.url ?? '', site.description ?? ''].some((value) => value.toLowerCase().includes(needle));
}

/** 套用 PATCH：只改有給的；說明真的變了才加版本。 */
function patched(site: Site, patch: SitePatch): Site {
  const description = patch.description === undefined ? site.description : patch.description?.trim() ? patch.description : null;
  const descriptionChanged = description !== site.description;
  const next: Site = {
    ...site,
    name: patch.name?.trim() ?? site.name,
    url: patch.url === undefined ? site.url : patch.url?.trim() ? patch.url.trim() : null,
    description,
    descriptionRevision: descriptionChanged ? site.descriptionRevision + 1 : site.descriptionRevision,
    descriptionUpdatedAt: descriptionChanged ? SAVED_AT : site.descriptionUpdatedAt,
    descriptionUpdatedBy: descriptionChanged ? SITE_EDITOR : site.descriptionUpdatedBy,
  };
  const changed = next.name !== site.name || next.url !== site.url || descriptionChanged;
  return changed ? { ...next, updatedAt: SAVED_AT, updatedBy: SITE_EDITOR } : site;
}

/** 有狀態的網站端點。initial 的網站照原樣放上去（流水號照它們的 number）。 */
export function serveSites(initial: readonly Site[] = [], options: ServeSitesOptions = {}): SitesServer {
  let sites: Site[] = [...initial];
  let rejection: Rejection | undefined;
  const writes: RecordedRequest[] = [];
  const knownItems = options.items ?? [];
  const knownProjects = options.projects ?? [];

  const find = (number: unknown) => sites.find((site) => String(site.number) === String(number));
  const save = (next: Site) => {
    sites = sites.map((site) => (site.number === next.number ? next : site));
    return ok(next);
  };
  const record = async (request: Request) => {
    const text = await request.text();
    writes.push({ url: new URL(request.url), body: text === '' ? null : (JSON.parse(text) as unknown) });
    const taken = rejection;
    rejection = undefined;
    return taken;
  };

  server.use(
    http.get('/v1/sites', ({ request }) => {
      if (options.asGuest === true) return ok([]);
      const url = new URL(request.url);
      const includeArchived = url.searchParams.get('archived') === '1';
      const limit = Number(url.searchParams.get('limit') ?? '1000');
      const listed = sites
        .filter((site) => includeArchived || site.archivedAt === null)
        .filter((site) => matches(site, url.searchParams.get('q') ?? ''))
        .sort(byName)
        .slice(0, limit);
      return ok(listed.map(toListEntry));
    }),
    http.post('/v1/sites', async ({ request }) => {
      const body = (await request.clone().json()) as NewSite;
      const rejected = await record(request);
      if (rejected !== undefined) return rejectionResponse(rejected);
      if (options.asGuest === true) return failure(403, 'knowledge.forbidden', '訪客不能建立網站。');
      if (sites.some((site) => site.name.toLowerCase() === body.name.trim().toLowerCase())) {
        return rejectionResponse({ status: 409, code: 'site.name_taken', message: '已經有同名的網站。', path: 'name' });
      }
      const number = Math.max(0, ...sites.map((site) => site.number)) + 1;
      const created = patched(exampleSite({ number, name: body.name.trim(), url: null }), {
        url: body.url ?? null,
        description: body.description ?? null,
      });
      sites = [...sites, { ...created, createdAt: SAVED_AT, updatedAt: SAVED_AT }];
      return ok(sites[sites.length - 1] ?? created, 201);
    }),
    http.get('/v1/sites/:number', ({ params }) => {
      const site = find(params.number);
      return site === undefined || options.asGuest === true ? NOT_FOUND() : ok(site);
    }),
    http.patch('/v1/sites/:number', async ({ params, request }) => {
      const body = (await request.clone().json()) as SitePatch;
      const rejected = await record(request);
      if (rejected !== undefined) return rejectionResponse(rejected);
      const site = find(params.number);
      if (site === undefined) return NOT_FOUND();
      if (site.archivedAt !== null) return ARCHIVED();
      const checksRevision = body.description !== undefined && body.expectedDescriptionRevision !== undefined;
      if (checksRevision && body.expectedDescriptionRevision !== site.descriptionRevision) {
        return failure(409, 'site.description_conflict', '說明在你讀到它之後被別人改過了，沒有改任何東西。');
      }
      return save(patched(site, body));
    }),
    http.post('/v1/sites/:number/:action', async ({ params, request }) => {
      const rejected = await record(request);
      if (rejected !== undefined) return rejectionResponse(rejected);
      const site = find(params.number);
      if (site === undefined) return NOT_FOUND();
      if (params.action === 'archive' || params.action === 'unarchive') {
        const archivedAt = params.action === 'archive' ? (site.archivedAt ?? SAVED_AT) : null;
        return save(archivedAt === site.archivedAt ? site : { ...site, archivedAt, updatedAt: SAVED_AT, updatedBy: SITE_EDITOR });
      }
      if (site.archivedAt !== null) return ARCHIVED();
      const body = writes[writes.length - 1]?.body as { projectKey?: string; itemKey?: string } | null;
      if (params.action === 'projects') {
        const project = knownProjects.find((candidate) => candidate.key === body?.projectKey);
        if (project === undefined) {
          return rejectionResponse({ status: 422, code: 'knowledge.project_not_found', message: '找不到這個專案。', path: 'projectKey' });
        }
        const linked = site.projects.some((candidate) => candidate.key === project.key);
        return save(linked ? site : { ...site, projects: [...site.projects, project] });
      }
      const item = knownItems.find((candidate) => candidate.key === body?.itemKey);
      if (item === undefined) {
        return rejectionResponse({ status: 422, code: 'site.item_not_found', message: '找不到這個項目。', path: 'itemKey' });
      }
      const linked = site.items.some((candidate) => candidate.key === item.key);
      return save(linked ? site : { ...site, items: [item, ...site.items], itemCount: site.itemCount + 1 });
    }),
    http.delete('/v1/sites/:number/:kind/:key', async ({ params, request }) => {
      const rejected = await record(request);
      if (rejected !== undefined) return rejectionResponse(rejected);
      const site = find(params.number);
      if (site === undefined) return NOT_FOUND();
      if (params.kind === 'projects') {
        return save({ ...site, projects: site.projects.filter((project) => project.key !== params.key) });
      }
      const items = site.items.filter((item) => item.key !== params.key);
      return save({ ...site, items, itemCount: site.itemCount - (site.items.length - items.length) });
    }),
    http.get('/v1/projects/:projectKey/sites', ({ params }) =>
      ok(
        options.asGuest === true
          ? []
          : sites.filter((site) => site.projects.some((project) => project.key === params.projectKey)).sort(byName).map(toSiteRef),
      ),
    ),
    http.get('/v1/projects/:projectKey/item-sites', ({ params }) => {
      if (options.asGuest === true) return ok([]);
      const itemKeys = [...new Set(sites.flatMap((site) => site.items.filter((item) => item.projectKey === params.projectKey).map((item) => item.key)))];
      const entries: ItemSites[] = itemKeys.map((itemKey) => ({
        itemKey,
        sites: sites.filter((site) => site.items.some((item) => item.key === itemKey)).sort(byName).map(toSiteRef),
      }));
      return ok(entries);
    }),
    http.get('/v1/items/:itemKey/sites', ({ params }) =>
      ok(
        options.asGuest === true
          ? []
          : sites.filter((site) => site.items.some((item) => item.key === params.itemKey)).sort(byName).map(toSiteRef),
      ),
    ),
  );

  return {
    current: () => [...sites].sort((a, b) => a.number - b.number),
    writes,
    replaceOnServer: (next) => {
      sites = sites.map((site) => (site.number === next.number ? next : site));
    },
    rejectNext: (error) => {
      rejection = error;
    },
  };
}
