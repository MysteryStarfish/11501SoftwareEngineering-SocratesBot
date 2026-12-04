<script setup lang="ts">
/**
 * 學生對話頁的背景飄落粒子（低密度、慢速、半透明），參考 design-lab 的 particles.js「drift」模式。
 * - 全螢幕 <canvas> 固定在頁面內容後面（z-0，比頁首 z-40、底部輸入列 z-10 低；對話卡片在 ChatView 加了 relative z-[1]，疊在粒子上面），
 *   pointer-events: none，不會擋到點擊，也不給螢幕報讀器讀。
 * - 同時提供右上角的開關按鈕（靠右、和對話框右邊對齊）；開關記在 localStorage（ui:particles，預設開）。
 * - 系統設定「減少動態效果」時：完全不畫粒子，開關也一起隱藏。
 * - 分頁在背景（document.hidden）時暫停動畫，回來再繼續；元件卸載時停止並清掉監聽。
 * - 顏色取自 main.css 的主色／輔色／點綴色（讀 CSS 變數，讀不到才用備用色）。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { useParticlesPreference } from '@/composables/useParticlesPreference'

const { t } = useI18n()
const { enabled, reducedMotion, toggle } = useParticlesPreference()
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvas')

// 是否要畫粒子：開關為開、且沒有開「減少動態效果」
const active = computed(() => enabled.value && !reducedMotion.value)

// 密度：每 73000 px² 一顆（約等於 design-lab 的 density 0.3），最多 28 顆
const AREA_PER_PARTICLE = 73000
const MAX_PARTICLES = 28
const FALLBACK_COLORS = ['#8EB8B1', '#D4C9BA', '#D29E97']
const CSS_VARS = ['--primary', '--secondary', '--accent']

interface Particle {
  x: number
  y: number
  r: number
  vy: number
  sway: number
  swaySpeed: number
  color: number
  alpha: number
  maxAlpha: number
  petal: boolean
  rot: number
}

let ctx: CanvasRenderingContext2D | null = null
let particles: Particle[] = []
let colors: string[] = FALLBACK_COLORS
let width = 0
let height = 0
let dpr = 1
let frameId = 0

/** 讀 CSS 變數（格式「170 23% 64%」）轉成 hsl()；讀不到就用備用色 */
function readColors(): string[] {
  const style = getComputedStyle(document.documentElement)
  return CSS_VARS.map((name, i) => {
    const raw = style.getPropertyValue(name).trim()
    return raw ? `hsl(${raw})` : FALLBACK_COLORS[i]!
  })
}

function spawn(p: Particle, initial: boolean) {
  p.x = Math.random() * width
  p.y = initial ? Math.random() * height : -20 * dpr
  p.r = (1.5 + Math.random() * 3.5) * dpr
  p.vy = (0.15 + Math.random() * 0.35) * dpr
  p.sway = Math.random() * Math.PI * 2
  p.swaySpeed = 0.004 + Math.random() * 0.01
  p.color = Math.floor(Math.random() * colors.length)
  p.alpha = 0
  p.maxAlpha = 0.25 + Math.random() * 0.3
  p.petal = Math.random() < 0.35
  p.rot = Math.random() * Math.PI
}

function seed() {
  const count = Math.min(
    MAX_PARTICLES,
    Math.round((width * height) / (dpr * dpr) / AREA_PER_PARTICLE),
  )
  particles = Array.from({ length: count }, () => {
    const p = {} as Particle
    spawn(p, true)
    return p
  })
}

function resize() {
  const canvas = canvasRef.value
  if (!canvas) return
  dpr = Math.min(2, window.devicePixelRatio || 1)
  width = canvas.width = Math.round(window.innerWidth * dpr)
  height = canvas.height = Math.round(window.innerHeight * dpr)
  canvas.style.width = `${window.innerWidth}px`
  canvas.style.height = `${window.innerHeight}px`
  seed()
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, width, height)
  for (const p of particles) {
    p.alpha = Math.min(p.maxAlpha, p.alpha + 0.01)
    p.sway += p.swaySpeed
    p.y += p.vy
    p.x += Math.sin(p.sway) * 0.35 * dpr
    p.rot += 0.004
    if (p.y > height + 20 * dpr) spawn(p, false)
    if (p.x < -30) p.x = width + 20
    if (p.x > width + 30) p.x = -20

    ctx.globalAlpha = p.alpha
    ctx.fillStyle = colors[p.color] ?? FALLBACK_COLORS[0]!
    // 半徑一定要 >= 0，arc／ellipse 收到負數會丟錯
    const r = Math.max(0, p.r)
    ctx.beginPath()
    if (p.petal) {
      ctx.ellipse(p.x, p.y, r * 1.6, r * 0.8, p.rot, 0, Math.PI * 2)
    } else {
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    }
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function tick() {
  // 就算某一格畫壞了，下一格仍會繼續，不讓整個粒子系統停掉
  try {
    draw()
  } catch (e) {
    console.warn('particles frame skipped', e)
  }
  frameId = requestAnimationFrame(tick)
}

function start() {
  if (frameId || document.hidden || !ctx) return
  frameId = requestAnimationFrame(tick)
}

function stop() {
  if (frameId) cancelAnimationFrame(frameId)
  frameId = 0
}

function clear() {
  ctx?.clearRect(0, 0, width, height)
}

function onVisibility() {
  if (document.hidden) stop()
  else if (active.value) start()
}

function onResize() {
  if (active.value) resize()
}

/** 依目前狀態開始或停止（canvas 只有在 active 時才存在於 DOM） */
function sync() {
  stop()
  const canvas = canvasRef.value
  if (!active.value || !canvas) {
    ctx = null
    return
  }
  // jsdom 等環境沒有 2D context（回傳 null），這時就不畫
  ctx = canvas.getContext?.('2d') ?? null
  if (!ctx) return
  colors = readColors()
  resize()
  start()
}

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('resize', onResize)
  sync()
})

// canvas 用 v-if 切換，等 DOM 更新後再接上
watch(active, () => {
  clear()
  void nextTick(sync)
})

onBeforeUnmount(() => {
  stop()
  ctx = null
  particles = []
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div v-if="!reducedMotion">
    <canvas
      v-if="enabled"
      ref="canvas"
      aria-hidden="true"
      class="pointer-events-none fixed inset-0 z-0"
    />
    <!-- 靠右，跟對話框右邊對齊（對話框最寬 1000px、置中） -->
    <div class="mt-2 flex justify-end lg:pr-[max(0px,calc((100%-1000px)/2))]">
      <Button
        type="button"
        variant="ghost-muted"
        size="sm"
        class="text-caption relative z-[1]"
        :aria-pressed="enabled"
        @click="toggle"
        >{{ enabled ? t('chat.particlesOn') : t('chat.particlesOff') }}</Button
      >
    </div>
  </div>
</template>
