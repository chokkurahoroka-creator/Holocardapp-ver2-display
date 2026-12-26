import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import { cacheGet, cacheSet } from './cardCache'

// カード名の読み・ニックネーム（ひらがな・カタカナ・ローマ字でも検索できるようにする）。
// 管理画面の「カード名の読み」で登録された内容は、cards.name_search（検索用にまとめた文字列）に入っている。
// 全カードの取得（cards_list ビュー）には含まれないので、登録のあるカードの分だけを、別に、軽く取得して、端末に保存する。
//   ・初回：登録のあるカードを、すべて取得
//   ・次回以降：保存した「最新の更新日時」より新しい分だけを取得（変更がなければ、ほぼ転送なし）
// 取得できない環境（列が無い・通信エラー）では、何もしない（これまでどおり、カード名などで検索できる）

const KEY = 'card-aliases'
const SCHEMA = 1
const PAGE_SIZE = 1000

type Cached = { schema: number; latest: string; map: Record<string, string> }

let aliasMap = new Map<number, string>()
let version = 0
const listeners = new Set<() => void>()

// そのカードの、読み・ニックネームの検索用の文字列（なければ空）
export function aliasTextOf(id: number): string {
  return aliasMap.get(id) ?? ''
}

function bump() {
  version += 1
  listeners.forEach((l) => l())
}

export function subscribeAliases(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

// 読み・ニックネームが読み込まれる（更新される）たびに、変わる番号。検索の結果を、作り直すきっかけにする
export function useAliasVersion(): number {
  return useSyncExternalStore(subscribeAliases, () => version, () => 0)
}

let started = false

export async function loadCardAliases(): Promise<void> {
  if (started) return
  started = true
  let latest = ''
  const cached = await cacheGet<Cached>(KEY)
  if (cached && cached.schema === SCHEMA) {
    aliasMap = new Map(Object.entries(cached.map).map(([id, text]) => [Number(id), text]))
    latest = cached.latest
    if (aliasMap.size > 0) bump()
  }
  try {
    let changed = false
    let newest = latest
    for (let from = 0; ; from += PAGE_SIZE) {
      let q = supabase.from('cards').select('id, name_search, alias_updated_at').not('alias_updated_at', 'is', null)
      if (latest) q = q.gte('alias_updated_at', latest)
      const { data, error } = await q.order('alias_updated_at', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE_SIZE - 1)
      if (error) return // 列が無い環境・通信エラー：何もしない
      const rows = (data ?? []) as { id: number; name_search: string | null; alias_updated_at: string }[]
      for (const r of rows) {
        const text = (r.name_search ?? '').trim()
        if (text) {
          if (aliasMap.get(r.id) !== text) changed = true
          aliasMap.set(r.id, text)
        } else if (aliasMap.delete(r.id)) changed = true // 登録を消したカード
        if (r.alias_updated_at > newest) newest = r.alias_updated_at
      }
      if (rows.length < PAGE_SIZE) break
    }
    if (changed) bump()
    if (changed || newest !== latest) void cacheSet(KEY, { schema: SCHEMA, latest: newest, map: Object.fromEntries(aliasMap) } satisfies Cached)
  } catch {
    /* 読み・ニックネームなしで、動き続ける */
  }
}