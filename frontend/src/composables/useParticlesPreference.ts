/**
 * 「飄落效果」的偏好設定：開關記在 localStorage（預設開），並偵測系統的「減少動態效果」。
 * localStorage 在隱私模式或被封鎖時會丟錯，所以讀寫都包 try/catch，失敗就當作預設值、這次不記住。
 */
import { onBeforeUnmount, ref, type Ref } from 'vue'

export const PARTICLES_STORAGE_KEY = 'ui:particles'

function readStored(): boolean {
  try {
    return window.localStorage.getItem(PARTICLES_STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

function writeStored(on: boolean) {
  try {
    window.localStorage.setItem(PARTICLES_STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    // 寫不進去就算了，只是下次不會記得
  }
}

export function useParticlesPreference(): {
  enabled: Ref<boolean>
  reducedMotion: Ref<boolean>
  toggle: () => void
} {
  const enabled = ref(readStored())
  const reducedMotion = ref(false)

  // 有些環境（例如測試用的 jsdom）沒有 matchMedia
  const query =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null
  if (query) {
    reducedMotion.value = query.matches
    const onChange = (e: MediaQueryListEvent) => (reducedMotion.value = e.matches)
    query.addEventListener('change', onChange)
    onBeforeUnmount(() => query.removeEventListener('change', onChange))
  }

  function toggle() {
    enabled.value = !enabled.value
    writeStored(enabled.value)
  }

  return { enabled, reducedMotion, toggle }
}
