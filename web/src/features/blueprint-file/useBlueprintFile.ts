import { useRef, useState } from 'react';
import { readBlueprintFile, type ReadBlueprintFile } from './readBlueprintFile';

/** 選到的檔案加上讀進來的這一次的識別（檔名、大小、修改時間加遞增序號）：查詢的鍵用它，不用整份檔案的文字；同一個檔案再選一次是新的一次。 */
export interface LoadedBlueprintFile extends ReadBlueprintFile {
  readonly id: string;
}

function loadIdOf(file: ReadBlueprintFile, sequence: number): string {
  return `${file.name}:${String(file.size)}:${String(file.lastModified)}:${String(sequence)}`;
}

/**
 * 選到的藍圖檔：讀成文字，讀不了就留下說明（讀不了的檔案不留著上一份）。
 * 連續選兩個檔案時用 ref 擋：讀取中不收新的，結果才不會互相覆蓋。
 */
export function useBlueprintFile(onChange?: () => void) {
  const [loaded, setLoaded] = useState<LoadedBlueprintFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const isBusy = useRef(false);
  const sequence = useRef(0);

  async function accept(file: File) {
    if (isBusy.current) return;
    isBusy.current = true;
    setIsReading(true);
    setProblem(null);
    const outcome = await readBlueprintFile(file);
    isBusy.current = false;
    setIsReading(false);
    sequence.current += 1;
    setLoaded(outcome.ok ? { ...outcome.file, id: loadIdOf(outcome.file, sequence.current) } : null);
    setProblem(outcome.ok ? null : outcome.message);
    onChange?.();
  }

  return { loaded, problem, isReading, accept };
}
