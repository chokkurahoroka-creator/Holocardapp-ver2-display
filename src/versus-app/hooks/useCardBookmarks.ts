// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

// デッキ作成の「ブックマーク」：よくデッキに入れるカードを、すぐ入れられるように、覚えておく。
// 保存するのは、カードのIDだけ。この端末に、すぐ保存して、ログインしているときは、アカウントにも保存する（別の端末でも、同じカードが出る）。
// 新しくブックマークしたカードが、先頭に並ぶ

const META_KEY = 'deck_bookmarks' // アカウント（user_metadata）の保存先
const LOCAL_KEY = 'horoka-deck:bookmarks' // この端末の保存先
const MAX = 200

function readLocal(): number[] {
  try {
    return clean(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]'))
  } catch {
    return []
  }
}

function clean(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<number>()
  const out: number[] = []
  for (const n of raw) {
    if (typeof n === 'number' && Number.isFinite(n) && !seen.has(n)) {
      seen.add(n)
      out.push(n)
    }
  }
  return out.slice(0, MAX)
}

export function useCardBookmarks() {
  const [ids, setIds] = useState<number[]>(readLocal)
  const [limitNote, setLimitNote] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef<number[] | null>(null)

  // ログインしているときは、アカウントに保存してある分を、読み込む（なければ、この端末の分のまま）
  useEffect(() => {
    let cancelled = false
    void supabase.auth.getSession().then(({ data }) => {
      const saved: unknown = data.session?.user.user_metadata?.[META_KEY]
      if (cancelled || !Array.isArray(saved)) return
      const next = clean(saved)
      setIds(next)
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
      } catch {
        /* 保存できなくても、そのまま */
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    const next = pending.current
    if (!next) return
    pending.current = null
    try {
      const { data } = await supabase.auth.getSession()
      if (data.session && !data.session.user.is_anonymous) await supabase.auth.updateUser({ data: { [META_KEY]: next } })
    } catch {
      /* アカウントに保存できなくても、この端末には、残っている */
    }
  }, [])

  // 画面を離れるときに、保存し忘れた分を、送る
  useEffect(() => () => void flush(), [flush])

  const save = (next: number[]) => {
    setIds(next)
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
    } catch {
      /* 保存できなくても、そのまま */
    }
    pending.current = next
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 800)
  }

  const has = (id: number) => ids.includes(id)

  const toggle = (id: number) => {
    if (ids.includes(id)) {
      setLimitNote('')
      save(ids.filter((x) => x !== id))
      return
    }
    if (ids.length >= MAX) {
      setLimitNote(`ブックマークは、${MAX}枚までです。先に、使わないカードを外してください`)
      return
    }
    setLimitNote('')
    save([id, ...ids])
  }

  return { ids, has, toggle, limitNote }
}