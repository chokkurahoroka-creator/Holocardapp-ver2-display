// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { CaseArt } from './DeckCasePanel'
import { ATTRIBUTE_COLORS, parseAttribute } from '../utils/attribute'
import type { PlayableDeck } from '../hooks/usePlayableDecks'

// 対戦・プレイフィールドで、使うデッキを選ぶ画面。デッキ名だけのリストではなく、デッキケースのギャラリーで選ぶ。
// 自分のデッキと、部屋のホストが見せてくれているデッキ（友達の席のときだけ）を、分けて並べる。
// 並べ順：追加順（古い順）／更新順（新しい順）／推し色順（白・緑・赤・青・紫・黄の順。推しがないデッキは、最後）

export type DeckSort = 'added' | 'updated' | 'oshi'

const SORTS: { key: DeckSort; label: string }[] = [
  { key: 'added', label: '追加順' },
  { key: 'updated', label: '更新順' },
  { key: 'oshi', label: '推し色順' },
]
const SORT_KEY = 'horoka-versus:deckSort'

// 推しホロメンの色（ATTRIBUTE_COLORS の並び順の、何番目か）。色が決まらない推しは、推しなしの手前
function oshiColorIndex(d: PlayableDeck): number {
  const oshi = d.recipe.oshi
  if (!oshi) return 99
  const first = parseAttribute(oshi.attribute).colors[0]
  const i = ATTRIBUTE_COLORS.findIndex((c) => c.name === first)
  return i >= 0 ? i : 90
}

function oshiColorHex(d: PlayableDeck): string | null {
  const first = parseAttribute(d.recipe.oshi?.attribute).colors[0]
  return ATTRIBUTE_COLORS.find((c) => c.name === first)?.hex ?? null
}

export function sortDecks(list: PlayableDeck[], sort: DeckSort): PlayableDeck[] {
  const byName = (a: PlayableDeck, b: PlayableDeck) => a.name.localeCompare(b.name, 'ja')
  const copy = [...list]
  if (sort === 'added') return copy.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || byName(a, b))
  if (sort === 'updated') return copy.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byName(a, b))
  return copy.sort((a, b) => oshiColorIndex(a) - oshiColorIndex(b) || a.createdAt.localeCompare(b.createdAt) || byName(a, b))
}

function readSort(): DeckSort {
  try {
    const v = localStorage.getItem(SORT_KEY)
    return v === 'updated' || v === 'oshi' || v === 'added' ? v : 'added'
  } catch {
    return 'added'
  }
}

function Gallery({ title, decks, sort, selectedId, onPick }: { title: string; decks: PlayableDeck[]; sort: DeckSort; selectedId: string; onPick: (id: string) => void }) {
  const sorted = useMemo(() => sortDecks(decks, sort), [decks, sort])
  if (sorted.length === 0) return null
  return (
    <section className="mb-4">
      <h4 className="hud-font mb-1 text-sm font-bold text-[#d7eef2]">
        {title}
        <span className="hud-mono ml-2 text-xs font-normal text-[#9fc3ca]">{sorted.length}個</span>
      </h4>
      {/* 上の余白は、代表カードが、ケースの上に出るためのもの */}
      <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-x-3 gap-y-14 pt-14 sm:grid-cols-4 sm:gap-x-4 sm:pt-20 lg:grid-cols-5">
        {sorted.map((d) => {
          const selected = d.id === selectedId
          const hex = sort === 'oshi' ? oshiColorHex(d) : null
          return (
            <CaseArt
              key={d.id}
              recipe={d.recipe}
              name={d.name}
              updatedAt={d.updatedAt || undefined}
              onOpen={() => onPick(d.id)}
              overlay={
                <>
                  {selected && <span aria-hidden className="pointer-events-none absolute inset-0 z-20 bg-[#4ce0e6]/20 ring-2 ring-inset ring-[#4ce0e6]" />}
                  {selected && <span className="absolute right-1 top-1 z-30 bg-[#4ce0e6] px-1 text-[9px] font-bold text-[#04232a]">選択中</span>}
                  {hex && <span aria-hidden title="推しの色" className="absolute left-3 top-0.5 z-30 h-2.5 w-2.5 rounded-full border border-black/60" style={{ background: hex }} />}
                </>
              }
            />
          )
        })}
      </div>
    </section>
  )
}

// 「デッキを選ぶ」ボタン。押すと、ギャラリーが開く。選んだデッキの名前が、ボタンに出る
export function DeckPicker({ decks, hostDecks, hostName, value, onChange }: { decks: PlayableDeck[]; hostDecks: PlayableDeck[]; hostName?: string; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [sort, setSort] = useState<DeckSort>(readSort)
  const selected = [...decks, ...hostDecks].find((d) => d.id === value) ?? null

  const changeSort = (s: DeckSort) => {
    setSort(s)
    try {
      localStorage.setItem(SORT_KEY, s)
    } catch {
      /* 保存できなくても、そのまま */
    }
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const pick = (id: string) => {
    onChange(id)
    setOpen(false)
  }

  return (
    <>
      <button type="button" className="field flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-sm" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="使うデッキを選ぶ">
        <span className={`min-w-0 truncate ${selected ? '' : 'text-[#9fc3ca]'}`}>
          {selected ? selected.name : 'デッキを選ぶ'}
          {selected?.source === 'host' && <span className="ml-1.5 rounded bg-[#ffd76a]/20 px-1 text-[10px] font-bold text-[#ffd76a]">ホスト</span>}
        </span>
        <span aria-hidden className="shrink-0 text-xs text-[#9fc3ca]">
          ▼
        </span>
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-2 sm:p-6" onClick={() => setOpen(false)}>
            <div role="dialog" aria-modal="true" aria-label="使うデッキを選ぶ" className="hud-panel flex max-h-[92dvh] w-full max-w-5xl flex-col p-3 sm:p-5" style={{ background: 'var(--hud-bg, #061217)' }} onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
                <h3 className="hud-font text-base font-bold text-white">使うデッキを選ぶ</h3>
                <div role="group" aria-label="並べ順" className="ml-auto flex overflow-hidden rounded-md border border-[#143844]">
                  {SORTS.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      aria-pressed={sort === s.key}
                      onClick={() => changeSort(s.key)}
                      className={`px-3 py-1 text-xs font-bold ${sort === s.key ? 'bg-[#4ce0e6] text-[#04232a]' : 'bg-[#0b1e26] text-[#9fc3ca] hover:text-white'}`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn-secondary !px-3 !py-1 text-xs" onClick={() => setOpen(false)}>
                  閉じる
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pb-4 pr-1">
                {decks.length === 0 && hostDecks.length === 0 && <p className="text-sm text-[#9fc3ca]">選べるデッキがありません</p>}
                <Gallery title="自分のデッキ" decks={decks} sort={sort} selectedId={value} onPick={pick} />
                <Gallery title={hostName ? `ホスト（${hostName}）のデッキ` : 'ホストのデッキ'} decks={hostDecks} sort={sort} selectedId={value} onPick={pick} />
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}