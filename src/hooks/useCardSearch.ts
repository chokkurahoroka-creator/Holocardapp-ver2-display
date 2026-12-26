import { useMemo } from 'react'
import type { Card } from '../types/card'
import { aliasTextOf, subscribeAliases, useAliasVersion } from '../lib/cardAliases'

type SkillRow = { skillType?: string; title?: string; text?: string }
type ArtRow = { name?: string; effectText?: string }

function skillsText(card: Card): string[] {
  const skills = (card.skills_json ?? []) as SkillRow[]
  return skills.flatMap((s) => [s.title, s.text]).filter((v): v is string => !!v)
}

function artsText(card: Card): string[] {
  const arts = (card.arts_json ?? []) as ArtRow[]
  return arts.flatMap((a) => [a.name, a.effectText]).filter((v): v is string => !!v)
}

// 検索用に、全角・半角、大文字・小文字の違いをそろえる（全角スペースは、半角スペースになる）
const normalize = (v: string): string => v.normalize('NFKC').toLowerCase()

// 検索語を、スペース（半角・全角）で区切った単語に分ける。「ときのそら ギフト」→ 「ときのそら」「ギフト」
export function splitSearchWords(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean)
}

// カード1枚の検索対象（名前・種類・番号・弾・タグ・固有スキルとアーツの文章）を、1つの文字列にまとめる。
// 検索語を打つたびに作り直さないよう、カードごとに覚えておく。項目の境目には改行を入れて、項目をまたいだ偶然の一致を防ぐ
let haystackCache = new WeakMap<Card, string>()
// 読み・ニックネームが読み込まれた（更新された）ら、作ってあった検索用の文字列を、捨てて、作り直す
subscribeAliases(() => {
  haystackCache = new WeakMap()
})
function haystackOf(c: Card): string {
  const cached = haystackCache.get(c)
  if (cached !== undefined) return cached
  // 軽量データ（cards_listビュー）は、固有スキル・アーツの文章が search_text にまとまっている
  // 読み・ニックネーム（ひらがな・カタカナ・ローマ字）は、カード名のすぐ後ろに入れる
  const alias = aliasTextOf(c.id)
  const fields = c.lean
    ? [c.card_name, alias, c.card_type, c.card_number, c.set_code, c.tags, c.search_text]
    : [c.card_name, alias, c.card_type, c.card_number, c.set_code, c.tags, ...skillsText(c), ...artsText(c)]
  const text = normalize(fields.map((f) => (f ?? '').toString()).join('\n'))
  haystackCache.set(c, text)
  return text
}

// 複数の言葉は、すべてを含むカードだけ（AND）。それぞれの言葉は、どの項目に含まれていてもよい
function matchesWords(c: Card, words: string[]): boolean {
  const text = haystackOf(c)
  return words.every((w) => text.includes(w))
}

// キーワードで絞り込む（検索語が空なら、そのまま返す）。画面の外でも使えるように、フックとは別の関数にしてある
export function searchCards(cards: Card[], query: string): Card[] {
  const words = splitSearchWords(query)
  if (words.length === 0) return cards
  return cards.filter((c) => matchesWords(c, words))
}

export function useCardSearch(cards: Card[], query: string) {
  const aliasVer = useAliasVersion() // 読み・ニックネームが読み込まれたら、検索し直す
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => searchCards(cards, query), [cards, query, aliasVer])
}

// 検索用の文字列（上の haystackOf）を、あらかじめ、少しずつ作っておく。最初の検索のとき、全カード分を一度に作って、待たされることがないように、
// ブラウザが空いている間に、8ミリ秒ずつ、区切って進める。戻り値の関数を呼ぶと、中止する
export function warmSearchIndex(cards: Card[]): () => void {
  let i = 0
  let timer = 0
  const step = () => {
    const t0 = performance.now()
    while (i < cards.length && performance.now() - t0 < 8) haystackOf(cards[i++]!)
    if (i < cards.length) timer = window.setTimeout(step, 16)
  }
  timer = window.setTimeout(step, 200)
  return () => window.clearTimeout(timer)
}