import { http, type HttpResponse, type JsonBodyType } from 'msw';
import type { BlueprintPreview, BlueprintPreviewRequest, ChangeSetDetail } from '../api/types';
import type { ImportBlueprintRequest } from '../api/changesets';
import { failure, ok } from './api';
import { server } from './server';

/** 預覽的假資料：一個流程、一個上下層、兩個欄位（和模板的預覽同一個形狀）。 */
export const exampleBlueprintPreview: BlueprintPreview = {
  name: '客服流程',
  description: null,
  workflows: [
    { name: '客服流程', itemTypes: ['工單'], states: ['新進', '處理中', '結案'], stateCategories: ['not_started', 'in_progress', 'done'], canceledStates: [] },
  ],
  parents: [{ itemType: '工單', parents: ['工單'] }],
  fields: ['客戶', '嚴重度'],
};

/** 藍圖檔有問題的 422：每一個問題一筆，path 是檔案裡的位置。 */
export function blueprintInvalid(issues: readonly { readonly path: string; readonly message: string }[], extra: JsonBodyType = []) {
  const details = [...(extra as readonly JsonBodyType[]), ...issues.map((issue) => ({ code: 'blueprint.invalid', ...issue }))];
  return failure(422, 'project.blueprint_invalid', '藍圖有問題。', details);
}

/** 假的 POST /v1/projects/blueprint-preview：記下每一份請求；沒給 respond 時回 exampleBlueprintPreview。 */
export function serveBlueprintPreview(respond?: (body: BlueprintPreviewRequest) => HttpResponse<JsonBodyType>): BlueprintPreviewRequest[] {
  const received: BlueprintPreviewRequest[] = [];
  server.use(
    http.post('/v1/projects/blueprint-preview', async ({ request }) => {
      const body = (await request.json()) as BlueprintPreviewRequest;
      received.push(body);
      return respond ? respond(body) : ok(exampleBlueprintPreview);
    }),
  );
  return received;
}

/** 假的 POST /v1/projects/{key}/changesets/import：記下每一份請求，回 201 與給的變更集。 */
export function serveBlueprintImport(
  projectKey: string,
  detail: ChangeSetDetail,
  respond?: (body: ImportBlueprintRequest) => HttpResponse<JsonBodyType>,
): ImportBlueprintRequest[] {
  const received: ImportBlueprintRequest[] = [];
  server.use(
    http.post(`/v1/projects/${projectKey}/changesets/import`, async ({ request }) => {
      const body = (await request.json()) as ImportBlueprintRequest;
      received.push(body);
      return respond ? respond(body) : ok(detail, 201);
    }),
  );
  return received;
}
