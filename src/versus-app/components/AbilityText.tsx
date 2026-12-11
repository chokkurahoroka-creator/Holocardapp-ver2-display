// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { Fragment } from 'react'

// カードの能力テキスト（固有スキル・アーツの効果）を、読みやすく出す。
//   ・大きさ・太さ・行間・色は、index.css の .ability-text で決める（スマホは大きめ）
//   ・改行ごとに、段落に分ける
//   ・【ブルームエフェクト】のような見出し語は、金色の太字（途中で改行しない）、『カード名』は、水色で、目立たせる
//   variant：normal＝詳細表示／compact＝操作バーなどの狭い場所／menu＝アーツ選択メニュー
const TOKEN = /(【[^】]*】|『[^』]*』)/

function Line({ line }: { line: string }) {
  return (
    <>
      {line.split(TOKEN).map((part, i) => {
        if (part.startsWith('【')) {
          return (
            <span key={i} style={{ color: '#ffd76a', fontWeight: 800, WebkitTextStroke: '0.3px currentColor', whiteSpace: 'nowrap' }}>
              {part}
            </span>
          )
        }
        if (part.startsWith('『')) {
          return (
            <span key={i} style={{ color: '#7be8ee', fontWeight: 700 }}>
              {part}
            </span>
          )
        }
        return <Fragment key={i}>{part}</Fragment>
      })}
    </>
  )
}

export function AbilityText({ text, variant = 'normal', className = '' }: { text: string; variant?: 'normal' | 'compact' | 'menu'; className?: string }) {
  const lines = text.split(/\r?\n+/).filter((l) => l.trim() !== '')
  if (lines.length === 0) return null
  const variantClass = variant === 'compact' ? 'ability-text-compact' : variant === 'menu' ? 'ability-text-menu' : ''
  return (
    <div className={`ability-text ${variantClass} ${className}`.trim()}>
      {lines.map((line, i) => (
        <p key={i}>
          <Line line={line} />
        </p>
      ))}
    </div>
  )
}