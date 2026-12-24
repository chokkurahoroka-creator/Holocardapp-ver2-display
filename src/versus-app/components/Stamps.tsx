// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Side } from '../utils/playfield'

// 対戦ルームのスタンプ：あいさつ・ひとこと用の、軽いイラスト付きのスタンプ。押すと、相手の画面（と、観戦）に、ふわっと出る。
// イラストは、すべて、このファイルの中の SVG（画像ファイルは、使わない）

export type StampKey = 'sugoi' | 'tsuyo' | 'thanks' | 'miss' | 'sorry'

export const STAMPS: { key: StampKey; label: string; bg: string }[] = [
  { key: 'sugoi', label: 'すごい！', bg: '#fff3b0' },
  { key: 'tsuyo', label: 'つよっ！！', bg: '#ffd9a8' },
  { key: 'thanks', label: 'ありがとうございました', bg: '#ffd1e3' },
  { key: 'miss', label: '操作ミスです、すみません', bg: '#cfe9ff' },
  { key: 'sorry', label: 'ごめんなさい', bg: '#dcd2ff' },
]

export function isStampKey(v: unknown): v is StampKey {
  return typeof v === 'string' && STAMPS.some((s) => s.key === v)
}

export function stampLabel(key: StampKey): string {
  return STAMPS.find((s) => s.key === key)?.label ?? ''
}

const INK = '#5a3d00'

// 5つのとがった星
function star(cx: number, cy: number, R: number, r: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const rad = i % 2 === 0 ? R : r
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`)
  }
  return pts.join(' ')
}
// きらきら（4つのとがり）
const sparkle = (cx: number, cy: number, s: number): string => `M${cx} ${cy - s} Q${cx} ${cy} ${cx + s} ${cy} Q${cx} ${cy} ${cx} ${cy + s} Q${cx} ${cy} ${cx - s} ${cy} Q${cx} ${cy} ${cx} ${cy - s}Z`
// ハート
const heart = (cx: number, cy: number, s: number): string => `M${cx} ${cy + s} C${cx - s * 1.6} ${cy - s * 0.2} ${cx - s * 0.7} ${cy - s * 1.2} ${cx} ${cy - s * 0.3} C${cx + s * 0.7} ${cy - s * 1.2} ${cx + s * 1.6} ${cy - s * 0.2} ${cx} ${cy + s}Z`

function Face({ children }: { children: ReactNode }) {
  return (
    <>
      <circle cx="32" cy="34" r="22" fill="#ffd966" stroke={INK} strokeWidth="2.5" />
      {children}
    </>
  )
}

export function StampIcon({ stamp, size = 64 }: { stamp: StampKey; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ display: 'block' }}>
      {stamp === 'sugoi' && (
        <>
          <Face>
            <polygon points={star(24, 30, 6.5, 2.8)} fill="#ff3d71" stroke={INK} strokeWidth="1" />
            <polygon points={star(40, 30, 6.5, 2.8)} fill="#ff3d71" stroke={INK} strokeWidth="1" />
            <path d="M21 40 Q32 56 43 40 Z" fill="#7a1f1f" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            <path d="M25 46 Q32 51 39 46" fill="#ff8aa0" />
          </Face>
          <path d={sparkle(9, 12, 6)} fill="#38bdf8" />
          <path d={sparkle(55, 9, 5)} fill="#38bdf8" />
          <path d={sparkle(58, 50, 5)} fill="#fb7185" />
        </>
      )}
      {stamp === 'tsuyo' && (
        <>
          <Face>
            <path d="M17 23 L28 28 M47 23 L36 28" stroke={INK} strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="24" cy="32" r="2.8" fill={INK} />
            <circle cx="40" cy="32" r="2.8" fill={INK} />
            <path d="M21 41 Q32 50 43 41" fill="#fff" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M24 44 H40" stroke={INK} strokeWidth="1.4" />
          </Face>
          <polygon points="53,3 43,23 50,23 45,40 61,16 53,16" fill="#fde047" stroke="#92400e" strokeWidth="2" strokeLinejoin="round" />
        </>
      )}
      {stamp === 'thanks' && (
        <>
          <Face>
            <path d="M18 32 Q24 24 30 32 M34 32 Q40 24 46 32" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
            <circle cx="17" cy="40" r="4.4" fill="#ff8aa0" opacity="0.7" />
            <circle cx="47" cy="40" r="4.4" fill="#ff8aa0" opacity="0.7" />
            <path d="M25 41 Q32 49 39 41" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
          </Face>
          <path d={heart(10, 11, 5)} fill="#fb7185" stroke="#9f1239" strokeWidth="1" />
          <path d={heart(55, 13, 4)} fill="#f472b6" stroke="#9d174d" strokeWidth="1" />
        </>
      )}
      {stamp === 'miss' && (
        <>
          <Face>
            <path d="M17 27 L28 22 M47 27 L36 22" stroke={INK} strokeWidth="3" strokeLinecap="round" />
            <circle cx="24" cy="32" r="2.8" fill={INK} />
            <circle cx="40" cy="32" r="2.8" fill={INK} />
            <path d="M23 45 Q27.5 40 32 45 T41 45" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
          </Face>
          <path d="M52 6 Q60 18 52 24 Q44 18 52 6Z" fill="#7dd3fc" stroke="#0369a1" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M8 10 L11 20 M15 8 L16 18" stroke="#64748b" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {stamp === 'sorry' && (
        <>
          <Face>
            <path d="M18 29 Q24 36 30 29 M34 29 Q40 36 46 29" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
            <path d="M23 35 Q20 44 23 52 M41 35 Q44 44 41 52" fill="none" stroke="#38bdf8" strokeWidth="3.4" strokeLinecap="round" />
            <path d="M25 47 Q32 40 39 47" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
          </Face>
        </>
      )}
    </svg>
  )
}

// スタンプを選ぶボタン（右上のボタンの並びに置く）。押すと、スタンプの一覧が、下に開く。連打できないように、送ったあと、少しの間、押せない
export function StampPicker({ onSend }: { onSend: (key: StampKey) => void }) {
  const [open, setOpen] = useState(false)
  const [cool, setCool] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const send = (key: StampKey) => {
    if (cool) return
    onSend(key)
    setOpen(false)
    setCool(true)
    timer.current = window.setTimeout(() => setCool(false), 2500)
  }

  return (
    <div ref={wrap} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="true" title="スタンプを送る" aria-label="スタンプ" className="grid place-items-center rounded-full border text-[#4ce0e6] shadow-lg" style={{ width: 38, height: 38, borderColor: open ? '#4ce0e6' : 'rgba(76,224,230,0.7)', background: open ? 'rgba(76,224,230,0.28)' : 'rgba(6,18,23,0.9)' }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 14.5Q12 18 15.5 14.5" />
          <path d="M9 9.5h.01M15 9.5h.01" strokeWidth="3" />
        </svg>
      </button>
      {open && (
        <div role="menu" aria-label="スタンプ" className="absolute right-0 top-full z-[80] mt-2 grid w-[min(300px,calc(100vw-16px))] grid-cols-3 gap-1.5 rounded-xl border border-[#4ce0e6]/60 bg-[#061217]/97 p-2 shadow-2xl">
          {STAMPS.map((s) => (
            <button key={s.key} type="button" role="menuitem" disabled={cool} onClick={() => send(s.key)} className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-center outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[#4ce0e6] disabled:opacity-40" style={{ background: s.bg }}>
              <StampIcon stamp={s.key} size={50} />
              <span className="text-[11px] font-extrabold leading-tight text-[#2b1d00]">{s.label}</span>
            </button>
          ))}
          {cool && <p className="col-span-3 text-center text-[10px] text-[#9fc3ca]">少し待ってから、もう一度送れます</p>}
        </div>
      )}
    </div>
  )
}

// 盤面に出る、スタンプのふきだし（出て、少し止まって、消える）
export type StampShow = { id: number; side: Side; key: StampKey }

export function StampBubbles({ items, onDone }: { items: StampShow[]; onDone: (id: number) => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-0 z-[66] overflow-hidden">
      <style>{`@keyframes stamp-pop{0%{opacity:0;transform:translate(-50%,0) scale(.3)}12%{opacity:1;transform:translate(-50%,0) scale(1.18)}22%{transform:translate(-50%,0) scale(1)}84%{opacity:1;transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-14px) scale(.96)}}@media (prefers-reduced-motion: reduce){.stamp-bubble{animation-duration:.01s !important}}`}</style>
      {items.map((it, i) => {
        const s = STAMPS.find((x) => x.key === it.key)!
        const tint = it.side === 'me' ? '#4ce0e6' : '#ff7066'
        return (
          <div
            key={it.id}
            className="stamp-bubble absolute flex flex-col items-center gap-1 rounded-2xl px-3 py-2 shadow-2xl"
            style={{ left: `${50 + (i % 3) * 9 - 9}%`, ...(it.side === 'opp' ? { top: '24%' } : { bottom: '26%' }), background: s.bg, border: `4px solid ${tint}`, animation: 'stamp-pop 2.8s ease-out forwards' }}
            onAnimationEnd={() => onDone(it.id)}
          >
            <StampIcon stamp={it.key} size={88} />
            <span className="max-w-[220px] text-center text-base font-extrabold leading-tight text-[#2b1d00] sm:text-lg">{s.label}</span>
          </div>
        )
      })}
    </div>
  )
}