import { useCallback, useEffect, useRef, useState } from 'react'

// 一覧を、少しずつ表示するための枚数の管理（無限スクロール）。
// 最初は pageSize 枚だけ表示し、一覧の末尾の目印（sentinelRef）が、画面に近づいたら、さらに pageSize 枚ずつ増やす。
// resetKey が変わったとき（検索し直した・並び順を変えた、など）は、最初の枚数に戻す
export function useInfiniteCount(total: number, pageSize: number, resetKey: unknown) {
  const [count, setCount] = useState(pageSize)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  // 条件が変わったら、最初の枚数に戻す（描画の途中で、前の枚数のまま、一瞬、全部描かないように、変わった回で、すぐに戻す）
  const lastKey = useRef(resetKey)
  if (lastKey.current !== resetKey) {
    lastKey.current = resetKey
    if (count !== pageSize) setCount(pageSize)
  }

  const more = useCallback(() => setCount((c) => Math.min(total, c + pageSize)), [total, pageSize])

  // 末尾の目印が、画面の下端の手前（600px）に入ったら、続きを出す。枚数が増えるたびに、見張り直す
  // （増やしても、まだ目印が画面の近くにあるときも、続けて増やせるように）
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || count >= total) return
    if (typeof IntersectionObserver === 'undefined') {
      more()
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) more()
      },
      { rootMargin: '0px 0px 600px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [count, total, more])

  return { count: Math.min(count, total), hasMore: count < total, sentinelRef, more }
}