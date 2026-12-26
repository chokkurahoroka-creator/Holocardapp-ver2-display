import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useSets } from '../hooks/useSets'
import { usePackSets } from '../hooks/usePackSets'
import { groupInfoBySetCode, comparePackMeta, type PackGroupInfo, type PackOrder } from '../utils/packGroups'
import { useAllCards } from '../hooks/useAllCards'
import { searchCards, warmSearchIndex } from '../hooks/useCardSearch'
import { useAliasVersion } from '../lib/cardAliases'
import { useInfiniteCount } from '../hooks/useInfiniteCount'
import { latestRegisteredCards, RECENT_CARD_LIMIT } from '../utils/recentCards'
import { sortCards, type SortKey, type SortDir } from '../utils/sortCards'
import { applyCardFilters, hasActiveFilters, EMPTY_FILTERS, type CardFilters } from '../utils/cardFilters'
import { CardGrid } from '../components/CardGrid'
import { CardFilterPanel, ActiveFilterChips } from '../components/CardFilterPanel'
import { CardModal } from '../components/CardModal'
import { SiteNav } from '../components/SiteNav'
import { useIsMobile } from '../hooks/useGridLayout'
import { CardSizeControl, CARD_SIZE_DEFAULT } from '../components/CardSizeControl'
import { ControlsBar, ControlGroup } from '../components/ControlsBar'
import { SearchBox } from '../components/SearchBox'
import { FilterButton } from '../components/FilterButton'
import { downloadCardsAsZip } from '../lib/download'
import { logDownloadEvents } from '../lib/logEvent'
import type { Card } from '../types/card'

// 一括ダウンロードで、一度に取得する枚数が多いときの確認の目安
const BULK_CONFIRM_COUNT = 200
// 一覧に、一度に表示する枚数。残りは、下へスクロールすると、この枚数ずつ増えていく
const PAGE_SIZE = 100
// 変わらない関数（毎回作り直すと、すでに出ているカードの描き直しが、無駄に起きるため）
const NOT_FAV = () => false
const NOOP = () => {}
const CARD_SIZE_STORAGE_KEY = 'horoka-display:cardSize'

// パックセットごと（パックセットに入っていないパックは、そのパックごと）に区切ってまとめる。
// カードの並び順は維持し、区切りの順番は、パックの並び順（種類順／発売日順）にする
function groupCardsByPackGroup(
  cards: Card[],
  info: Map<string, PackGroupInfo>,
  order: PackOrder
): { key: string; name: string; cards: Card[] }[] {
  const byKey = new Map<string, { key: string; name: string; cards: Card[]; minCode: string; releaseDate: string | null; packType: string | null }>()
  cards.forEach((c) => {
    const g = info.get(c.set_code) ?? { key: c.set_code, name: c.set_code, releaseDate: null, packType: null }
    const existing = byKey.get(g.key)
    if (existing) {
      existing.cards.push(c)
      if (c.set_code.localeCompare(existing.minCode, undefined, { numeric: true }) < 0) existing.minCode = c.set_code
    } else {
      byKey.set(g.key, { key: g.key, name: g.name, cards: [c], minCode: c.set_code, releaseDate: g.releaseDate, packType: g.packType })
    }
  })
  const cmp = comparePackMeta(order)
  return Array.from(byKey.values())
    .sort((a, b) => cmp({ releaseDate: a.releaseDate, packType: a.packType, code: a.minCode }, { releaseDate: b.releaseDate, packType: b.packType, code: b.minCode }))
    .map(({ key, name, cards: groupCards }) => ({ key, name, cards: groupCards }))
}

export function SearchPage() {
  const { sets } = useSets()
  const { cards, loading } = useAllCards()

  // 全カード検索は「新カード一覧」の公開/非公開設定とは関係なく、登録済みの全弾を対象にする
  const { packSets } = usePackSets()
  const packGroupInfo = groupInfoBySetCode(sets, packSets)

  // 検索語の入力中の文字（打つだけでは、一覧は変わらない。「検索」ボタンかEnterで、反映する）
  const [queryDraft, setQueryDraft] = useState('')
  // 実際に、一覧に反映している条件。null＝まだ、検索も、絞り込みも、していない（このときは、カードを1枚も表示しない）
  const [applied, setApplied] = useState<{ query: string; filters: CardFilters } | null>(null)
  const filters = applied?.filters ?? EMPTY_FILTERS
  const [sortKey, setSortKey] = useState<SortKey>('overall')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  // フィルター画面で、選んでいる途中の条件（「◯件を表示」を押すまで、一覧には反映しない）
  const [filterDraft, setFilterDraft] = useState<CardFilters>(EMPTY_FILTERS)
  const [filterPanelOpen, setFilterPanelOpen] = useState(false)
  // 操作パネル（キーワード検索・フィルター）の開閉。キーワード検索がこのページの主役なので、初回は開いておく。
  // 並び替え・昇降順は、パネルを閉じていても使えるよう開閉タブの横に常時表示する
  // パックの並び順（種類順／発売日順）。端末ごとに覚えておく
  const [packOrder, setPackOrder] = useState<PackOrder>(() => (localStorage.getItem(PACK_ORDER_STORAGE_KEY) === 'release' ? 'release' : 'type'))
  useEffect(() => {
    localStorage.setItem(PACK_ORDER_STORAGE_KEY, packOrder)
  }, [packOrder])
  const [navIndex, setNavIndex] = useState(-1)
  const isMobile = useIsMobile()

  // 検索したあとに、ナビの「全カード検索」を押し直したときは、最初の表示（追加した順の最新100枚）に戻す
  const location = useLocation()
  useEffect(() => {
    setApplied(null)
    setQueryDraft('')
    setFilterDraft(EMPTY_FILTERS)
    setFilterPanelOpen(false)
    setNavIndex(-1)
  }, [location.key])

  // パックごとの区切りをなくして、検索結果全体をひとつのリストとして並び替えて表示するモード（端末ごとに覚える）
  const [mergePacks, setMergePacks] = useState(() => localStorage.getItem(MERGE_PACKS_STORAGE_KEY) === '1')
  useEffect(() => {
    localStorage.setItem(MERGE_PACKS_STORAGE_KEY, mergePacks ? '1' : '0')
  }, [mergePacks])

  // カード表示サイズ（右下の+/🔄/-ボタンで変更）。新カード一覧と設定を共有する
  const [cardScale, setCardScale] = useState(() => {
    const saved = localStorage.getItem(CARD_SIZE_STORAGE_KEY)
    return saved ? Number(saved) : CARD_SIZE_DEFAULT
  })
  useEffect(() => {
    localStorage.setItem(CARD_SIZE_STORAGE_KEY, String(cardScale))
  }, [cardScale])

  // ----- 検索・絞り込みの実行 -----
  // 「検索」ボタン／Enter：入力した検索語と、いまのフィルター条件で、一覧を作る
  const handleSearch = () => setApplied({ query: queryDraft.trim(), filters })
  // フィルター画面の「◯件を表示」：選んだ条件と、入力した検索語で、一覧を作る
  const handleApplyFilters = () => {
    setApplied({ query: queryDraft.trim(), filters: filterDraft })
    setFilterPanelOpen(false)
  }
  // 選択中のチップを外したときは、すぐに反映する
  const handleChipChange = (f: CardFilters) => {
    setApplied((prev) => ({ query: prev?.query ?? '', filters: f }))
    setFilterDraft(f)
  }
  const openFilterPanel = () => {
    setFilterDraft(filters) // 反映していない変更は、捨てて、いまの条件から始める
    setFilterPanelOpen(true)
  }

  // 読み・ニックネーム（ひらがな・カタカナ・ローマ字）が読み込まれたら、検索し直す
  const aliasVer = useAliasVersion()
  // 検索用の文字列を、空き時間に、先に作っておく（最初の検索を、待たされないように）
  useEffect(() => {
    if (cards.length === 0) return
    return warmSearchIndex(cards)
  }, [cards, aliasVer])

  // 条件を反映したときだけ、絞り込み・検索・並び替え・パックごとのまとめを行う（入力中・フィルター選択中は、何もしない）
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sorted = useMemo(() => (applied ? sortCards(searchCards(applyCardFilters(cards, applied.filters), applied.query), sortKey, sortDir) : []), [cards, applied, sortKey, sortDir, aliasVer])
  const grouped = useMemo(() => groupCardsByPackGroup(sorted, packGroupInfo, packOrder), [sorted, packGroupInfo, packOrder])
  // まだ検索も絞り込みもしていないとき（このページを開いた直後）は、追加（登録）した新しい順に、最新100枚を表示する
  const latestCards = useMemo(() => latestRegisteredCards(cards, RECENT_CARD_LIMIT), [cards])
  // 今、一覧に出ているカード（初期表示は最新100枚。検索・絞り込みをしたら、その結果）
  const listCards = applied ? sorted : latestCards
  // 詳細モーダルの前へ/次へで辿る順序。一覧に表示されている並び（弾ごとのまとまり・並べ替え後の順）そのままにする（まだ表示していない分も含む）
  const navCards = useMemo(() => (!applied ? latestCards : mergePacks ? sorted : grouped.flatMap((g) => g.cards)), [applied, latestCards, mergePacks, sorted, grouped])

  // フィルター画面の、「◯件を表示」に出す件数（選んでいる途中の条件で、数える。選ぶ操作を、重くしないよう、少し遅らせて数える）
  const deferredDraft = useDeferredValue(filterDraft)
  const draftCount = useMemo(() => (filterPanelOpen ? searchCards(applyCardFilters(cards, deferredDraft), queryDraft.trim()).length : 0), [filterPanelOpen, cards, deferredDraft, queryDraft])

  // 一度に表示するのは、100枚。下へスクロールすると、続きが増える。条件・並び順を変えたときは、最初の100枚に戻る
  const { count: visibleCount, hasMore, sentinelRef, more } = useInfiniteCount(navCards.length, PAGE_SIZE, `${sortKey}|${sortDir}|${packOrder}|${mergePacks}|${applied ? JSON.stringify(applied) : ''}`)
  const shownCards = useMemo(() => (mergePacks ? sorted.slice(0, visibleCount) : []), [mergePacks, sorted, visibleCount])
  // パックごとの区切りで表示するとき：先頭から、表示する枚数までを、区切りごとに切り出す（見出しの枚数は、全部の枚数）
  const shownGroups = useMemo(() => {
    if (mergePacks) return []
    let remaining = visibleCount
    const out: { key: string; name: string; total: number; cards: Card[] }[] = []
    for (const g of grouped) {
      if (remaining <= 0) break
      const part = g.cards.length <= remaining ? g.cards : g.cards.slice(0, remaining)
      out.push({ key: g.key, name: g.name, total: g.cards.length, cards: part })
      remaining -= part.length
    }
    return out
  }, [mergePacks, grouped, visibleCount])

  const handleCardClick = useCallback(
    (card: Card) => {
      const idx = navCards.findIndex((c) => c.id === card.id)
      setNavIndex(idx)
    },
    [navCards]
  )
  const handleClose = () => setNavIndex(-1)
  const handlePrev = () => setNavIndex((i) => (i - 1 + navCards.length) % navCards.length)
  const handleNext = () => setNavIndex((i) => (i + 1) % navCards.length)
  const currentCard = navIndex !== -1 ? navCards[navIndex] ?? null : null

  // ----- 一括選択ダウンロード（新カード一覧と同じ） -----
  // 検索語を変えても、選んだカードは、そのまま残る（見えていないカードも、ダウンロードに含む）
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [zipStatus, setZipStatus] = useState('')
  const [downloading, setDownloading] = useState(false)

  const handleToggleSelect = useCallback((card: Card) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(card.id)) next.delete(card.id)
      else next.add(card.id)
      return next
    })
  }, [])
  const handleExitSelectionMode = () => {
    setSelectionMode(false)
    setSelectedIds(new Set())
    setZipStatus('')
  }
  // 今、一覧に出ているカードを、すべて選ぶ（検索結果をまとめて、ダウンロードするときに使う）
  const handleSelectShown = () => setSelectedIds((prev) => new Set([...prev, ...listCards.map((c) => c.id)]))
  const handleBulkDownload = async () => {
    const selectedCards = cards.filter((c) => selectedIds.has(c.id))
    if (!selectedCards.length || downloading) return
    if (selectedCards.length > BULK_CONFIRM_COUNT && !window.confirm(`${selectedCards.length}枚の画像を、まとめて取得します。時間がかかり、端末への負荷も大きくなります。続けますか？`)) return
    setDownloading(true)
    try {
      await downloadCardsAsZip(selectedCards, (done, total) => {
        setZipStatus(`画像を取得中... (${done}/${total})`)
      })
      logDownloadEvents(selectedCards)
      setZipStatus(`${selectedCards.length}枚をダウンロードしました`)
    } catch (err) {
      setZipStatus('ダウンロードに失敗しました: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setDownloading(false)
    }
  }

  return (
    // カードの表示範囲は、画面の幅に対してPCは80%・スマホは90%にして、中央に寄せる
    <div style={{ width: isMobile ? '90%' : '80%', margin: '0 auto', padding: 'clamp(10px, 4vw, 20px)', paddingBottom: selectionMode ? 90 : 'clamp(10px, 4vw, 20px)' }}>
      <SiteNav />

      {/* 1行目: 検索バー（このページには開閉するパネルが無いため、メニューのタブは出さない）。2行目: カード（並び替え・昇降順・フィルター）とパック（並び順・区切り）のまとまり */}
      <ControlsBar
        search={
          <>
            <SearchBox value={queryDraft} onChange={setQueryDraft} onSubmit={handleSearch} placeholder="カード名・タグ・キーワード（全弾対象・スペースで複数）" />
            {/* 「検索」を押すまで（Enterでも可）、一覧は作らない。入力中は軽く動く */}
            <button type="button" className="btn-primary" onClick={handleSearch} disabled={loading} title="入力した言葉と、いまのフィルター条件で検索します（何も入力せず押すと、すべてのカードを表示します）" style={{ minHeight: 40, flexShrink: 0, whiteSpace: 'nowrap', fontWeight: 700 }}>
              検索
            </button>
            {/* 一括ダウンロード：押すと、選択モードになり、カードを選んで、ZIPでまとめてダウンロードできる */}
            <button
              type="button"
              className={selectionMode ? 'btn-primary' : 'btn-secondary'}
              onClick={() => (selectionMode ? handleExitSelectionMode() : setSelectionMode(true))}
              aria-pressed={selectionMode}
              aria-label={selectionMode ? '選択モードを終了' : '選択してダウンロード'}
              title={selectionMode ? '選択モードを終了' : 'カードを選んで、画像をまとめてダウンロード（ZIP）'}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, flexShrink: 0, whiteSpace: 'nowrap', ...(isMobile ? { padding: '0 10px' } : null) }}
            >
              <DownloadIcon />
              {!isMobile && (selectionMode ? '選択モードを終了' : '選択してダウンロード')}
            </button>
          </>
        }
      >
        <ControlGroup kind="card">
          <select className="field" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
            <option value="overall">カード番号順</option>
            <option value="name">カード名順</option>
            <option value="rarity">レアリティ順</option>
            <option value="hp">HP順</option>
          </select>
          <button className="btn-secondary" onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}>
            {sortDir === 'asc' ? '昇順 ▲' : '降順 ▼'}
          </button>
          <FilterButton filters={filters} open={filterPanelOpen} onToggle={() => (filterPanelOpen ? setFilterPanelOpen(false) : openFilterPanel())} />
        </ControlGroup>

        <ControlGroup kind="pack">
          {/* パックの並び順：種類順（パックの種類 → 弾コード）／発売日順（新しい順） */}
          <select className="field" value={packOrder} onChange={(e) => setPackOrder(e.target.value as PackOrder)} aria-label="パックの並び順">
            <option value="type">種類順</option>
            <option value="release">発売日順（新しい順）</option>
          </select>
          <button
            className={mergePacks ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setMergePacks((v) => !v)}
            aria-pressed={mergePacks}
            title={mergePacks ? 'パックごとの区切りをなくして表示中（押すと元に戻す）' : 'パックごとの区切りをなくして、全体をまとめて並び替える'}
            aria-label="パックごとの区切りをなくす"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <PackMergeIcon />
            {!isMobile && 'パック区切りなし'}
          </button>
        </ControlGroup>
      </ControlsBar>

      {/* 選択中のフィルター条件。フィルターを開かなくても、ここから外せる */}
      {hasActiveFilters(filters) && (
        <div style={{ marginBottom: 12 }}>
          <ActiveFilterChips filters={filters} onChange={handleChipChange} />
        </div>
      )}

      {/* 絞り込みフィルター：スマホは画面下のシート、PCは画面中央のモーダル */}
        {filterPanelOpen && <CardFilterPanel asSheet={isMobile} cards={cards} filters={filterDraft} onChange={setFilterDraft} sets={sets} resultCount={draftCount} onApply={handleApplyFilters} onClose={() => setFilterPanelOpen(false)} />}

      <div className="hud-mono" style={{ fontSize: 12, color: 'var(--hud-ink-dim)', marginBottom: 12 }}>
        {loading && cards.length === 0 ? 'LOADING...' : !applied ? `${latestCards.length} ITEMS` : `${visibleCount} / ${sorted.length} ITEMS / ${grouped.length} SETS`}
        {!applied && !loading && <span style={{ marginLeft: 10 }}>追加した順に、最新{RECENT_CARD_LIMIT}枚（キーワードを入力して「検索」を押すか、「フィルター」で絞り込むと、全カードから探せます）</span>}
      </div>

      {applied && sorted.length === 0 && <div style={{ padding: '36px 12px', textAlign: 'center', color: 'var(--hud-ink-dim)', fontSize: 14 }}>該当するカードがありません</div>}

      {!applied ? (
        // 初期表示：追加した順の最新100枚を、パックの区切りなしで、そのままの順に並べる
        <CardGrid
          cards={latestCards}
          onCardClick={handleCardClick}
          isFav={NOT_FAV}
          onToggleFav={NOOP}
          selectionMode={selectionMode}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
          tileScale={cardScale}
        />
      ) : mergePacks ? (
        <CardGrid
          cards={shownCards}
          onCardClick={handleCardClick}
          isFav={NOT_FAV}
          onToggleFav={NOOP}
          selectionMode={selectionMode}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
          tileScale={cardScale}
          sortKey={sortKey}
          groupWithSet
        />
      ) : (
        <>
          {shownGroups.map((g) => (
            <div key={g.key} style={{ marginBottom: 28 }}>
              <h3
                className="hud-font"
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: 'var(--hud-cyan)',
                  borderLeft: '2px solid var(--hud-cyan)',
                  paddingLeft: 8,
                  marginBottom: 10,
                  letterSpacing: '0.03em',
                }}
              >
                {g.name}
                <span className="hud-mono" style={{ marginLeft: 8, fontSize: 11, color: 'var(--hud-ink-dim)', fontWeight: 400 }}>
                  {g.total} ITEMS
                </span>
              </h3>
              <CardGrid
                cards={g.cards}
                onCardClick={handleCardClick}
                isFav={NOT_FAV}
                onToggleFav={NOOP}
                selectionMode={selectionMode}
                selectedIds={selectedIds}
                onToggleSelect={handleToggleSelect}
                tileScale={cardScale}
                sortKey={sortKey}
              />
            </div>
          ))}
        </>
      )}

      {/* 続きがあるとき：この目印が、画面に近づくと、次の100枚を表示する。うまく動かない環境のために、ボタンも置く */}
      {applied && hasMore && (
        <div ref={sentinelRef} style={{ display: 'flex', justifyContent: 'center', padding: '16px 0 28px' }}>
          <button type="button" className="btn-secondary" onClick={more}>
            さらに{Math.min(PAGE_SIZE, sorted.length - visibleCount)}枚を表示（残り{sorted.length - visibleCount}枚）
          </button>
        </div>
      )}
      {applied && !hasMore && sorted.length > PAGE_SIZE && (
        <div className="hud-mono" style={{ textAlign: 'center', fontSize: 12, color: 'var(--hud-ink-dim)', padding: '8px 0 20px' }}>
          すべて表示しました（{sorted.length}枚）
        </div>
      )}

      {selectionMode && (
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            background: 'var(--hud-panel)',
            borderTop: '1px solid var(--hud-cyan)',
            padding: '10px clamp(10px, 4vw, 20px)',
            paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))', // iPhoneのホームバーに重ならないように
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            zIndex: 900,
            color: 'var(--hud-ink)',
          }}
        >
          <span className="hud-mono" style={{ fontSize: 13, color: 'var(--hud-cyan)' }}>
            {selectedIds.size} SELECTED
          </span>
          <button className="btn-primary" onClick={handleBulkDownload} disabled={!selectedIds.size || downloading}>
            {downloading ? '取得中…' : '選択した画像をダウンロード（ZIP）'}
          </button>
          <button className="btn-secondary" onClick={handleSelectShown} disabled={downloading || !listCards.length}>
            {applied ? '検索結果' : '表示中'}の{listCards.length}枚を選択
          </button>
          <button className="btn-secondary" onClick={() => setSelectedIds(new Set())} disabled={downloading || !selectedIds.size}>
            選択を解除
          </button>
          {zipStatus && <span style={{ fontSize: 12, color: 'var(--hud-ink-dim)' }}>{zipStatus}</span>}
        </div>
      )}

      <CardModal card={currentCard} onClose={handleClose} onPrev={handlePrev} onNext={handleNext} hasNav={navCards.length > 1} onSelectCard={() => {}} />
      <CardSizeControl scale={cardScale} onChange={setCardScale} />
    </div>
  )
}

const MERGE_PACKS_STORAGE_KEY = 'horoka-display:search:mergePacks'
const PACK_ORDER_STORAGE_KEY = 'horoka-display:search:packOrder'

// 「パックごとの区切りをなくす」ボタンのアイコン（ひとつにまとまった4枚のカード）
function PackMergeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
      <rect x="1.75" y="1.75" width="5" height="5" rx="1" />
      <rect x="9.25" y="1.75" width="5" height="5" rx="1" />
      <rect x="1.75" y="9.25" width="5" height="5" rx="1" />
      <rect x="9.25" y="9.25" width="5" height="5" rx="1" />
    </svg>
  )
}

// 一括ダウンロードボタンのアイコン（下向きの矢印と、受け皿）
function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2v8M4.75 7.25 8 10.5l3.25-3.25" />
      <path d="M2.5 12.5v1h11v-1" />
    </svg>
  )
}