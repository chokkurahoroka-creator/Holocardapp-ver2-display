// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useSyncExternalStore } from 'react'

// ===== 対戦ルームの効果音 =====
// 音声ファイルは使わず、ブラウザの Web Audio API で、その場で作る（読み込みなし・軽量）。
// 自分の操作も、相手の操作（盤面の変化・相手から届いた出来事）も、同じ場所から鳴らす。
// 画面を一度クリック（タップ）するまでは、ブラウザの決まりで、音が出ない。ミュート・音量は、保存される
// 音の準備（タップを待つ仕組み・無音の再生・AudioContext）は、音を使う画面（プレイフィールド・対戦ルーム・観戦）を開いている間だけ行う。
// アプリを開いただけでは、何もしない（スマホに、メディアの再生マークが出ないようにするため）。使う画面で useSoundActive() を呼ぶ

export type SoundName =
  | 'move' // カードの移動（手札に引く・ステージに出す・アーカイブに送る など）
  | 'rest' // おやすみ⇄アクティブ
  | 'reveal' // カードの公開
  | 'shuffle' // シャッフル
  | 'fly' // エール・ホロパワーが飛ぶ
  | 'yell' // エールが、ホロメンについた
  | 'chip' // チップを選んだ
  | 'power' // パワーアップなどのカウンターが変わった
  | 'attack' // アーツの攻撃
  | 'hit' // ダメージを受けた
  | 'down' // ダウン
  | 'bloom' // ブルーム
  | 'cast' // サポートの発動
  | 'dice' // サイコロ
  | 'janken' // じゃんけん
  | 'turn' // （旧）ターンチェンジ
  | 'turnMe' // 自分のターンになった（明るく、上がる音）
  | 'turnOpp' // 相手のターンになった（低い、2回の太鼓）
  | 'life' // ライフが減った
  | 'stage' // 推しステージスキルの発動
  | 'debut' // 手札から、ステージにホロメンが出た
  | 'heal' // 回復
  | 'powerUp' // パワーアップ
  | 'draw' // デッキから、手札へ引いた
  | 'step' // ステップの推移
  | 'skill' // 推しスキル
  | 'slide' // ホロメンの、場所の入れかえ
  | 'cutin' // 推しスキルのカットイン
  | 'cutinSp' // SP推しスキルのカットイン（より派手）
  | 'win' // 勝ち
  | 'lose' // 負け

const KEY = 'horoka-versus-sound'
type Settings = { enabled: boolean; volume: number }

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Settings> | null
    return { enabled: raw?.enabled !== false, volume: typeof raw?.volume === 'number' ? Math.min(1, Math.max(0, raw.volume)) : 0.6 }
  } catch {
    return { enabled: true, volume: 0.6 }
  }
}

let settings: Settings = load()
const listeners = new Set<() => void>()
function update(next: Settings) {
  settings = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* 保存できなくても、そのまま続ける */
  }
  if (master) master.gain.value = next.volume
  listeners.forEach((l) => l())
}
export const setSoundEnabled = (enabled: boolean) => update({ ...settings, enabled })
export const setSoundVolume = (volume: number) => update({ ...settings, volume: Math.min(1, Math.max(0, volume)) })

// 画面の部品から使う：ミュート・音量の、いまの設定
export function useSoundSettings(): Settings & { setEnabled: (v: boolean) => void; setVolume: (v: number) => void } {
  const s = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => settings
  )
  return { ...s, setEnabled: setSoundEnabled, setVolume: setSoundVolume }
}

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuf: AudioBuffer | null = null

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || activeCount === 0) return null // 音を使う画面を開いていないときは、作らない
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    try {
      ctx = new Ctor()
    } catch {
      return null
    }
    master = ctx.createGain()
    master.gain.value = settings.volume
    master.connect(ctx.destination)
    ctx.onstatechange = () => {
      if (ctx && ctx.state !== 'running') arm() // 端末の都合で止められたら、次のタップで、取り直す
    }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  return ctx
}

// スマホ（特にiPhone）は、「画面に触れた瞬間」ではなく、「指を離した（タップが終わった）」操作の中でないと、音を出す許可が出ない。
// そのため、タップ・クリック・キー入力のたびに、音を出せる状態かを確かめて、まだなら、その操作の中で、許可を取る（許可が取れるまで、繰り返す）
const GESTURES = ['touchend', 'pointerup', 'click', 'keydown'] as const
let armed = false
let silentTag: HTMLAudioElement | null = null
// 1秒だけの、無音のWAV（iPhoneのマナーモードでも、音が出るようにする補助に使う）
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='

function unlock() {
  const c = audio()
  if (!c) return
  try {
    // iOS 17以降：サイレントスイッチがオンでも、音を出す設定にする
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = 'playback'
  } catch {
    /* 対応していない端末は、そのまま */
  }
  try {
    // 無音を、1回鳴らして、音を出せる状態にする（この、ユーザー操作の中で行う必要がある）
    const src = c.createBufferSource()
    src.buffer = c.createBuffer(1, 1, 22050)
    src.connect(c.destination)
    src.start(0)
  } catch {
    /* 鳴らせなくても、続ける */
  }
  if (!silentTag) {
    try {
      silentTag = new Audio(SILENT_WAV) // 古いiPhone：audio要素を一度鳴らすと、マナーモードでも、Web Audioの音が出る
      silentTag.setAttribute('playsinline', '')
      void silentTag.play().catch(() => undefined)
    } catch {
      /* 使えない環境は、そのまま */
    }
  }
  void c
    .resume()
    .then(() => {
      if (c.state === 'running') disarm()
    })
    .catch(() => undefined)
  if (c.state === 'running') disarm()
}
function arm() {
  if (armed || typeof window === 'undefined') return
  armed = true
  for (const g of GESTURES) window.addEventListener(g, unlock, { capture: true, passive: true })
}
function disarm() {
  if (!armed || typeof window === 'undefined') return
  armed = false
  for (const g of GESTURES) window.removeEventListener(g, unlock, { capture: true })
}
// ---- 音を使う画面を開いている間だけ、音の準備をする ----
// 開いた画面の数を数える（プレイフィールドと対戦ルームなど、重なっても、全部閉じるまでは、準備を続ける）
let activeCount = 0

// アプリを切り替えて戻ってきたときなど、音が止まってしまったら、また、次のタップで、許可を取り直す
function onVisible() {
  if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') arm()
}

// 音の準備を、すべて片づける（無音の再生を止める・iPhoneの再生モードを戻す・AudioContextを閉じる）。
// 再生マークが、画面を離れたあとも、残らないようにする
function releaseAudio() {
  if (typeof window === 'undefined') return
  document.removeEventListener('visibilitychange', onVisible)
  disarm()
  if (silentTag) {
    try {
      silentTag.pause()
      silentTag.removeAttribute('src')
      silentTag.load()
    } catch {
      /* 止められなくても、そのまま */
    }
    silentTag = null
  }
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = 'auto'
  } catch {
    /* 対応していない端末は、そのまま */
  }
  const c = ctx
  ctx = null
  master = null
  noiseBuf = null
  if (c) {
    c.onstatechange = null
    void c.close().catch(() => undefined)
  }
}

// 音を使う画面を開いたときに呼ぶ。返ってきた関数を呼ぶ（画面を閉じる）と、準備を、片づける
export function activateSound(): () => void {
  if (typeof window === 'undefined') return () => undefined
  activeCount++
  if (activeCount === 1) {
    arm()
    document.addEventListener('visibilitychange', onVisible)
  }
  let released = false
  return () => {
    if (released) return
    released = true
    activeCount = Math.max(0, activeCount - 1)
    if (activeCount === 0) releaseAudio()
  }
}

// 画面の部品から使う：この部品が表示されている間だけ、音を使えるようにする
export function useSoundActive(): void {
  useEffect(() => activateSound(), [])
}

// ---- 音の部品 ----
type Wave = OscillatorType
function tone(c: AudioContext, at: number, freq: number, dur: number, type: Wave, gain: number, toFreq?: number) {
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  if (toFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), at + dur)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.012, dur / 3))
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(master!)
  o.start(at)
  o.stop(at + dur + 0.03)
}

function noise(c: AudioContext, at: number, dur: number, gain: number, filter: BiquadFilterType, f0: number, f1?: number, q = 1) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const src = c.createBufferSource()
  src.buffer = noiseBuf
  const flt = c.createBiquadFilter()
  flt.type = filter
  flt.Q.value = q
  flt.frequency.setValueAtTime(f0, at)
  if (f1) flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.01, dur / 3))
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  src.connect(flt).connect(g).connect(master!)
  src.start(at, Math.random() * 0.5)
  src.stop(at + dur + 0.03)
}

const RECIPES: Record<SoundName, (c: AudioContext, t: number) => void> = {
  move: (c, t) => {
    noise(c, t, 0.05, 0.22, 'bandpass', 1800, 900, 1.2)
    tone(c, t, 230, 0.07, 'sine', 0.16, 130)
  },
  rest: (c, t) => {
    tone(c, t, 190, 0.09, 'triangle', 0.2, 120)
    tone(c, t + 0.07, 250, 0.09, 'triangle', 0.16, 160)
  },
  reveal: (c, t) => {
    tone(c, t, 660, 0.1, 'triangle', 0.16)
    tone(c, t + 0.08, 990, 0.16, 'triangle', 0.16)
  },
  shuffle: (c, t) => {
    for (let i = 0; i < 7; i++) noise(c, t + i * 0.06, 0.07, 0.2, 'bandpass', 2200 + (i % 2) * 600, 1200, 0.9)
  },
  fly: (c, t) => {
    noise(c, t, 0.22, 0.16, 'bandpass', 700, 2400, 1.4)
    tone(c, t + 0.12, 700, 0.1, 'sine', 0.12, 1000)
  },
  yell: (c, t) => {
    // ぽん、と弾んで、きらきらと広がる
    tone(c, t, 520, 0.12, 'sine', 0.22, 1040)
    tone(c, t + 0.08, 1320, 0.22, 'triangle', 0.14)
    tone(c, t + 0.15, 1760, 0.26, 'sine', 0.1)
    noise(c, t + 0.05, 0.3, 0.05, 'highpass', 6000)
  },
  chip: (c, t) => {
    tone(c, t, 880, 0.05, 'sine', 0.16)
    tone(c, t + 0.035, 1320, 0.05, 'sine', 0.1)
  },
  power: (c, t) => {
    tone(c, t, 420, 0.18, 'square', 0.07, 840)
    tone(c, t + 0.1, 840, 0.12, 'triangle', 0.12)
  },
  attack: (c, t) => {
    noise(c, t, 0.3, 0.3, 'bandpass', 500, 3000, 1.1)
    tone(c, t, 260, 0.3, 'sawtooth', 0.09, 900)
  },
  hit: (c, t) => {
    noise(c, t, 0.16, 0.42, 'lowpass', 1400, 300)
    tone(c, t, 150, 0.2, 'sawtooth', 0.3, 45)
  },
  down: (c, t) => {
    noise(c, t, 0.2, 0.4, 'lowpass', 1400, 250)
    tone(c, t, 420, 0.6, 'square', 0.12, 55)
    tone(c, t + 0.05, 210, 0.5, 'sawtooth', 0.18, 40)
  },
  bloom: (c, t) => {
    ;[523, 659, 784, 1047, 1319].forEach((f, i) => tone(c, t + i * 0.07, f, 0.28, 'triangle', 0.15))
    noise(c, t, 0.4, 0.06, 'highpass', 5000)
  },
  cast: (c, t) => {
    ;[392, 494, 587].forEach((f) => tone(c, t, f, 0.55, 'sine', 0.13))
    tone(c, t + 0.12, 784, 0.45, 'triangle', 0.1)
  },
  dice: (c, t) => {
    // 投げる（ひゅっ）→ ころころ → 着地（どん）→ 小さく弾む（こつ）。画面の、サイコロの動きに合わせた長さ
    noise(c, t, 0.25, 0.14, 'bandpass', 500, 2200, 1.2)
    for (let i = 0; i < 10; i++) {
      const at = t + 0.3 + i * 0.06 + Math.random() * 0.02
      noise(c, at, 0.04, 0.2, 'bandpass', 1400 + Math.random() * 1800, undefined, 2)
      tone(c, at, 320 + Math.random() * 260, 0.04, 'square', 0.04)
    }
    tone(c, t + 0.93, 140, 0.12, 'sine', 0.3, 80)
    noise(c, t + 0.93, 0.06, 0.2, 'lowpass', 900)
    tone(c, t + 1.2, 180, 0.08, 'sine', 0.16, 110)
  },
  janken: (c, t) => {
    tone(c, t, 1000, 0.09, 'sine', 0.16)
    tone(c, t + 0.1, 1500, 0.14, 'sine', 0.13)
  },
  turn: (c, t) => {
    tone(c, t, 659, 0.6, 'sine', 0.2)
    tone(c, t, 1318, 0.4, 'sine', 0.06)
    tone(c, t + 0.18, 988, 0.7, 'sine', 0.2)
    tone(c, t + 0.18, 1976, 0.4, 'sine', 0.05)
  },
  // 自分のターン：風を切る音のあとに、明るい3音が駆け上がって、和音が響く（はっきりと聞き取れる）
  turnMe: (c, t) => {
    noise(c, t, 0.28, 0.2, 'bandpass', 600, 3200, 1.1)
    ;[784, 1047, 1319].forEach((f, i) => {
      tone(c, t + 0.12 + i * 0.12, f, 0.34, 'triangle', 0.3)
      tone(c, t + 0.12 + i * 0.12, f * 2, 0.2, 'sine', 0.08)
    })
    ;[523, 659, 784, 1047].forEach((f) => tone(c, t + 0.5, f, 0.9, 'sawtooth', 0.06))
    tone(c, t + 0.5, 2093, 0.7, 'sine', 0.1)
  },
  // 相手のターン：低い太鼓が2回「ドン、ドン」と鳴って、下がる音で、相手に替わったことを知らせる
  turnOpp: (c, t) => {
    for (let i = 0; i < 2; i++) {
      tone(c, t + i * 0.24, 130, 0.28, 'sine', 0.55, 55)
      noise(c, t + i * 0.24, 0.1, 0.3, 'lowpass', 1500, 300)
    }
    tone(c, t + 0.5, 440, 0.45, 'triangle', 0.22, 330)
    tone(c, t + 0.5, 220, 0.5, 'sawtooth', 0.08, 165)
  },
  // ライフが減った：ガラスが割れる鋭い音と、重い鼓動
  life: (c, t) => {
    noise(c, t, 0.16, 0.34, 'highpass', 4500)
    tone(c, t, 1800, 0.18, 'square', 0.1, 500)
    tone(c, t + 0.05, 90, 0.4, 'sine', 0.5, 45)
    tone(c, t + 0.28, 80, 0.3, 'sine', 0.4, 45) // 鼓動（どくん、どくん）
    tone(c, t + 0.3, 392, 0.5, 'triangle', 0.14, 262)
    tone(c, t + 0.3, 330, 0.5, 'triangle', 0.1, 196)
  },
  // 推しステージスキルの発動：上昇するきらめきと、澄んだ鐘の和音
  stage: (c, t) => {
    tone(c, t, 300, 0.32, 'sine', 0.16, 1400)
    noise(c, t, 0.35, 0.08, 'highpass', 5000)
    ;[1047, 1319, 1568, 2093].forEach((f, i) => tone(c, t + 0.22 + i * 0.07, f, 0.7, 'sine', 0.16))
    tone(c, t + 0.22, 523, 0.8, 'triangle', 0.12)
  },
  // ホロメンの登場：空を切って降りてきて、どん、と着地して、きらめく
  debut: (c, t) => {
    noise(c, t, 0.26, 0.16, 'bandpass', 900, 300, 1.1)
    tone(c, t + 0.26, 120, 0.22, 'sine', 0.42, 55)
    noise(c, t + 0.26, 0.08, 0.22, 'lowpass', 1200, 300)
    tone(c, t + 0.3, 880, 0.3, 'triangle', 0.14)
    tone(c, t + 0.36, 1319, 0.34, 'sine', 0.12)
  },
  // 回復：やさしく上がる、澄んだ3音
  heal: (c, t) => {
    ;[523, 659, 784, 1047].forEach((f, i) => tone(c, t + i * 0.07, f, 0.4, 'sine', 0.17))
    noise(c, t, 0.4, 0.04, 'highpass', 6500)
  },
  // パワーアップ：力がみなぎって、駆け上がる
  powerUp: (c, t) => {
    tone(c, t, 220, 0.4, 'sawtooth', 0.1, 880)
    ;[440, 554, 659, 880].forEach((f, i) => tone(c, t + 0.1 + i * 0.06, f, 0.3, 'square', 0.07))
    tone(c, t + 0.36, 1319, 0.5, 'triangle', 0.18)
    noise(c, t + 0.3, 0.25, 0.1, 'highpass', 4000)
  },
  // ドロー：カードをめくるような、軽くすべる音
  draw: (c, t) => {
    noise(c, t, 0.12, 0.2, 'bandpass', 1500, 3400, 1.2)
    tone(c, t + 0.1, 520, 0.05, 'sine', 0.1, 360)
  },
  step: (c, t) => {
    tone(c, t, 740, 0.12, 'triangle', 0.14)
    tone(c, t + 0.07, 988, 0.14, 'triangle', 0.12)
  },
  skill: (c, t) => {
    tone(c, t, 330, 0.35, 'sawtooth', 0.08, 880)
    ;[880, 1175, 1568].forEach((f, i) => tone(c, t + 0.18 + i * 0.07, f, 0.3, 'sine', 0.1))
  },
  slide: (c, t) => {
    noise(c, t, 0.3, 0.16, 'bandpass', 900, 2600, 1.1)
    tone(c, t + 0.28, 260, 0.1, 'sine', 0.14, 160)
  },
  cutin: (c, t) => {
    // どん！と低く鳴って、鋭い音が走り、決めの和音が響く
    tone(c, t, 90, 0.5, 'sine', 0.4, 45)
    noise(c, t, 0.35, 0.3, 'bandpass', 400, 4500, 0.9)
    tone(c, t + 0.1, 220, 0.4, 'sawtooth', 0.1, 1100)
    ;[392, 494, 587, 784].forEach((f, i) => tone(c, t + 0.42 + i * 0.03, f, 0.9, 'sawtooth', 0.07))
    tone(c, t + 0.42, 1568, 0.7, 'sine', 0.08)
  },
  cutinSp: (c, t) => {
    // さらに重く、長く、きらびやかに（必殺技）
    tone(c, t, 70, 0.9, 'sine', 0.5, 35)
    noise(c, t, 0.6, 0.38, 'bandpass', 300, 6000, 0.8)
    tone(c, t + 0.05, 180, 0.7, 'sawtooth', 0.12, 1800)
    noise(c, t + 0.45, 0.2, 0.4, 'lowpass', 1800, 200)
    tone(c, t + 0.45, 110, 0.5, 'sine', 0.45, 50)
    ;[330, 415, 494, 659, 988].forEach((f, i) => tone(c, t + 0.5 + i * 0.05, f, 1.3, 'sawtooth', 0.07))
    ;[1319, 1760, 2093].forEach((f, i) => tone(c, t + 0.7 + i * 0.1, f, 0.9, 'sine', 0.09))
  },
  win: (c, t) => {
    ;[523, 659, 784, 1047].forEach((f, i) => tone(c, t + i * 0.14, f, 0.34, 'triangle', 0.2))
    ;[523, 659, 784, 1047].forEach((f) => tone(c, t + 0.6, f, 0.8, 'sine', 0.09))
  },
  lose: (c, t) => {
    ;[392, 349, 311, 262].forEach((f, i) => tone(c, t + i * 0.2, f, 0.4, 'triangle', 0.17))
  },
}

// 同じ音が、連続で鳴りすぎないよう、間隔をあける（盤面を一度に読み込んだときなど）
const MIN_GAP_MS: Partial<Record<SoundName, number>> = { draw: 60, heal: 200, powerUp: 200, debut: 200, life: 250, slide: 150, move: 90, rest: 90, reveal: 120, power: 120, hit: 150, fly: 120, yell: 120, shuffle: 400, chip: 60 }
const lastAt: Partial<Record<SoundName, number>> = {}

export function playSound(name: SoundName): void {
  if (activeCount === 0) return // 音を使う画面を開いていないときは、鳴らさない
  if (!settings.enabled || settings.volume <= 0) return
  const now = performance.now()
  if (now - (lastAt[name] ?? -1e9) < (MIN_GAP_MS[name] ?? 40)) return
  lastAt[name] = now
  const c = audio()
  if (!c) return
  if (c.state !== 'running') {
    arm() // まだ、音が許されていない（画面を、タップしていない）：次のタップで、許可を取る
    return
  }
  try {
    RECIPES[name](c, c.currentTime + 0.01)
  } catch {
    /* 鳴らせなくても、対戦は続けられる */
  }
}

// プレイログの種類から、鳴らす音を決める（盤面の変化から作られるので、自分の操作も、相手の操作も、同じように鳴る）。
// ダメージ・攻撃・シャッフルは、演出（pushFx）の側で鳴らす。ターンチェンジのときは、ステップの音は重ねない
export function soundsForLog(kinds: string[], opts?: { oppOnlyDice?: boolean }): SoundName[] {
  const set = new Set(kinds)
  const out: SoundName[] = []
  // ターンチェンジ・ステップの音は、画面の帯が出るときに鳴らす（TurnChangeBanner）。ログからは鳴らさない
  if (set.has('dice') && !opts?.oppOnlyDice) out.push('dice')
  // パワーアップ・回復の音は、演出（pushFx）の側で鳴らす
  if (set.has('reveal')) out.push('reveal')
  if (set.has('rest')) out.push('rest')
  if (set.has('move')) out.push('move')
  return out.slice(0, 3)
}