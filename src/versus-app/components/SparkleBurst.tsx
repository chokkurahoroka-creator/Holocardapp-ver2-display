// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'

// 推しスキル・SP推しスキルのカットインに付ける、きらめきの爆発（画面の右上と左下に出す）。
// 参考の動画（1秒）の動きを、コードで描き直したもの：
//   ミント色の光の玉が出る → 膨らんで、小さな塊になる → 黄色いXが弾ける → 水色の光線に伸びる → かけらになって飛び散る
// 動画のように、絵を何十枚も持たずに、キャンバスで描く（軽く、どの大きさでも、くっきり出る）。

const REF = 584 // 参考動画の、1辺のピクセル数（座標は、この大きさを基準に、中心を原点として書く）
const TAU0 = 0.11 // 参考動画の、最初の「何も出ない」部分（約0.11秒）は、飛ばして始める

const MINT = '#5ee0b4'
const MINT_DARK = '#33c49b'
const BLUE = '#3db5f4'
const YELLOW = '#ffe27a'
const YELLOW_HI = '#fff4bd'

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))
const easeOutBack = (t: number): number => {
  const x = clamp01(t)
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}
const range = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a)) // t が a→b の間に 0→1
const rad = (deg: number): number => (deg * Math.PI) / 180

// 参考動画は、約13枚の絵を、数コマずつ止めて切り替える「コマ打ち」の動き。
// ここでは、その13枚の絵（時刻 τ）で、大きさ・向き・位置を測った値を、キーフレームとして並べて、絵と絵のあいだを、なめらかにつなぐ
//   τ .13 光の玉 → .23 光る → .30 ゆれる → .37 塊 → .43 塊 → .50 弾ける（黄色いX） → .57 光線 → .63 光線（最大） → .73 → .77 砕ける → .83 → .93 → 1.0 かけら
type KF = [number, number][]
// 時刻 t での値（各区間は、なめらかな S 字でつなぐ：絵の時刻で、ぴたっと止まって見える）
function tr(t: number, kf: KF): number {
  if (t <= kf[0][0]) return kf[0][1]
  for (let i = 1; i < kf.length; i++) {
    if (t <= kf[i][0]) {
      const [t0, v0] = kf[i - 1]
      const [t1, v1] = kf[i]
      const u = (t - t0) / (t1 - t0)
      return v0 + (v1 - v0) * (u * u * (3 - 2 * u))
    }
  }
  return kf[kf.length - 1][1]
}

// 毎回、同じ散らばり方になるように、決まった乱数を使う
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rnd = mulberry32(20261208)

// 弾けたとき、まわりに散る、ミント色の塊。ang/D：最終的な向きと距離（測った位置）、R：大きさ、smoke：下に灰色の煙がつく、gone：途中で消える
const BLOB_FINAL: [number, number, boolean][] = [
  [-82, 234, true],
  [197, 225, true],
  [-11, 213, false],
  [118, 239, true],
  [47, 260, false],
  [201, 160, true],
  [-100, 215, true],
  [150, 205, false],
]
const BLOBS = [
  ...BLOB_FINAL.map(([deg, D, smoke], i) => ({ ang: rad(deg), D, R: 12 + (i % 3) * 4, smoke, gone: false, jitter: 1, lobe: rnd() * Math.PI * 2 })),
  // 弾けた直後だけ、まわりを埋める塊（すぐ、消える）
  ...Array.from({ length: 6 }, (_, i) => ({ ang: (i / 6) * Math.PI * 2 + 0.5 + (rnd() - 0.5) * 0.5, D: 130 + rnd() * 50, R: 16 + rnd() * 8, smoke: false, gone: true, jitter: 1, lobe: rnd() * Math.PI * 2 })),
]
// 水色のかけら（最後に、画面の端のほうに残る）。測った最終位置。fade：途中で消える
const SHARDS = [
  [-96, 232, false],
  [201, 150, false],
  [28, 168, false],
  [83, 190, false],
  [-30, 130, true],
  [150, 120, true],
  [-150, 110, true],
].map(([deg, D, fade], i) => ({ ang: rad(deg as number), D: D as number, fade: fade as boolean, len: 54 + (i % 3) * 6, wid: 13, tilt: (i % 2 ? 1 : -1) * rad(12 + (i % 4) * 5) }))

// ---------- 部品 ----------
function pillPath(ctx: CanvasRenderingContext2D, len: number, wid: number) {
  const r = Math.min(wid, len) / 2
  ctx.beginPath()
  ctx.moveTo(-len / 2 + r, -r)
  ctx.lineTo(len / 2 - r, -r)
  ctx.arc(len / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2)
  ctx.lineTo(-len / 2 + r, r)
  ctx.arc(-len / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5)
  ctx.closePath()
}
// 丸い端の棒（カプセル）。中心 (x, y)、長さ len、太さ wid、角度 ang
function pill(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, wid: number, ang: number, fill: string, alpha = 1) {
  if (alpha <= 0.003 || len <= 0 || wid <= 0) return
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(x, y)
  ctx.rotate(ang)
  pillPath(ctx, len, wid)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.restore()
}
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, alpha = 1) {
  if (alpha <= 0.003 || r <= 0) return
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.restore()
}
// やわらかい光（足し算で重ねる）
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number) {
  if (alpha <= 0.003 || r <= 0) return
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, `rgba(${rgb},${alpha})`)
  g.addColorStop(0.45, `rgba(${rgb},${alpha * 0.4})`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
// 形のふちに、白っぽい水色の光をにじませる（blur は、基準の大きさでの px）
function withGlow(ctx: CanvasRenderingContext2D, blur: number, draw: () => void) {
  ctx.save()
  ctx.shadowColor = 'rgba(165, 255, 240, 0.95)'
  ctx.shadowBlur = blur * ctx.getTransform().a
  draw()
  ctx.restore()
}

// 光線：水色の太い棒。両端の近くに、黄色い芯。off：中心から、棒の真ん中までのずれ（向きの方向）
function ray(ctx: CanvasRenderingContext2D, ang: number, len: number, off: number, wid: number, alpha: number) {
  if (alpha <= 0.003 || len <= 0) return
  const ux = Math.cos(ang)
  const uy = Math.sin(ang)
  const cx = ux * off
  const cy = uy * off
  withGlow(ctx, 16, () => pill(ctx, cx, cy, len, wid, ang, BLUE, alpha))
  const stripe = wid * 0.42
  // 片方の先に長い芯、もう片方の先に短い芯
  pill(ctx, cx - ux * len * 0.27, cy - uy * len * 0.27, len * 0.36, stripe, ang, YELLOW, alpha)
  pill(ctx, cx + ux * len * 0.4, cy + uy * len * 0.4, len * 0.14, stripe, ang, YELLOW, alpha)
}

// 中心を、ほんの少し右下にずらす（参考動画の絵の、中心の位置）
// ---------- 1コマを描く ----------
// tau：参考動画の時刻（秒。0〜1）。原点は、絵の中心。
function drawSparkle(ctx: CanvasRenderingContext2D, tau: number) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.translate(1, 2)

  // ===== ①光の玉（τ .125〜.50）：ミント色の玉に、黄色い芯。光って、ゆれて、塊になる =====
  const orbOut = 1 - range(tau, 0.485, 0.499)
  if (tau >= 0.125 && orbOut > 0) {
    const pop = easeOutBack(range(tau, 0.125, 0.15))
    const orbR = tr(tau, [[0.125, 30], [0.23, 37], [0.3, 44], [0.367, 62], [0.433, 66], [0.5, 66]]) * pop
    const cluster = tr(tau, [[0.125, 0], [0.26, 0.05], [0.3, 0.45], [0.367, 1]])
    const halo = tr(tau, [[0.125, 0.15], [0.23, 0.7], [0.3, 0.75], [0.433, 0.75], [0.5, 0.6]]) * orbOut
    glow(ctx, 0, 0, orbR * 2.2, '110,240,225', halo)
    // 塊になったときの、灰色の煙
    disc(ctx, 0, 0, orbR * 0.85, 'rgba(205,205,205,0.55)', range(tau, 0.34, 0.4) * orbOut)
    withGlow(ctx, 14, () => {
      ctx.save()
      ctx.globalAlpha *= orbOut
      disc(ctx, 0, 0, orbR * (1 - 0.46 * cluster), MINT)
      const n = 3 + Math.round(3 * cluster)
      const sizeK = [1, 0.78, 1.18, 0.7, 1.02, 0.86]
      const distK = [1, 1.18, 0.82, 1.1, 0.9, 1.22]
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + tau * 3.1 + k * 0.5
        const dist = orbR * (0.3 + 0.4 * cluster) * distK[k]
        disc(ctx, Math.cos(a) * dist, Math.sin(a) * dist, orbR * (0.25 + 0.22 * cluster) * sizeK[k], MINT)
      }
      ctx.restore()
    })
    // 内側の濃いふちと、黄色い芯
    ctx.save()
    ctx.globalAlpha *= orbOut * (1 - cluster)
    ctx.beginPath()
    ctx.arc(0, 0, orbR * 0.66, 0, Math.PI * 2)
    ctx.strokeStyle = MINT_DARK
    ctx.lineWidth = Math.max(2, orbR * 0.1)
    ctx.stroke()
    ctx.restore()
    const core = (8 + 3 * range(tau, 0.28, 0.32)) * pop
    disc(ctx, 0, 0, core, YELLOW, orbOut * (1 - 0.6 * cluster))
    disc(ctx, 0, 0, core * 0.5, YELLOW_HI, orbOut * (1 - 0.6 * cluster))
    if (tau >= 0.28 && tau < 0.34) {
      disc(ctx, 5, 4, 7, YELLOW, orbOut) // ゆれたときの、2つめの黄色い点
      pill(ctx, 3, -orbR * 1.02, 8, 5, rad(-80), BLUE, orbOut) // 上に出る、小さな水色
    }
    // 塊のときの、水色の筋・弧と、細い黄色いX
    const bits = range(tau, 0.345, 0.37) * orbOut
    if (bits > 0) {
      pill(ctx, 0, 2, 144, 7, rad(92), BLUE, bits)
      ctx.save()
      ctx.globalAlpha *= bits
      ctx.strokeStyle = BLUE
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.arc(0, 0, orbR * 1.08, rad(145), rad(215))
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(0, 0, orbR * 1.08, rad(-35), rad(35))
      ctx.stroke()
      ctx.restore()
      pill(ctx, 0, 0, 58, 6, rad(42), YELLOW, bits)
      pill(ctx, 0, 0, 58, 6, rad(-48), YELLOW, bits)
    }
  }

  // ===== ②弾ける（τ .50〜）：黄色い太いX → 水色の光線 → かけら =====
  if (tau >= 0.485) {
    const on = range(tau, 0.485, 0.499)
    // 青白い光と、灰色の煙
    glow(ctx, 0, 0, tr(tau, [[0.5, 120], [0.567, 150], [0.77, 175]]), '150,215,255', 0.24 * on * (1 - range(tau, 0.74, 0.93)))
    disc(ctx, 0, 0, tr(tau, [[0.5, 58], [0.567, 92], [0.633, 82], [0.733, 66], [0.77, 50]]), 'rgba(205,200,196,0.5)', on * tr(tau, [[0.5, 0.4], [0.567, 0.5], [0.633, 0.36], [0.733, 0.26], [0.77, 0.12], [0.84, 0]]))
    for (const [ox, oy, rr] of [[-50, -10, 36], [40, 48, 38], [-8, 62, 30], [58, -38, 28]]) {
      disc(ctx, ox, oy, rr * tr(tau, [[0.5, 0.6], [0.567, 1], [0.7, 0.9], [0.77, 0.6]]), 'rgba(208,203,198,0.4)', on * tr(tau, [[0.5, 0.2], [0.567, 0.5], [0.7, 0.36], [0.77, 0.12], [0.84, 0]]))
    }

    // ミント色の塊：中心から、まわりへ散っていく（大きさは、だんだん小さくなる）
    const bd = tr(tau, [[0.5, 0.36], [0.567, 0.48], [0.633, 0.6], [0.733, 0.7], [0.77, 0.76], [0.83, 0.88], [1, 1]])
    const br = tr(tau, [[0.5, 1.7], [0.567, 1.55], [0.633, 1.2], [0.733, 1], [0.83, 0.82], [1, 0.62]])
    const bfade = 1 - range(tau, 0.96, 1.0) * 0.5
    for (const b of BLOBS) {
      const alpha = on * bfade * (b.gone ? 1 - range(tau, 0.58, 0.7) : 1)
      const d = b.D * bd * b.jitter
      const r = b.R * br
      const x = Math.cos(b.ang) * d
      const y = Math.sin(b.ang) * d
      if (b.smoke) disc(ctx, x * 0.9, y * 0.9, r * 1.35, 'rgba(215,212,208,0.5)', alpha * range(tau, 0.567, 0.7))
      withGlow(ctx, 10, () => {
        disc(ctx, x, y, r, MINT, alpha)
        disc(ctx, x + Math.cos(b.lobe) * r * 0.55, y + Math.sin(b.lobe) * r * 0.55, r * 0.72, MINT, alpha)
      })
    }

    // 黄色い太いX（弾けた瞬間）
    const xA = on * (1 - range(tau, 0.53, 0.566))
    if (xA > 0) {
      const len = tr(tau, [[0.5, 205], [0.63, 235]])
      const wid = tr(tau, [[0.5, 32], [0.63, 22]])
      withGlow(ctx, 14, () => {
        pill(ctx, 0, 0, len, wid, rad(40), YELLOW, xA)
        pill(ctx, 0, 0, len * 0.97, wid * 1.1, rad(-42), YELLOW, xA)
      })
    }

    // 水色の光線2本（長く・太く伸びて、止まって、白く薄れる）
    const aA = tr(tau, [[0.5, 40], [0.567, 58], [0.633, 63], [0.77, 63]])
    const aB = tr(tau, [[0.5, -42], [0.567, -3], [0.633, 2], [0.77, 2]])
    const rayAlpha = on * (1 - range(tau, 0.745, 0.79))
    const wid = tr(tau, [[0.5, 18], [0.567, 24], [0.633, 28], [0.733, 26], [0.77, 20]])
    ray(ctx, rad(aA), tr(tau, [[0.5, 125], [0.567, 331], [0.633, 397], [0.733, 415]]), tr(tau, [[0.5, -62], [0.567, -18], [0.633, 0]]), wid, rayAlpha)
    ray(ctx, rad(aB), tr(tau, [[0.5, 0], [0.515, 150], [0.567, 190], [0.633, 270], [0.733, 290]]), 0, wid, rayAlpha)
    // 交わるところの、黄色い十字
    const plus = tr(tau, [[0.5, 0], [0.567, 0.55], [0.633, 1], [0.733, 1], [0.77, 0.2]])
    if (plus > 0.01 && rayAlpha > 0) {
      withGlow(ctx, 12, () => {
        pill(ctx, 0, 6, 96 * plus, 42 * plus, rad(aA), YELLOW, rayAlpha)
        pill(ctx, 0, 6, 90 * plus, 40 * plus, rad(aB), YELLOW, rayAlpha)
      })
    }
    // 光線が薄れて、白っぽい灰色の筋になる
    const ghost = range(tau, 0.745, 0.775) * (1 - range(tau, 0.8, 0.88))
    if (ghost > 0) {
      pill(ctx, 0, 0, 415, 34, rad(aA), 'rgba(228,232,236,0.5)', ghost)
      pill(ctx, 0, 0, 290, 34, rad(aB), 'rgba(228,232,236,0.5)', ghost)
    }

    // かけら（外へ飛ぶ。水色の棒に、黄色い先）
    const sd = tr(tau, [[0.74, 0.45], [0.83, 0.76], [0.93, 0.97], [1, 1]])
    for (const sh of SHARDS) {
      const shardA = range(tau, 0.745, 0.775) * (sh.fade ? 1 - range(tau, 0.83, 0.92) : 1 - range(tau, 0.97, 1.0) * 0.6)
      if (shardA <= 0) continue
      const d = sh.D * sd
      const x = Math.cos(sh.ang) * d
      const y = Math.sin(sh.ang) * d
      const ang = sh.ang + sh.tilt
      pill(ctx, x, y, sh.len * 0.95, sh.wid * 2.1, ang, 'rgba(228,232,238,0.5)', shardA)
      withGlow(ctx, 11, () => pill(ctx, x, y, sh.len, sh.wid, ang, BLUE, shardA))
      pill(ctx, x + Math.cos(ang) * sh.len * 0.3, y + Math.sin(ang) * sh.len * 0.3, sh.len * 0.2, sh.wid * 0.5, ang, YELLOW, shardA)
    }

    // 中心の、ほんのり暖かい光と、黄色い点（光線が薄れたあと）
    const warm = range(tau, 0.745, 0.775) * (1 - range(tau, 0.86, 0.94))
    glow(ctx, 0, 0, 58, '255,222,160', 0.7 * warm)
    disc(ctx, 0, 0, 14, YELLOW_HI, warm)
  }

  ctx.restore()
}

// ---------- 画面に出す部品 ----------
// durationMs：全体の長さ（参考動画は約0.9秒ぶん → これを、この長さに、引き伸ばして出す）
// delayMs：出し始めを遅らせる時間
export function SparkleBurst({ size, durationMs, delayMs = 0, style }: { size: number; durationMs: number; delayMs?: number; style?: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return // 動きを減らす設定では、出さない
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = Math.round(size * dpr)
    cv.height = Math.round(size * dpr)
    let raf = 0
    let start = 0
    const frame = (now: number) => {
      if (!start) start = now + delayMs
      const u = (now - start) / durationMs
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cv.width, cv.height)
      if (u >= 0 && u <= 1) {
        const k = cv.width / REF
        ctx.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2)
        drawSparkle(ctx, TAU0 + u * (1 - TAU0))
      }
      if (u < 1) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [size, durationMs, delayMs])
  return <canvas ref={ref} aria-hidden="true" style={{ width: size, height: size, display: 'block', ...style }} />
}