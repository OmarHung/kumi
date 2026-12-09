import { t } from '@lingui/core/macro';
import type { BlueprintFile } from '../../api/types';
import { formatFileSize } from '../../domain/importSummary';

/** 伺服器收的藍圖檔最多 262,144 個字元，UTF-8 最多每字 4 個位元組：超過 1 MiB 不可能是藍圖檔，不必讀進來。 */
export const BLUEPRINT_FILE_MAX_BYTES = 1024 * 1024;

export const BLUEPRINT_FILE_ACCEPT = '.yaml,.yml,.json';

export interface ReadBlueprintFile {
  readonly name: string;
  readonly size: number;
  readonly lastModified: number;
  readonly blueprint: BlueprintFile;
}

export type BlueprintReadOutcome =
  | { readonly ok: true; readonly file: ReadBlueprintFile }
  | { readonly ok: false; readonly message: string };

/** 格式由副檔名決定（伺服器要明講是 yaml 還是 json）；不認得的副檔名是 null。 */
export function blueprintFormatOf(fileName: string): BlueprintFile['format'] | null {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1]?.toLowerCase();
  if (extension === 'yaml' || extension === 'yml') return 'yaml';
  return extension === 'json' ? 'json' : null;
}

function fail(message: string): BlueprintReadOutcome {
  return { ok: false, message };
}

/** 嚴格的 UTF-8：壞掉的位元組不悄悄換成 �（那會讓伺服器看到和使用者的檔案不同的內容）。開頭的 BOM 由解碼器拿掉。 */
async function readUtf8(file: File): Promise<string | null> {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

/** 讀成文字交給伺服器驗證（內容對不對只有伺服器的一份規則）；這裡只擋副檔名、大小、不是 UTF-8 與讀不到。 */
export async function readBlueprintFile(file: File): Promise<BlueprintReadOutcome> {
  const format = blueprintFormatOf(file.name);
  if (format === null) return fail(t`只能選 .yaml、.yml 或 .json 的藍圖檔。`);
  if (file.size === 0) return fail(t`這個檔案是空的。`);
  if (file.size > BLUEPRINT_FILE_MAX_BYTES) {
    const fileSize = formatFileSize(file.size);
    return fail(t`檔案是 ${fileSize}，超過上限 1 MB，不像是藍圖檔。`);
  }
  try {
    const text = await readUtf8(file);
    if (text === null) return fail(t`檔案不是 UTF-8 文字，請另存成 UTF-8 再選一次。`);
    return { ok: true, file: { name: file.name, size: file.size, lastModified: file.lastModified, blueprint: { text, format } } };
  } catch {
    return fail(t`讀不到這個檔案的內容，請確認檔案沒有被其他程式鎖住，再選一次。`);
  }
}
