// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useCardDetailForPreview } from '../hooks/useCardDetailForPreview'
import { YELL_COLOR_HEX } from '../types/artsSkills'
import type { DeckCard } from '../utils/deckImage'
import { AbilityText } from './AbilityText'

// カードの固有スキルとアーツを、コンパクトに並べる（スマホの操作バーなど、狭い場所用）
export function CardEffects({ card }: { card: DeckCard }) {
  const { detail, loading, error } = useCardDetailForPreview(card.id)
  const skills = detail?.skills.filter((s) => s.title || s.text) ?? []
  const arts = detail?.arts.filter((a) => a.name || a.effectText || a.damage) ?? []

  if (loading) return <p className="text-sm text-[#b4d6dc]">効果を読み込み中...</p>
  if (error) return <p className="text-sm text-[#ff6b6b]">効果を取得できませんでした</p>
  if (skills.length === 0 && arts.length === 0) return <p className="text-sm text-[#b4d6dc]">固有スキル・アーツの登録はありません</p>

  return (
    <div className="flex flex-col gap-2 text-sm text-[#eaf7f9]">
      {skills.map((s, i) => (
        <div key={`s${i}`} className="rounded-md border border-[#1d4d5c] bg-[#0a2029] px-2.5 py-2" style={{ borderLeft: '4px solid #4ce0e6' }}>
          <div className="flex flex-wrap items-center gap-1.5">
            {s.skillType && s.skillType !== 'ー' && <span className="rounded bg-[#4ce0e6]/25 px-1.5 py-0.5 text-[11px] font-bold text-[#7be8ee]">{s.skillType}</span>}
            <span className="text-[15px] font-bold text-white">{s.title}</span>
            {s.powerCost && <span className="hud-mono text-xs font-bold text-[#ffd76a]">ホロパワー -{s.powerCost}</span>}
          </div>
          {s.text && <AbilityText text={s.text} variant="compact" className="mt-1" />}
        </div>
      ))}
      {arts.map((a, i) => (
        <div key={`a${i}`} className="rounded-md border border-[#1d4d5c] bg-[#0a2029] px-2.5 py-2" style={{ borderLeft: '4px solid #ffd76a' }}>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-[#ffd76a]/25 px-1.5 py-0.5 text-[11px] font-bold text-[#ffd76a]">アーツ</span>
            <span className="inline-flex items-center gap-1">
              {(a.yellCost ?? []).map((c, j) => (
                <span key={j} className="inline-flex items-center gap-0.5">
                  <span style={{ width: 14, height: 14, borderRadius: '50%', background: YELL_COLOR_HEX[c.color] ?? '#9aa5a8', border: '1px solid rgba(255,255,255,0.8)', display: 'inline-block' }} title={c.color} />
                  <span className="hud-mono text-xs font-bold text-[#cfe7ec]">×{c.count}</span>
                </span>
              ))}
            </span>
            <span className="text-[15px] font-bold text-white">{a.name}</span>
            {a.damage && <span className="hud-mono ml-auto text-lg font-extrabold text-[#ffd76a]">{a.damage}</span>}
          </div>
          {a.specialAttackColor && (
            <div className="mt-0.5 text-xs font-semibold text-[#cfe7ec]">
              特攻: <span style={{ color: YELL_COLOR_HEX[a.specialAttackColor] ?? '#cfe7ec', fontWeight: 800 }}>{a.specialAttackColor}</span>
              {a.specialAttackDamage ? ` +${a.specialAttackDamage}` : ''}
            </div>
          )}
          {a.effectText && <AbilityText text={a.effectText} variant="compact" className="mt-1" />}
        </div>
      ))}
    </div>
  )
}