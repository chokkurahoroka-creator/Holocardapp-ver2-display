// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCardDetailForPreview } from '../hooks/useCardDetailForPreview'
import { YELL_COLOR_HEX } from '../types/artsSkills'
import type { DeckCard } from '../utils/deckImage'
import { AbilityText } from './AbilityText'

type Props = {
  card: DeckCard
  imageWidth?: number // カード画像の幅（px）
  zoomable?: boolean // 画像をクリックすると、拡大表示する（PC）
}

// カード画像の拡大表示（画面の中央に大きく出す。クリック・Escで閉じる）
function CardZoom({ card, onClose }: { card: DeckCard; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const h = typeof window === 'undefined' ? 800 : window.innerHeight
  const w = Math.round(Math.min((typeof window === 'undefined' ? 1200 : window.innerWidth) - 48, (h - 48) * (63 / 88), 640))
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${card.card_name}（拡大）`} className="fixed inset-0 z-[98] grid cursor-zoom-out place-items-center bg-black/80 p-4" onClick={onClose}>
      <img src={card.image_url ?? ''} alt={card.card_name} draggable={false} style={{ width: w, height: Math.round(w * (88 / 63)), objectFit: 'cover', borderRadius: 16, boxShadow: '0 12px 50px rgba(0,0,0,0.85)', border: '3px solid rgba(255,255,255,0.9)' }} />
    </div>,
    document.body
  )
}

// エールのコスト（色の丸と、その数）
function CostDots({ cost }: { cost: { color: string; count: number }[] }) {
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      {cost.map((c, i) => (
        <span key={i} className="inline-flex items-center gap-0.5">
          <span style={{ width: 15, height: 15, borderRadius: '50%', background: YELL_COLOR_HEX[c.color] ?? '#9aa5a8', border: '1px solid rgba(255,255,255,0.8)', display: 'inline-block' }} title={c.color} />
          <span className="hud-mono text-xs font-bold text-[#cfe7ec]">×{c.count}</span>
        </span>
      ))}
    </span>
  )
}

// カードのプレビュー。大きな画像の横に、カード名・種類・HP・固有スキル・アーツの効果を並べる
export function CardPreview({ card, imageWidth = 210, zoomable = false }: Props) {
  const { detail, loading, error } = useCardDetailForPreview(card.id)
  const [zoom, setZoom] = useState(false)
  const imageHeight = Math.round(imageWidth * (88 / 63))
  const skills = detail?.skills.filter((s) => s.title || s.text) ?? []
  const arts = detail?.arts.filter((a) => a.name || a.effectText || a.damage) ?? []

  return (
    <div className="flex flex-wrap gap-3">
      <div className="shrink-0">
        {card.image_url ? (
          <img
            src={card.image_url}
            alt={card.card_name}
            draggable={false}
            onClick={zoomable ? () => setZoom(true) : undefined}
            title={zoomable ? 'クリックで拡大' : undefined}
            style={{ width: imageWidth, height: imageHeight, objectFit: 'cover', borderRadius: 8, display: 'block', boxShadow: '0 2px 10px rgba(0,0,0,0.6)', cursor: zoomable ? 'zoom-in' : undefined }}
          />
        ) : (
          <div style={{ width: imageWidth, height: imageHeight }} className="rounded-lg bg-[#26324f] text-sm text-[#9fc3ca] flex items-center justify-center text-center p-2">
            {card.card_name}
          </div>
        )}
      </div>

      {zoom && zoomable && card.image_url && <CardZoom card={card} onClose={() => setZoom(false)} />}

      <div className="min-w-[200px] flex-1 text-[13px] text-[#eaf7f9] sm:text-sm">
        <div className="break-all text-lg font-bold leading-tight text-white sm:text-xl">{card.card_name}</div>
        <div className="hud-mono mt-1 text-[11px] text-[#b4d6dc] sm:text-xs">
          {card.set_code} {card.type}
          {card.card_type ? ` / ${card.card_type}` : ''}
          {(detail?.stage ?? card.stage) ? ` / ${detail?.stage ?? card.stage}` : ''}
          {(detail?.attribute ?? card.attribute) ? ` / ${detail?.attribute ?? card.attribute}` : ''}
        </div>

        {detail && (detail.hp !== null || detail.baton_touch_cost !== null) && (
          <div className="mt-2 flex gap-4 text-sm font-semibold text-white">
            {detail.hp !== null && <span>HP <b className="text-base text-[#ffd76a]">{detail.hp}</b></span>}
            {detail.baton_touch_cost !== null && <span>バトンタッチ <b className="text-base text-[#ffd76a]">{detail.baton_touch_cost}</b></span>}
          </div>
        )}
        {detail?.tags && <div className="mt-1.5 break-all text-xs text-[#b4d6dc]">{detail.tags}</div>}

        {loading && <p className="mt-2 text-sm text-[#b4d6dc]">効果を読み込み中...</p>}
        {error && <p className="mt-2 text-sm text-[#ff6b6b]">効果を取得できませんでした: {error}</p>}

        {skills.length > 0 && (
          <div className="mt-4">
            <div className="hud-mono mb-1.5 text-xs font-bold tracking-[0.2em] text-[#4ce0e6]">SKILLS</div>
            <ul className="flex flex-col gap-2.5">
              {skills.map((s, i) => (
                <li key={i} className="rounded-md border border-[#1d4d5c] bg-[#0a2029] p-3" style={{ borderLeft: '4px solid #4ce0e6' }}>
                  <div className="flex flex-wrap items-center gap-2">
                    {s.skillType && s.skillType !== 'ー' && <span className="rounded bg-[#4ce0e6]/25 px-2 py-0.5 text-xs font-bold text-[#7be8ee]">{s.skillType}</span>}
                    <span className="text-base font-bold text-white">{s.title}</span>
                    {s.powerCost && <span className="hud-mono text-xs font-bold text-[#ffd76a]">ホロパワー -{s.powerCost}</span>}
                  </div>
                  {s.text && <AbilityText text={s.text} className="mt-2" />}
                </li>
              ))}
            </ul>
          </div>
        )}

        {arts.length > 0 && (
          <div className="mt-4">
            <div className="hud-mono mb-1.5 text-xs font-bold tracking-[0.2em] text-[#ffd76a]">ARTS</div>
            <ul className="flex flex-col gap-2.5">
              {arts.map((a, i) => (
                <li key={i} className="rounded-md border border-[#1d4d5c] bg-[#0a2029] p-3" style={{ borderLeft: '4px solid #ffd76a' }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <CostDots cost={a.yellCost ?? []} />
                    <span className="text-base font-bold text-white">{a.name}</span>
                    {a.damage && <span className="hud-mono ml-auto text-xl font-extrabold text-[#ffd76a]">{a.damage}</span>}
                  </div>
                  {a.specialAttackColor && (
                    <div className="mt-1 text-[13px] font-semibold text-[#cfe7ec]">
                      特攻: <span style={{ color: YELL_COLOR_HEX[a.specialAttackColor] ?? '#cfe7ec', fontWeight: 800 }}>{a.specialAttackColor}</span>
                      {a.specialAttackDamage ? ` +${a.specialAttackDamage}` : ''}
                    </div>
                  )}
                  {a.effectText && <AbilityText text={a.effectText} className="mt-2" />}
                </li>
              ))}
            </ul>
          </div>
        )}

        {detail && skills.length === 0 && arts.length === 0 && !loading && <p className="mt-2 text-sm text-[#b4d6dc]">固有スキル・アーツの登録はありません</p>}
      </div>
    </div>
  )
}