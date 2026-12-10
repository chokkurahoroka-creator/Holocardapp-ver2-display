// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { playSound } from '../utils/sound'
import { SparkleBurst } from './SparkleBurst'

// 推しスキル・SP推しスキルを使ったときの、カットイン（必殺技のような、派手な演出）。
// 推しホロメンのカードが、斜めの帯の上で、勢いよく飛び込んできて、スキルの名前がドンと出る。SPは、より大きく、金色で、長く出す。
// 自分が使ったときも、相手が使ったときも出る（盤面の変化から、それぞれの画面で出す）
export type SkillCut = {
  id: number
  side: 'me' | 'opp'
  who: string // 「あなた」「相手」など
  which: 'oshi' | 'sp'
  title: string // スキルの名前
  image?: string // 推しホロメンのカードの絵
  oshiName?: string
  cost: number // 使うホロパワーの枚数
  costCards: CostCard[] // 実際に使った（ホロパワーから、アーカイブへ送られた）カード。1枚ずつ、増えていく
  at: number // カットインを作った時刻（ミリ秒）
}
// コストとして使った、ホロパワーのカード
export type CostCard = { image?: string; name: string }

const SPEED = 2 // 再生の速さ（倍速）
const BASE_MS = 2700 / SPEED // もとの長さ
const BASE_SP_MS = 3300 / SPEED
const EXTRA_MS = 1000 // 全体の長さを、1秒のばす（入りと退場の速さは、そのまま。決まった状態で見せている時間を、のばす）
const CUT_MS = BASE_MS + EXTRA_MS
const CUT_SP_MS = BASE_SP_MS + EXTRA_MS
const BURST_MS = 2000 // 右上・左下のきらめき：参考動画の1秒に、1秒たして、2秒かけて出す

const THEME = {
  oshi: { a: '#22d3ee', b: '#2563eb', glow: '#67e8f9', label: '推しスキル' },
  sp: { a: '#fbbf24', b: '#dc2626', glow: '#fde047', label: 'SP推しスキル' },
}

const CSS_TEMPLATE = `
@keyframes sc-dim{0%{opacity:0}8%{opacity:1}88%{opacity:1}100%{opacity:0}}
@keyframes sc-spin{from{transform:rotate(0deg) scale(1.15)}to{transform:rotate(360deg) scale(1.15)}}
@keyframes sc-lines{0%{opacity:0}8%{opacity:1}85%{opacity:1}100%{opacity:0}}
@keyframes sc-band-in{0%{transform:translateX(var(--from)) skewX(var(--skew))}14%{transform:translateX(0) skewX(var(--skew))}86%{transform:translateX(0) skewX(var(--skew))}100%{transform:translateX(calc(var(--from) * -1)) skewX(var(--skew))}}
@keyframes sc-card-in{0%{transform:translateX(var(--from)) rotate(var(--rot)) scale(.8);opacity:0}16%{transform:translateX(calc(var(--dir) * -24px)) rotate(var(--rot)) scale(1.12);opacity:1}24%{transform:translateX(0) rotate(var(--rot)) scale(1)}86%{transform:translateX(0) rotate(var(--rot)) scale(1.04);opacity:1}100%{transform:translateX(calc(var(--from) * -1)) rotate(var(--rot)) scale(1);opacity:0}}
@keyframes sc-text-in{0%{transform:translateX(calc(var(--from) * -1)) scale(1.4);opacity:0}18%{transform:translateX(calc(var(--dir) * 18px)) scale(1.18);opacity:1}26%{transform:translateX(0) scale(1)}86%{transform:translateX(0) scale(1.03);opacity:1}100%{transform:translateX(var(--from)) scale(1);opacity:0}}
@keyframes sc-label-in{0%{transform:translateY(-18px);opacity:0}24%{transform:translateY(-18px);opacity:0}34%{transform:translateY(0);opacity:1}86%{opacity:1}100%{opacity:0}}
@keyframes sc-flash{0%,16%{opacity:0}19%{opacity:.95}40%{opacity:0}100%{opacity:0}}
@keyframes sc-shake{0%,16%,52%,100%{transform:translate(0,0)}19%{transform:translate(-16px,9px)}25%{transform:translate(14px,-8px)}31%{transform:translate(-11px,6px)}37%{transform:translate(8px,-5px)}43%{transform:translate(-4px,3px)}}
@keyframes sc-ring{0%{transform:translate(-50%,-50%) scale(.2);opacity:.95}100%{transform:translate(-50%,-50%) scale(2.6);opacity:0}}
@keyframes sc-mark{0%{transform:scale(.6);opacity:0}20%{opacity:.2}86%{opacity:.16}100%{transform:scale(1.15);opacity:0}}
@keyframes sc-spark{0%{transform:rotate(var(--r)) translateX(0) scaleX(.2);opacity:1}100%{transform:rotate(var(--r)) translateX(var(--d)) scaleX(1.2);opacity:0}}
@keyframes sc-sheen{0%{transform:translateX(-120%)}100%{transform:translateX(220%)}}
@keyframes sc-cost-wrap{0%,30%{opacity:0;transform:translateY(10px)}40%{opacity:1;transform:translateY(0)}86%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(0)}}
@keyframes sc-cost-pop{0%{transform:translateY(26px) scale(.6);opacity:0}60%{transform:translateY(-5px) scale(1.08);opacity:1}100%{transform:translateY(0) scale(1);opacity:1}}
@media (prefers-reduced-motion: reduce){.sc-motion{animation:none!important}.sc-still{opacity:1!important;transform:none!important}}
`

// カットインの全体の長さに合わせて動くキーフレームだけ、時間をのばす。
// 80%より前（入り・衝撃・ゆれ）は、もとの時刻のまま、80%以降（見せている状態の終わり・退場）は、のばした分だけ後ろへずらす。
// 輪・火花・光の筋など、自分の長さで動くものは、そのまま
const STRETCHED = /^@keyframes sc-(dim|lines|band-in|card-in|text-in|label-in|flash|shake|mark|cost-wrap)\{/
function buildCss(baseMs: number): string {
  const total = baseMs + EXTRA_MS
  const mapPct = (p: number): number => {
    const t = p >= 80 ? (p / 100) * baseMs + EXTRA_MS : (p / 100) * baseMs
    return Math.round((t / total) * 10000) / 100
  }
  return CSS_TEMPLATE.split('\n')
    .map((line) => (STRETCHED.test(line) ? line.replace(/([{},])(\d+(?:\.\d+)?)%(?=\s*[,{])/g, (_m, pre: string, n: string) => `${pre}${mapPct(Number(n))}%`) : line))
    .join('\n')
}
const CSS_OSHI = buildCss(BASE_MS)
const CSS_SP = buildCss(BASE_SP_MS)

// コストのカード1枚（ホロパワーから、アーカイブへ送られた1枚）。まだ届いていないときは、点線の枠
function CostSlot({ card, index, cutAt, w, h, glow }: { card?: CostCard; index: number; cutAt: number; w: number; h: number; glow: string }) {
  // 出てくる時刻：最初からわかっているカードは、枠が見えはじめてから／あとから届いたカードは、届いてすぐ
  const [delay] = useState(() => Math.max(0, 0.46 - (Date.now() - cutAt) / 1000) + index * 0.1)
  return (
    <div
      className="sc-motion"
      style={{
        width: w,
        height: h,
        flex: 'none',
        borderRadius: 8,
        overflow: 'hidden',
        background: '#0b1220',
        border: card ? '3px solid #fff' : '2px dashed rgba(255,255,255,0.75)',
        boxShadow: card ? `0 0 18px ${glow}, 0 8px 20px rgba(0,0,0,0.7)` : 'none',
        opacity: card ? undefined : 0.85,
        animation: card ? `sc-cost-pop 0.34s ${delay.toFixed(2)}s cubic-bezier(.2,.9,.3,1) both` : undefined,
      }}
    >
      {card &&
        (card.image ? (
          <img src={card.image} alt={card.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#fff', fontSize: 10, fontWeight: 800, padding: 4, textAlign: 'center' }}>{card.name}</div>
        ))}
    </div>
  )
}

export function SkillCutIn({ cuts, onDone }: { cuts: SkillCut[]; onDone: (id: number) => void }) {
  const cut = cuts[0] // 重なったときは、1つずつ、順番に出す
  const cutId = cut?.id
  const cutWhich = cut?.which
  useEffect(() => {
    if (cutId === undefined) return
    // コストのカードが、あとから増えても（カットインの中身が更新されても）、時間は、やり直さない
    const t = window.setTimeout(() => onDone(cutId), cutWhich === 'sp' ? CUT_SP_MS : CUT_MS)
    return () => window.clearTimeout(t)
  }, [cutId, cutWhich, onDone])
  useEffect(() => {
    if (cutId === undefined) return
    // 衝撃（カードが決まる瞬間）に合わせて、音を鳴らす
    const t = window.setTimeout(() => playSound(cutWhich === 'sp' ? 'cutinSp' : 'cutin'), ((cutWhich === 'sp' ? BASE_SP_MS : BASE_MS) * 0.17 - 70))
    return () => window.clearTimeout(t)
  }, [cutId, cutWhich])
  if (!cut) return null

  const th = THEME[cut.which]
  const sp = cut.which === 'sp'
  const dur = (sp ? CUT_SP_MS : CUT_MS) / 1000 // 全体の長さ（のばしたあと）
  const dir = cut.side === 'me' ? 1 : -1 // 自分：カードが左から・文字が右から／相手：その逆
  const vars = { '--from': `${dir * -120}vw`, '--dir': dir, '--rot': `${dir * -5}deg`, '--skew': `${dir * -8}deg` } as CSSProperties
  const fullAnim = (name: string, extra = ''): CSSProperties => ({ animation: `${name} ${dur}s ${extra} both` })
  const impact = ((sp ? BASE_SP_MS : BASE_MS) / 1000) * 0.17 // カードが決まって、衝撃が出る時刻（秒。入りの速さは、のばす前と同じ）

  // ===== 大きさは、画面の大きさから、はみ出さないように計算する（PCで見切れないように、すべて、画面の内側に収める） =====
  const vw = typeof window === 'undefined' ? 1280 : window.innerWidth
  const vh = typeof window === 'undefined' ? 720 : window.innerHeight
  const narrow = vw < 720 || vh > vw // スマホ（縦長）：スキル名を、カードの下に置く
  const margin = Math.round(Math.max(12, Math.min(vw, vh) * 0.05))
  const titleText = cut.title || th.label
  const len = Math.max(1, Array.from(titleText).length)
  const maxTitlePx = sp ? 112 : 96
  const labelPx = narrow ? 13 : Math.round(Math.max(13, Math.min(28, vh * 0.032)))
  const namePx = narrow ? 12 : Math.round(Math.max(12, Math.min(22, vh * 0.026)))
  // カードの大きさ
  const cardH = narrow ? Math.round(Math.min(vh * 0.3, ((vw * 0.5) * 88) / 63)) : Math.round(Math.min(vh * 0.62, Math.max(230, vh * 0.5)))
  const cardW = Math.round((cardH * 63) / 88)
  // スキル名が使える横幅
  const availW = narrow ? vw - margin * 2 : vw - margin * 2 - cardW - 28
  // スキル名の大きさ：2行までに収まるように小さくする
  const perLine = Math.ceil(len / 2)
  const titlePx = Math.max(22, Math.min(maxTitlePx, Math.floor(availW / (perLine * 1.04)), Math.round(vh * 0.11)))
  const titleLines = Math.min(3, Math.max(1, Math.ceil((len * titlePx * 1.04) / availW)))
  const textH = labelPx + 10 + titleLines * Math.round(titlePx * 1.12) + 8 + namePx + 12
  // 帯の高さ：中身（カード・スキル名）が、収まる高さにする
  const needed = narrow ? cardH + 12 + textH + 36 : Math.max(textH + 40, Math.round(cardH * 0.82))
  const bandH = Math.round(Math.min(vh * 0.9, Math.max(narrow ? 280 : 170, Math.min(needed, vh * 0.9))))

  // 右上と左下の、きらめき（画面の隅に、少しはみ出して置く）
  const burstSize = Math.round(Math.max(150, Math.min(Math.min(vw, vh) * (narrow ? 0.62 : 0.5), 360)) * (sp ? 1.15 : 1))
  const burstOut = -Math.round(burstSize * 0.07)
  // コスト（ホロパワー）のカード：帯の下に、並べる
  const costN = Math.min(8, Math.max(0, cut.cost))
  const costLabelPx = narrow ? 12 : Math.round(Math.max(12, Math.min(18, vh * 0.022)))
  const roomBelow = (vh - bandH) / 2 - 14 - (costLabelPx + 14) - 8
  const costGap = 10
  const costH = Math.round(Math.max(60, Math.min(150, roomBelow, (((vw - margin * 2 - costGap * (costN - 1)) / Math.max(1, costN)) * 88) / 63)))
  const costW = Math.round((costH * 63) / 88)

  const card = (
    <div style={{ flex: 'none', height: cardH, width: cardW, position: 'relative' }}>
      <div className="sc-motion" style={{ width: '100%', height: '100%', borderRadius: 14, overflow: 'hidden', border: '4px solid #fff', background: '#0b1220', boxShadow: `0 0 36px ${th.glow}, 0 14px 40px rgba(0,0,0,0.8)`, ...fullAnim('sc-card-in', 'cubic-bezier(.2,.9,.3,1)') }}>
        {cut.image ? <img src={cut.image} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#fff', fontWeight: 800, padding: 8, textAlign: 'center' }}>{cut.oshiName ?? '推し'}</div>}
      </div>
    </div>
  )
  const textAlign = narrow ? 'center' : cut.side === 'me' ? 'right' : 'left'
  const text = (
    <div style={{ flex: narrow ? 'none' : 1, minWidth: 0, width: narrow ? '100%' : undefined, maxWidth: availW, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: narrow ? 'center' : cut.side === 'me' ? 'flex-end' : 'flex-start', textAlign, gap: 6 }}>
      <span className="sc-motion" style={{ fontSize: labelPx, fontWeight: 900, letterSpacing: '0.28em', color: '#fff', textShadow: `0 0 12px ${th.b}, 0 2px 4px rgba(0,0,0,0.8)`, background: 'rgba(0,0,0,0.45)', padding: '2px 14px', borderRadius: 4, ...fullAnim('sc-label-in') }}>
        {th.label}
      </span>
      <span className="sc-motion" style={{ fontSize: titlePx, lineHeight: 1.12, fontWeight: 900, color: '#fff', WebkitTextStroke: `${Math.max(3, Math.round(titlePx * 0.07))}px ${sp ? '#7f1d1d' : '#1e3a8a'}`, paintOrder: 'stroke fill', textShadow: `0 0 26px ${th.glow}, 0 6px 14px rgba(0,0,0,0.85)`, wordBreak: 'keep-all', overflowWrap: 'anywhere', maxWidth: '100%', ...fullAnim('sc-text-in', 'cubic-bezier(.16,1,.3,1)') }}>
        {titleText}
      </span>
      <span className="sc-motion" style={{ fontSize: namePx, fontWeight: 800, color: '#fff', textShadow: '0 2px 6px rgba(0,0,0,0.9)', ...fullAnim('sc-label-in') }}>
        {cut.who}の{cut.oshiName ? `　${cut.oshiName}` : ''}
      </span>
    </div>
  )

  return createPortal(
    <div role="status" aria-live="polite" aria-label={`${cut.who}が${th.label}「${cut.title}」を使いました`} style={{ position: 'fixed', inset: 0, zIndex: 97, pointerEvents: 'none', overflow: 'hidden', ...vars }}>
      <style>{sp ? CSS_SP : CSS_OSHI}</style>
      <div className="sc-motion" style={{ position: 'absolute', inset: 0, ...fullAnim('sc-shake', 'cubic-bezier(.2,.8,.3,1)') }}>
        {/* 暗くする */}
        <div className="sc-motion" style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0.5), rgba(0,0,0,0.88))', ...fullAnim('sc-dim') }} />

        {/* 集中線（回りながら広がる） */}
        <div className="sc-motion" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', ...fullAnim('sc-lines') }}>
          <div
            className="sc-motion"
            style={{
              width: '190vmax',
              height: '190vmax',
              flex: 'none',
              background: `repeating-conic-gradient(from 0deg, rgba(255,255,255,0) 0deg 3.2deg, ${th.glow}66 3.2deg 4.2deg, rgba(255,255,255,0) 4.2deg 8deg)`,
              WebkitMaskImage: 'radial-gradient(circle, transparent 14%, #000 52%)',
              maskImage: 'radial-gradient(circle, transparent 14%, #000 52%)',
              animation: `sc-spin ${(sp ? 5 : 8) / SPEED}s linear infinite`,
            }}
          />
        </div>

        {/* 透かしの大きな文字（SPだけ） */}
        {sp && (
          <div className="sc-motion" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 'clamp(70px, 22vmin, 300px)', fontWeight: 900, letterSpacing: '0.06em', color: th.glow, opacity: 0, WebkitTextStroke: '2px #fff', ...fullAnim('sc-mark') }}>
            SPECIAL
          </div>
        )}

        {/* 斜めの帯（背景）と、その上の、カード・スキル名。中身は、画面の内側に収まるように、余白をとって置く */}
        <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: bandH, marginTop: -bandH / 2 }}>
          <div
            className="sc-motion"
            style={{
              position: 'absolute',
              left: '-10vw',
              right: '-10vw',
              top: 0,
              bottom: 0,
              background: `linear-gradient(${cut.side === 'me' ? 100 : 260}deg, ${th.b} 0%, ${th.a} 55%, ${sp ? '#fff7ae' : '#ffffff'} 100%)`,
              borderTop: '5px solid #fff',
              borderBottom: '5px solid #fff',
              boxShadow: `0 0 50px ${th.glow}, 0 0 120px ${th.a}88`,
              overflow: 'hidden',
              ...fullAnim('sc-band-in', 'cubic-bezier(.16,1,.3,1)'),
            }}
          >
            {/* 光の筋が走る */}
            <div className="sc-motion" style={{ position: 'absolute', top: 0, bottom: 0, width: '22%', background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.75), rgba(255,255,255,0))', animation: `sc-sheen ${((sp ? 0.9 : 1.1) / SPEED).toFixed(2)}s ${(impact + 0.15 / SPEED).toFixed(2)}s ease-in-out ${sp ? 2 : 1} both` }} />
          </div>

          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: narrow ? 'column' : cut.side === 'me' ? 'row' : 'row-reverse',
              alignItems: 'center',
              justifyContent: narrow ? 'center' : 'flex-start',
              gap: narrow ? 12 : 28,
              padding: `0 ${margin}px`,
              boxSizing: 'border-box',
            }}
          >
            {card}
            {text}
          </div>
        </div>

        {/* 右上と左下の、きらめき（決まった瞬間から、2秒かけて出る） */}
        <div style={{ position: 'absolute', right: burstOut, top: burstOut, pointerEvents: 'none' }}>
          <SparkleBurst size={burstSize} durationMs={BURST_MS} delayMs={impact * 1000} />
        </div>
        <div style={{ position: 'absolute', left: burstOut, bottom: burstOut, pointerEvents: 'none' }}>
          <SparkleBurst size={burstSize} durationMs={BURST_MS} delayMs={impact * 1000} />
        </div>

        {/* 使ったコスト（ホロパワーのカード）：帯の下に、1枚ずつ出す */}
        {costN > 0 && (
          <div
            className="sc-motion"
            style={{ position: 'absolute', left: 0, right: 0, top: `calc(50% + ${Math.round(bandH / 2) + 14}px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, ...fullAnim('sc-cost-wrap') }}
          >
            <span style={{ fontSize: costLabelPx, fontWeight: 900, letterSpacing: '0.2em', color: '#fff', textShadow: `0 0 10px ${th.b}, 0 2px 4px rgba(0,0,0,0.85)`, background: 'rgba(0,0,0,0.55)', padding: '2px 14px', borderRadius: 4, whiteSpace: 'nowrap' }}>
              コスト　ホロパワー −{cut.cost}
            </span>
            <div style={{ display: 'flex', gap: costGap, justifyContent: 'center' }}>
              {Array.from({ length: costN }, (_, i) => (
                <CostSlot key={i} index={i} card={cut.costCards[i]} cutAt={cut.at} w={costW} h={costH} glow={th.glow} />
              ))}
            </div>
          </div>
        )}

        {/* 決まった瞬間の、衝撃の輪と、飛び散る火花 */}
        {[0, 0.12, ...(sp ? [0.24] : [])].map((d, i) => (
          <div key={i} className="sc-motion" style={{ position: 'absolute', left: '50%', top: '50%', width: '48vmin', height: '48vmin', borderRadius: '50%', border: `${sp ? 10 : 7}px solid ${i % 2 === 0 ? '#fff' : th.glow}`, boxShadow: `0 0 30px ${th.glow}`, opacity: 0, animation: `sc-ring ${((sp ? 0.9 : 0.7) / SPEED).toFixed(2)}s ${(impact + d / SPEED).toFixed(2)}s ease-out both` }} />
        ))}
        {Array.from({ length: sp ? 22 : 14 }, (_, i) => (
          <div
            key={i}
            className="sc-motion"
            style={
              {
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: 'clamp(40px, 9vmin, 110px)',
                height: 4,
                marginTop: -2,
                borderRadius: 4,
                background: `linear-gradient(90deg, #fff, ${i % 3 === 0 ? '#fde047' : th.glow})`,
                boxShadow: `0 0 10px ${th.glow}`,
                transformOrigin: '0 50%',
                '--r': `${(i / (sp ? 22 : 14)) * 360 + (i % 2) * 7}deg`,
                '--d': `${30 + (i % 4) * 12}vmin`,
                opacity: 0,
                animation: `sc-spark ${((0.65 + (i % 3) * 0.12) / SPEED).toFixed(2)}s ${(impact + ((i % 5) * 0.03) / SPEED).toFixed(2)}s ease-out both`,
              } as CSSProperties
            }
          />
        ))}

        {/* 白い閃光 */}
        <div className="sc-motion" style={{ position: 'absolute', inset: 0, background: sp ? 'radial-gradient(circle, #fff, #fde68a 60%, #fff)' : '#fff', mixBlendMode: 'screen', opacity: 0, ...fullAnim('sc-flash') }} />
      </div>
    </div>,
    document.body
  )
}