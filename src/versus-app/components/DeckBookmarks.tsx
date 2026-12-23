// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useState, type ReactNode } from 'react'
import { fetchCardsByIds } from '../hooks/useDeckCards'
import type { DeckCard } from '../utils/deckImage'

// デッキ作成の「ブックマーク」の部品：ファイルのインデックスのようなタブ・しおりのアイコン・ブックマークした一覧。
// カードの見た目（タイル）は、使う側のものをそのまま使う（検索結果と、同じ見た目・同じ操作で、デッキに入れられる）

export type SearchTab = 'search' | 'bookmark'

const TABS: { key: SearchTab; label: string }[] = [
  { key: 'search', label: 'カードを探す' },
  { key: 'bookmark', label: 'ブックマーク' },
]

// 台形のタブ（ファイルのインデックス）。選んでいるタブは、下の線と、つながって、手前に出る
export function SearchTabs({ tab, onTab, count }: { tab: SearchTab; onTab: (t: SearchTab) => void; count: number }) {
  return (
    <div role="tablist" aria-label="カードの探し方" className="mb-3 flex items-end border-b-2 border-[#4ce0e6] pl-1">
      {TABS.map((t, i) => {
        const on = tab === t.key
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onTab(t.key)}
            className={`hud-font relative whitespace-nowrap px-7 text-xs font-bold transition-colors ${i > 0 ? '-ml-3' : ''} ${on ? 'z-10 py-2 text-[#04232a]' : 'py-1.5 text-[#9fc3ca] hover:text-white'}`}
            style={{
              clipPath: 'polygon(14px 0, calc(100% - 14px) 0, 100% 100%, 0 100%)', // 上が狭くて、下が広い、台形
              background: on ? 'linear-gradient(180deg, #7ff3f7, #4ce0e6)' : 'linear-gradient(180deg, #1a3a44, #0f2830)',
              marginBottom: on ? -2 : 0,
            }}
          >
            {t.label}
            {t.key === 'bookmark' && count > 0 && <span className="hud-mono ml-1.5 rounded-full bg-black/35 px-1.5 text-[10px] text-white">{count}</span>}
          </button>
        )
      })}
    </div>
  )
}

// カードの右下に重ねる、しおりのアイコン（カードのボタンの中に置くので、ボタンではなく、span）
export function BookmarkMark({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-pressed={on}
      aria-label={on ? 'ブックマークから外す' : 'ブックマークに追加'}
      title={on ? 'ブックマークから外す' : 'ブックマークに追加'}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          onToggle()
        }
      }}
      className="absolute bottom-1 right-1 z-10 grid h-6 w-6 cursor-pointer place-items-center rounded bg-black/60 outline-none hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-[#4ce0e6]"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill={on ? '#ffd76a' : 'none'} stroke={on ? '#ffd76a' : '#ffffff'} strokeWidth="2.2" strokeLinejoin="round">
        <path d="M6 3h12v18l-6-4.5L6 21z" />
      </svg>
    </span>
  )
}

// ブックマークしたカードを、カードの種類ごとに分ける。順番：推しホロメン → ホロメン → Buzzホロメン → サポート（種類ごと） → エール → その他
function groupLabel(c: DeckCard): string {
  const t = (c.card_type ?? '').trim()
  if (t.includes('推し')) return '推しホロメン'
  if (t.startsWith('エール')) return 'エール'
  if (t.startsWith('サポート')) return t
  if (t.includes('Buzz')) return 'Buzzホロメン'
  if (t.includes('ホロメン')) return 'ホロメン'
  return t || 'その他'
}
function groupRank(label: string): number {
  if (label === '推しホロメン') return 0
  if (label === 'ホロメン') return 1
  if (label === 'Buzzホロメン') return 2
  if (label.startsWith('サポート')) return 3
  if (label === 'エール') return 4
  return 5
}
export function groupBookmarks(cards: DeckCard[]): { label: string; cards: DeckCard[] }[] {
  const map = new Map<string, DeckCard[]>()
  for (const c of cards) {
    const k = groupLabel(c)
    map.set(k, [...(map.get(k) ?? []), c]) // 各グループの中は、ブックマークした順（新しい順）のまま
  }
  return [...map.entries()].map(([label, list]) => ({ label, cards: list })).sort((a, b) => groupRank(a.label) - groupRank(b.label) || a.label.localeCompare(b.label, 'ja'))
}

// ブックマークしたカードの一覧（カードの種類ごと。種類の中は、新しくブックマークした順）
export function BookmarkList({ ids, note, renderTile, maxHeight }: { ids: number[]; note: string; renderTile: (card: DeckCard) => ReactNode; maxHeight: number }) {
  const [cards, setCards] = useState<DeckCard[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const key = ids.join(',')

  useEffect(() => {
    if (ids.length === 0) {
      setCards([])
      return
    }
    let cancelled = false
    setLoading(true)
    fetchCardsByIds(ids)
      .then((list) => {
        if (!cancelled) {
          setCards(list)
          setError('')
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError('読み込みエラー: ' + (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <div>
      {ids.length === 0 && <p className="text-xs text-[#9fc3ca]">ブックマークしたカードは、まだありません。「カードを探す」で出たカードの右下の、しおりのマークを押すと、ここに入ります。よくデッキに入れるカードを、入れておくと、すぐに追加できます</p>}
      {note && <p className="mb-2 text-xs text-[#ffd76a]">{note}</p>}
      {error && <p className="text-xs text-[#ff4d4d]">{error}</p>}
      {loading && cards.length === 0 && <p className="text-xs text-[#9fc3ca]">読み込み中...</p>}
      {cards.length > 0 && <p className="mb-2 text-xs text-[#9fc3ca]">{cards.length}枚（カードをクリックすると、デッキに1枚入ります）</p>}
      <div className="overflow-y-auto pr-1" style={{ maxHeight }}>
        {groupBookmarks(cards).map((g) => (
          <section key={g.label} className="mb-3" aria-label={g.label}>
            <h5 className="hud-font mb-1.5 flex items-center gap-2 border-b border-[#143844] pb-0.5 text-xs font-bold text-[#d7eef2]">
              {g.label}
              <span className="hud-mono text-[10px] font-normal text-[#9fc3ca]">{g.cards.length}枚</span>
            </h5>
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))' }}>
              {g.cards.map((c) => renderTile(c))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}