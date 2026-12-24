// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

// 盤面のホロメンの固有スキル（ブルームエフェクト・コラボエフェクト・ギフト）を、cards テーブルから取得して覚えておく（カードID → スキルの一覧）。
// 推し系のスキル（推しスキル・SP推しスキル・推しステージスキル）は、推しのカードの下に、別に出すので、ここには入れない。
// 取得できなかったとき（権限がない・通信エラー）は、そのカードには、スキルのチップを出さない（盤面は、そのまま使える）

export type CardSkill = { skillType: string; title: string }

function parseSkills(raw: unknown): CardSkill[] {
  let list: unknown = raw
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  const out: CardSkill[] = []
  for (const s of list as { skillType?: unknown; title?: unknown; text?: unknown }[]) {
    const type = typeof s?.skillType === 'string' ? s.skillType : ''
    const title = typeof s?.title === 'string' ? s.title.trim() : ''
    if (!type || type === 'ー' || type.includes('推し') || type.includes('エクストラ')) continue // 推し系とエクストラは、チップに出さない
    if (!title && !(typeof s?.text === 'string' && s.text.trim())) continue // 名前も効果もない行は、出さない
    out.push({ skillType: type, title })
  }
  return out.slice(0, 4)
}

export function useCardSkills(ids: number[]): Record<number, CardSkill[]> {
  const [skills, setSkills] = useState<Record<number, CardSkill[]>>({})
  const requested = useRef<Set<number>>(new Set())
  const key = ids.join(',')

  useEffect(() => {
    const list = key ? key.split(',').map(Number) : []
    const missing = list.filter((id) => !requested.current.has(id))
    if (missing.length === 0) return
    missing.forEach((id) => requested.current.add(id))
    void (async () => {
      const { data, error } = await supabase.from('cards').select('id, skills_json').in('id', missing)
      if (error) {
        missing.forEach((id) => requested.current.delete(id)) // 次に盤面が変わったとき、もう一度取得する
        return
      }
      setSkills((prev) => {
        const next = { ...prev }
        missing.forEach((id) => {
          next[id] = []
        })
        ;(data ?? []).forEach((row: { id: number; skills_json: unknown }) => {
          next[row.id] = parseSkills(row.skills_json)
        })
        return next
      })
    })()
  }, [key])

  return skills
}