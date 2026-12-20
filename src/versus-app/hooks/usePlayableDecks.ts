// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { DeckCard, DeckEntry, DeckRecipe } from '../utils/deckImage'
import { normalizeRecipe, type DeckLook, type DeckRecipeX } from './useDeckCases'

// プレイフィールド・対戦で「読み込めるデッキ」の一覧と、読み込み。管理画面と、公開サイト（display）の、両方で、同じコードが動く。
//   ・デッキレシピ（deck_recipes）… 管理画面の「デッキレシピ」で作ったデッキ。管理者・サブ管理者は、全員のぶん。メンバー・臨時は、自分のぶん（見える範囲は、データベースが決める）
//   ・マイデッキ（user_decks）… 公開サイトの「カードプール・デッキ」で作った、自分のデッキ。ログインしているときだけ
// IDは、「r:数字」（デッキレシピ）、「u:文字列」（マイデッキ）、「h:…」（対戦ルームで、ホストが見せてくれたデッキ）の形

export type PlayableDeck = {
  id: string
  name: string
  source: 'recipe' | 'user' | 'host'
  recipe: DeckRecipeX // ギャラリー（デッキケース）に出す、デッキの中身と見た目
  createdAt: string // 追加した日時（追加順の並べ替えに使う）
  updatedAt: string // 更新した日時（更新順の並べ替えに使う）
}

const COLUMNS = 'id, set_code, type, slot, card_name, card_type, attribute, stage, rarity, card_number, image_url'
const CHUNK = 80 // 一度に問い合わせる、カードの数

type UserDeckRow = { id: string; deck_name: string; cards: Record<string, number> | null; created_at?: string | null }
type RecipeRow = { id: number; name: string; created_at: string | null; updated_at: string | null; recipe: (Partial<DeckRecipe> & DeckLook) | null }

// カード情報の覚え（何度も、同じカードを問い合わせない）
const cardMemo = new Map<number, DeckCard>()

// カードIDから、カード情報を取る。table：ログイン中のデッキは cards、ホストのデッキ（匿名の友達も見られる）は cards_list
async function fetchCardsById(ids: number[], table: 'cards' | 'cards_list'): Promise<Map<number, DeckCard>> {
  const out = new Map<number, DeckCard>()
  const missing: number[] = []
  for (const id of ids) {
    const hit = cardMemo.get(id)
    if (hit) out.set(id, hit)
    else missing.push(id)
  }
  for (let i = 0; i < missing.length; i += CHUNK) {
    const { data, error } = await supabase.from(table).select(COLUMNS).in('id', missing.slice(i, i + CHUNK))
    if (error) throw new Error(error.message)
    for (const c of (data as unknown as DeckCard[]) ?? []) {
      cardMemo.set(c.id, c)
      out.set(c.id, c)
    }
  }
  return out
}

export function usePlayableDecks() {
  const [decks, setDecks] = useState<PlayableDeck[]>([])
  const [ready, setReady] = useState(false)
  const userDecks = useRef<Map<string, UserDeckRow>>(new Map())

  const refresh = useCallback(async () => {
    const { list, mine } = await fetchPlayableDeckList()
    userDecks.current = mine
    setDecks(list)
    setReady(true)
  }, [])

  useEffect(() => {
    void refresh()
    const { data: listener } = supabase.auth.onAuthStateChange(() => void refresh())
    return () => listener.subscription.unsubscribe()
  }, [refresh])

  // デッキを読み込んで、盤面に置ける形（DeckRecipe）にする
  const load = async (id: string): Promise<DeckRecipe> => {
    if (id.startsWith('r:')) {
      const { data, error } = await supabase.from('deck_recipes').select('recipe').eq('id', Number(id.slice(2))).single()
      if (error) throw new Error(error.message)
      return (data as { recipe: DeckRecipe }).recipe
    }
    if (id.startsWith('u:')) {
      const deck = userDecks.current.get(id.slice(2))
      if (!deck) throw new Error('デッキが見つかりません')
      return buildRecipeFromCounts(deck.deck_name, deck.cards ?? {})
    }
    throw new Error('デッキの指定が正しくありません')
  }

  return { decks, ready, refresh, load }
}

// 読み込めるデッキの一覧を取る。ログインしていない・匿名のときは、空
export async function fetchPlayableDeckList(): Promise<{ list: PlayableDeck[]; mine: Map<string, UserDeckRow> }> {
  const { data: s } = await supabase.auth.getSession()
  const user = s.session?.user
  const list: PlayableDeck[] = []
  const mine = new Map<string, UserDeckRow>()
  if (user && !user.is_anonymous) {
    const [recipes, own] = await Promise.all([
      supabase.from('deck_recipes').select('id, name, created_at, updated_at, recipe').order('created_at', { ascending: false }),
      supabase.from('user_decks').select('id, deck_name, cards, created_at').eq('user_id', user.id).order('created_at', { ascending: true }),
    ])
    // 読めなかったとき（権限がない・表がない）は、そのぶんを、空にする
    for (const r of (recipes.data as RecipeRow[] | null) ?? []) {
      const created = r.created_at ?? r.updated_at ?? ''
      list.push({ id: `r:${r.id}`, name: r.name, source: 'recipe', recipe: normalizeRecipe(r.recipe), createdAt: created, updatedAt: r.updated_at ?? created })
    }
    const ownRows = (own.data as UserDeckRow[] | null) ?? []
    // マイデッキは、カードIDと枚数だけなので、ギャラリーに出す中身（推し・エール・メイン）を、まとめて組み立てる
    let cards = new Map<number, DeckCard>()
    try {
      const ids = new Set<number>()
      for (const d of ownRows) for (const k of Object.keys(d.cards ?? {})) if (Number.isFinite(Number(k))) ids.add(Number(k))
      cards = await fetchCardsById([...ids], 'cards')
    } catch {
      /* 取れなかったときは、中身なしの見た目になる（読み込みは、そのときに、もう一度取る） */
    }
    for (const d of ownRows) {
      mine.set(d.id, d)
      const created = d.created_at ?? ''
      list.push({ id: `u:${d.id}`, name: d.deck_name, source: 'user', recipe: normalizeRecipe(recipeFromCounts(d.deck_name, d.cards ?? {}, cards)), createdAt: created, updatedAt: created })
    }
  }
  return { list, mine }
}

// 「カードID：枚数」のデッキ（マイデッキ）を、推し・エール・メインに振り分ける（カードの種類で見分ける）。カード情報は、渡されたものから引く
function recipeFromCounts(name: string, counts: Record<string, number>, cards: Map<number, DeckCard>): DeckRecipe {
  const ids = Object.keys(counts)
    .map(Number)
    .filter((n) => Number.isFinite(n) && (counts[String(n)] ?? 0) > 0)
  let oshi: DeckCard | null = null
  const yells: DeckEntry[] = []
  const main: DeckEntry[] = []
  for (const id of ids) {
    const card = cards.get(id)
    if (!card) continue // 削除されたカードは、飛ばす
    const count = counts[String(id)] ?? 0
    const type = card.card_type ?? ''
    if (type.includes('推し')) {
      oshi ??= card // 推しは、1枚だけ
    } else if (type.startsWith('エール')) {
      yells.push({ card, count })
    } else {
      main.push({ card, count })
    }
  }
  yells.sort((a, b) => a.card.card_name.localeCompare(b.card.card_name, 'ja'))
  return { name, oshi, yells, main, manual: false }
}

export async function buildRecipeFromCounts(name: string, counts: Record<string, number>): Promise<DeckRecipe> {
  const ids = Object.keys(counts)
    .map(Number)
    .filter((n) => Number.isFinite(n) && (counts[String(n)] ?? 0) > 0)
  if (ids.length === 0) throw new Error('このデッキには、カードが入っていません')
  return recipeFromCounts(name, counts, await fetchCardsById(ids, 'cards'))
}

// ===== 部屋のホストが、友達に見せるデッキ（対戦ルームの通信で、やり取りする） =====

// 通信を軽くするため、カードは、IDと枚数だけ（カードの情報は、受け取った側が、カード一覧から取る）。ケースの写真は、重いので、送らない
export type SharedDeck = {
  id: string // 'h:' + 元のデッキのID
  name: string
  c: string // 追加日時
  u: string // 更新日時
  o: number | null // 推しホロメンのカードID
  y: [number, number][] // エール（カードID, 枚数）
  m: [number, number][] // メイン（カードID, 枚数）
  k: { colors?: string[]; style?: 'gradient' | 'band'; show?: number[] } // ケースの見た目
}

const SHARE_MAX_CHARS = 120_000 // 1回の通信が重くなりすぎないように、送る量の上限（新しく更新したデッキから、入るだけ）

export function toSharedDecks(decks: PlayableDeck[]): SharedDeck[] {
  const sorted = [...decks].filter((d) => d.source !== 'host').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const out: SharedDeck[] = []
  let size = 0
  for (const d of sorted) {
    const r = d.recipe
    const item: SharedDeck = {
      id: `h:${d.id}`,
      name: d.name,
      c: d.createdAt,
      u: d.updatedAt,
      o: r.oshi?.id ?? null,
      y: r.yells.map((e) => [e.card.id, e.count]),
      m: r.main.map((e) => [e.card.id, e.count]),
      k: { ...(r.caseColors ? { colors: r.caseColors } : {}), ...(r.caseStyle ? { style: r.caseStyle } : {}), ...(r.showcase ? { show: r.showcase } : {}) },
    }
    size += JSON.stringify(item).length
    if (size > SHARE_MAX_CHARS) break
    out.push(item)
  }
  return out
}

// 受け取った内容を、安全な形に直す（変な値は、捨てる）
export function normalizeSharedDecks(raw: unknown): SharedDeck[] {
  if (!Array.isArray(raw)) return []
  const pairs = (v: unknown): [number, number][] =>
    Array.isArray(v) ? v.filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number' && p[1] > 0) : []
  const out: SharedDeck[] = []
  for (const d of raw as Partial<SharedDeck>[]) {
    if (!d || typeof d.id !== 'string' || !d.id.startsWith('h:') || typeof d.name !== 'string') continue
    const k = d.k ?? {}
    out.push({
      id: d.id,
      name: d.name,
      c: typeof d.c === 'string' ? d.c : '',
      u: typeof d.u === 'string' ? d.u : '',
      o: typeof d.o === 'number' ? d.o : null,
      y: pairs(d.y),
      m: pairs(d.m),
      k: {
        ...(Array.isArray(k.colors) ? { colors: k.colors.filter((c): c is string => typeof c === 'string') } : {}),
        ...(k.style === 'band' || k.style === 'gradient' ? { style: k.style } : {}),
        ...(Array.isArray(k.show) ? { show: k.show.filter((n): n is number => typeof n === 'number') } : {}),
      },
    })
  }
  return out
}

// ホストのデッキを、カード情報つきの形（PlayableDeck）にする（匿名の友達でも見られる、カード一覧から取る）
export async function resolveSharedDecks(list: SharedDeck[]): Promise<PlayableDeck[]> {
  const ids = new Set<number>()
  for (const d of list) {
    if (d.o !== null) ids.add(d.o)
    d.y.forEach(([id]) => ids.add(id))
    d.m.forEach(([id]) => ids.add(id))
  }
  const cards = await fetchCardsById([...ids], 'cards_list')
  const entries = (pairs: [number, number][]): DeckEntry[] => pairs.flatMap(([id, count]) => (cards.has(id) ? [{ card: cards.get(id)!, count }] : []))
  return list.map((d) => ({
    id: d.id,
    name: d.name,
    source: 'host' as const,
    createdAt: d.c,
    updatedAt: d.u,
    recipe: normalizeRecipe({
      name: d.name,
      oshi: d.o !== null ? (cards.get(d.o) ?? null) : null,
      yells: entries(d.y),
      main: entries(d.m),
      manual: false,
      ...(d.k.colors && d.k.colors.length > 0 ? { caseColors: d.k.colors } : {}),
      ...(d.k.style ? { caseStyle: d.k.style } : {}),
      ...(d.k.show ? { showcase: d.k.show } : {}),
    }),
  }))
}