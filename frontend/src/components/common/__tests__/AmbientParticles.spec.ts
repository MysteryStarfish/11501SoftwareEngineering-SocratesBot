import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AmbientParticles from '../AmbientParticles.vue'
import { PARTICLES_STORAGE_KEY } from '@/composables/useParticlesPreference'
import { setLocale } from '@/i18n'

type Listener = (e: MediaQueryListEvent) => void

/** 假的 matchMedia：可以手動切換「減少動態效果」 */
function mockReducedMotion(initial: boolean) {
  let matches = initial
  const listeners = new Set<Listener>()
  window.matchMedia = vi.fn<(q: string) => MediaQueryList>().mockImplementation(
    () =>
      ({
        get matches() {
          return matches
        },
        addEventListener: (_: string, l: Listener) => listeners.add(l),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
      }) as unknown as MediaQueryList,
  )
  return (next: boolean) => {
    matches = next
    listeners.forEach((l) => l({ matches: next } as MediaQueryListEvent))
  }
}

describe('AmbientParticles', () => {
  beforeEach(() => {
    setLocale('zh-TW')
    localStorage.clear()
    mockReducedMotion(false)
  })
  afterEach(() => vi.restoreAllMocks())

  it('預設開啟，按鈕切換後會記在 localStorage', async () => {
    const wrapper = mount(AmbientParticles)
    const button = wrapper.find('button')
    expect(button.attributes('aria-pressed')).toBe('true')
    expect(button.text()).toBe('飄落效果：開')
    expect(wrapper.find('canvas').exists()).toBe(true)

    await button.trigger('click')
    expect(button.attributes('aria-pressed')).toBe('false')
    expect(button.text()).toBe('飄落效果：關')
    expect(localStorage.getItem(PARTICLES_STORAGE_KEY)).toBe('off')
    expect(wrapper.find('canvas').exists()).toBe(false)

    await button.trigger('click')
    expect(localStorage.getItem(PARTICLES_STORAGE_KEY)).toBe('on')
    wrapper.unmount()
  })

  it('讀得到先前記住的「關」', () => {
    localStorage.setItem(PARTICLES_STORAGE_KEY, 'off')
    const wrapper = mount(AmbientParticles)
    expect(wrapper.find('button').attributes('aria-pressed')).toBe('false')
    wrapper.unmount()
  })

  it('localStorage 壞掉時不會丟錯，開關照常運作', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    const wrapper = mount(AmbientParticles)
    expect(wrapper.find('button').attributes('aria-pressed')).toBe('true')
    await wrapper.find('button').trigger('click')
    expect(wrapper.find('button').attributes('aria-pressed')).toBe('false')
    wrapper.unmount()
  })

  it('系統設定減少動態效果時，不畫粒子也隱藏開關，並會跟著設定變動', async () => {
    const setReduced = mockReducedMotion(true)
    const wrapper = mount(AmbientParticles)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('canvas').exists()).toBe(false)

    setReduced(false)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('button').exists()).toBe(true)
    expect(wrapper.find('canvas').exists()).toBe(true)
    wrapper.unmount()
  })

  it('canvas 沒有 2D context（jsdom）時不會壞，卸載也沒有錯誤', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    const wrapper = mount(AmbientParticles)
    expect(wrapper.find('canvas').attributes('aria-hidden')).toBe('true')
    expect(raf).not.toHaveBeenCalled()
    expect(() => wrapper.unmount()).not.toThrow()
  })

  it('有 2D context 時會跑動畫，分頁隱藏就暫停，卸載就停止', () => {
    const ctx = {
      clearRect: vi.fn<() => void>(),
      beginPath: vi.fn<() => void>(),
      arc: vi.fn<() => void>(),
      ellipse: vi.fn<() => void>(),
      fill: vi.fn<() => void>(),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    )
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    const caf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const wrapper = mount(AmbientParticles)
    expect(raf).toHaveBeenCalledTimes(1)

    let hidden = true
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(caf).toHaveBeenCalledTimes(1)

    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    expect(raf).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    expect(caf).toHaveBeenCalledTimes(2)
  })
})
