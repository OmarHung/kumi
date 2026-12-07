import { useSyncExternalStore } from 'react';
import { BUILD_META_NAME, isValidBuildId } from '../config/buildId';

interface BuildState {
  /** 伺服器現在的編號，而且和這個頁面載入時的不同；沒有或相同是 null。 */
  readonly serverBuild: string | null;
  /** 使用者按了「稍後」的那個伺服器編號。 */
  readonly dismissedBuild: string | null;
}

const INITIAL_STATE: BuildState = { serverBuild: null, dismissedBuild: null };

let state: BuildState = INITIAL_STATE;
const listeners = new Set<() => void>();

function setState(next: BuildState): void {
  if (next.serverBuild === state.serverBuild && next.dismissedBuild === state.dismissedBuild) return;
  state = next;
  listeners.forEach((listener) => {
    listener();
  });
}

/** 這個頁面載入時的編號。開發伺服器與測試沒有（建置時才寫進去），整個功能就關著。 */
function ownBuild(): string | null {
  const content = document.querySelector<HTMLMetaElement>(`meta[name="${BUILD_META_NAME}"]`)?.content;
  return isValidBuildId(content) ? content : null;
}

/**
 * 每個 API 回應都呼叫：value 是 X-Kumi-Build 標頭。沒有標頭（舊伺服器、代理吃掉）或格式不合格不改變狀態；
 * 編號回到和自己一樣（升級退回）就清掉，提示跟著收起來。
 */
export function reportServerBuild(value: string | null): void {
  if (!isValidBuildId(value)) return;
  const own = ownBuild();
  if (own === null) return;
  // 回到和自己一樣時連「稍後」的記錄一起清掉：之後再換版是新的一輪，該再提示。
  setState(value === own ? INITIAL_STATE : { ...state, serverBuild: value });
}

/** 「稍後」：這個伺服器編號不再提示；之後換了另一個編號才再出現。 */
export function dismissStaleBuild(): void {
  setState({ ...state, dismissedBuild: state.serverBuild });
}

export function resetBuildStatusForTests(): void {
  state = INITIAL_STATE;
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getState = (): BuildState => state;

export function useStaleBuild(): { readonly isStale: boolean } {
  const { serverBuild, dismissedBuild } = useSyncExternalStore(subscribe, getState, getState);
  return { isStale: serverBuild !== null && serverBuild !== dismissedBuild };
}
