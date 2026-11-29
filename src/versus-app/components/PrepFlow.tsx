// このファイルは、管理画面（horoka-admin）から、同期したコピーです。直接は、直さないでください（node scripts/sync-versus.mjs で、上書きされます）。直すときは、管理画面側のファイルを直して、同期してください。
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { preparingSide, HAND_SIZE, type PlayCard, type PrepState, type Side } from '../utils/playfield'

// 対戦の準備（ターンが始まる前）の、画面。
//   1 デッキをセット → 2 じゃんけん → 3 勝った人が、先攻・後攻を決める → 4 先攻が準備（7枚引く・マリガン・ホロメンをセット）→ 準備完了
//   → 5 後攻が準備 → 準備完了 → 先攻のターンが始まる
// 準備をしていない側には、「先攻プレイヤー準備中」「後攻プレイヤー準備中」とだけ、画面いっぱいに出す（セットしたホロメンは、見せない）

const HANDS = [
  { hand: 0, emoji: '✊', name: 'グー' },
  { hand: 1, emoji: '✌️', name: 'チョキ' },
  { hand: 2, emoji: '✋', name: 'パー' },
]

export type PrepFlowProps = {
  prep: PrepState
  oppName: string
  // 1 デッキ
  deckSelect: ReactNode // デッキを選ぶ、セレクトボックス
  deckListReady: boolean
  canSetDeck: boolean // デッキが選ばれている
  deckPlaced: boolean // 自分の側に、推しとデッキが置かれている
  onSetDeck: () => void
  onDeckDone: () => void
  // 2 じゃんけん
  jankenMine: number | null
  jankenResult: { mine: number; theirs: number; outcome: 'win' | 'lose' | 'draw' } | null
  onJanken: (hand: number) => void
  // 3 先攻・後攻
  onChoose: (first: Side) => void
  // 4・5 準備
  handCount: number
  centerSet: boolean // センターに、ホロメンがいる
  onDraw: () => void
  onMulligan: () => void
  bottomNeed: number // 2回目以降のマリガンで、手札から、デッキのアンダーに置く枚数（0＝選ぶ必要なし）
  handCards: PlayCard[] // いまの手札
  onBottom: (uids: string[]) => void // 選んだカードを、デッキのアンダーに置く
  onReady: () => void
  // ルーム（相手を待っている間も、招待URLのコピーと、退出ができるように）
  roomCode: string
  shareUrl: string
  onLeave: () => void
}

// 画面いっぱいの準備の画面でも、ルームの「招待URLをコピー」と「退出」は、いつでも押せる
function RoomControls({ roomCode, shareUrl, onLeave }: { roomCode: string; shareUrl: string; onLeave: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    })
  }
  return (
    <div className="fixed left-2 z-[101] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#4ce0e6]/60 bg-[#061217]/95 px-2.5 py-1.5 text-[12px] text-[#d7eef2] shadow-lg" style={{ top: 'calc(8px + env(safe-area-inset-top, 0px))' }}>
      <span className="hud-mono font-bold tracking-widest text-[#4ce0e6]">{roomCode}</span>
      <button type="button" className="underline text-[#9fc3ca]" onClick={copy}>
        {copied ? 'コピーしました' : '招待URLをコピー'}
      </button>
      <button
        type="button"
        className="text-[#ff8a8a]"
        onClick={() => {
          if (window.confirm('ルームを退出しますか？（ホストが退出すると、ルームは閉じられます）')) onLeave()
        }}
      >
        退出
      </button>
    </div>
  )
}

const Backdrop = ({ children, label, room }: { children: ReactNode; label: string; room: { roomCode: string; shareUrl: string; onLeave: () => void } }) =>
  createPortal(
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[#020a0f]/90 p-4">
      <RoomControls {...room} />
      <div className="w-full pt-10">{children}</div>
    </div>,
    document.body
  )

const Card = ({ step, title, children }: { step: string; title: string; children: ReactNode }) => (
  <div className="hud-panel mx-auto w-full max-w-md p-5 text-center" style={{ background: 'var(--hud-bg, #061217)' }}>
    <p className="hud-mono text-[11px] font-bold tracking-[0.4em] text-[#4ce0e6]">{step}</p>
    <h2 className="hud-font mb-3 mt-1 text-xl font-extrabold text-white">{title}</h2>
    {children}
  </div>
)

const Waiting = ({ text, sub, badge, room }: { text: string; sub?: string; badge?: string; room: { roomCode: string; shareUrl: string; onLeave: () => void } }) => (
  <Backdrop label={text} room={room}>
    <div className="text-center">
      {badge && (
        <p key={badge} className="mb-3 inline-block rounded-full border-2 border-[#ffd76a] bg-[#ffd76a]/15 px-4 py-1 text-base font-extrabold text-[#ffd76a]" style={{ animation: 'prep-mull-pop 0.5s ease-out' }}>
          <style>{`@keyframes prep-mull-pop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.15);opacity:1}100%{transform:scale(1)}}@media (prefers-reduced-motion: reduce){p[style*="prep-mull-pop"]{animation:none!important}}`}</style>
          {badge}
        </p>
      )}
      <p className="text-3xl font-extrabold text-white sm:text-4xl" style={{ textShadow: '0 0 18px #4ce0e6' }}>
        {text}
      </p>
      {sub && <p className="mt-3 text-sm text-[#9fc3ca]">{sub}</p>}
    </div>
  </Backdrop>
)

export function PrepFlow(p: PrepFlowProps) {
  const { prep } = p
  const room = { roomCode: p.roomCode, shareUrl: p.shareUrl, onLeave: p.onLeave }
  const who = preparingSide(prep)
  const firstLabel = (s: Side) => (prep.first === s ? '先攻' : '後攻')

  // ---- 1 デッキ ----
  if (prep.step === 'deck') {
    if (prep.deck.me) return <Waiting room={room} text="デッキをセットしました" sub={`${p.oppName}を待っています…`} />
    return (
      <Backdrop label="デッキをセット" room={room}>
        <Card step="対戦の準備 1/4" title="デッキをセット">
          {!p.deckListReady ? <p className="text-sm text-[#9fc3ca]">デッキを読み込んでいます…</p> : <div className="mb-3 flex justify-center">{p.deckSelect}</div>}
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-secondary" disabled={!p.canSetDeck} onClick={p.onSetDeck} title="推し・エールデッキ・デッキを置いて（シャッフル済み）、ライフを置きます">
              デッキを配置
            </button>
            <button type="button" className="btn-primary" disabled={!p.deckPlaced} onClick={p.onDeckDone} title={p.deckPlaced ? '' : '先に、デッキを配置してください'}>
              準備OK
            </button>
          </div>
          <p className="mt-3 text-xs text-[#9fc3ca]">
            {p.oppName}：{prep.deck.opp ? 'セット済み' : '選択中'}
          </p>
        </Card>
      </Backdrop>
    )
  }

  // ---- 2 じゃんけん ----
  if (prep.step === 'janken') {
    return (
      <Backdrop label="じゃんけん" room={room}>
        <Card step="対戦の準備 2/4" title="じゃんけん">
          <div className="mb-3 flex justify-center gap-3">
            {HANDS.map((h) => (
              <button key={h.hand} type="button" onClick={() => p.onJanken(h.hand)} aria-label={h.name} aria-pressed={p.jankenMine === h.hand} className="grid place-items-center rounded-full" style={{ width: 84, height: 84, fontSize: 44, background: 'radial-gradient(circle at 35% 30%, #fff, #cbd5e1)', border: `4px solid ${p.jankenMine === h.hand ? '#4ce0e6' : 'rgba(255,255,255,0.9)'}`, boxShadow: p.jankenMine === h.hand ? '0 0 0 3px #4ce0e6' : '0 3px 8px rgba(0,0,0,0.6)' }}>
                {h.emoji}
              </button>
            ))}
          </div>
          {p.jankenResult && (
            <p className="mb-1 text-lg font-bold" style={{ color: p.jankenResult.outcome === 'win' ? '#4ade80' : p.jankenResult.outcome === 'lose' ? '#f87171' : '#ffd76a' }}>
              {HANDS[p.jankenResult.mine]?.emoji} vs {HANDS[p.jankenResult.theirs]?.emoji}　{p.jankenResult.outcome === 'win' ? 'あなたの勝ち！' : p.jankenResult.outcome === 'lose' ? `${p.oppName}の勝ち` : 'あいこ！もう一度'}
            </p>
          )}
          <p className="text-xs text-[#9fc3ca]" title="出したあとも、手は変えられます">
            {p.jankenMine !== null ? `${p.oppName}を待っています…` : '手を選んでください'}
          </p>
        </Card>
      </Backdrop>
    )
  }

  // ---- 3 先攻・後攻を決める ----
  if (prep.step === 'choose') {
    if (prep.jankenWinner !== 'me') return <Waiting room={room} text={`${p.oppName}が、先攻・後攻を選んでいます…`} />
    return (
      <Backdrop label="先攻・後攻を決める" room={room}>
        <Card step="対戦の準備 3/4" title="じゃんけんに勝ちました！">
          <div className="flex justify-center gap-3">
            <button type="button" className="btn-primary !px-6 !py-3 text-lg" onClick={() => p.onChoose('me')}>
              先攻
            </button>
            <button type="button" className="btn-secondary !px-6 !py-3 text-lg" onClick={() => p.onChoose('opp')}>
              後攻
            </button>
          </div>
        </Card>
      </Backdrop>
    )
  }

  // ---- 4・5 先攻・後攻の準備 ----
  if (who !== 'me') {
    // 相手が準備しているあいだ：相手の操作（手札を引く・マリガン）の様子を、手札の中身は伏せて、回数だけ見せる
    const oppTimes = prep.mulligan.opp
    const oppDrawn = prep.drawn.opp
    const sub = !oppDrawn ? '手札を引いています…' : oppTimes >= 2 ? `マリガン ${oppTimes}回目（手札を引き直して、${oppTimes - 1}枚を、デッキの下に置きます）` : oppTimes > 0 ? `マリガン ${oppTimes}回目（手札を引き直しました）` : '手札を確認しています…'
    return (
      <Waiting
        room={room}
        text={`${firstLabel(who ?? 'opp') === '先攻' ? '先攻' : '後攻'}プレイヤー準備中`}
        sub={sub}
        badge={oppTimes > 0 ? `マリガン ×${oppTimes}` : undefined}
      />
    )
  }

  const drawn = prep.drawn.me
  const times = prep.mulligan.me
  return (
    <div role="region" aria-label="準備" title="① 7枚が、自動で引かれます　② 必要ならマリガン（手札を全てデッキに戻して、シャッフルして、7枚引き直す。n回目のときは、そのあと、手札から(n−1)枚を、デッキの下に置く）　③ 手札からホロメンをステージにセット（センターは必ず。相手には見えません）　④ 準備完了" className="fixed left-2 right-2 z-[74] mx-auto flex max-w-2xl flex-col gap-1.5 rounded-lg border-2 border-[#4ce0e6] bg-[#061217]/95 px-3 py-2 text-xs text-[#d7eef2] shadow-lg" style={{ top: 'calc(62px + env(safe-area-inset-top, 0px))' }}>
      <p className="font-bold text-[#4ce0e6]">
        対戦の準備：あなた（{firstLabel('me')}）{times > 0 ? `（マリガン ${times}回）` : ''}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {!drawn ? (
          // 最初の7枚は、自動で引く。何かの理由で、引けていないときだけ、ボタンから引ける
          <button type="button" className="btn-primary" onClick={p.onDraw}>
            {HAND_SIZE}枚引く
          </button>
        ) : (
          <button
            type="button"
            className="btn-secondary"
            disabled={p.bottomNeed > 0}
            onClick={p.onMulligan}
            title={times === 0 ? '手札を全てデッキに戻して、シャッフルして、7枚を引き直します' : `手札を全てデッキに戻して、シャッフルして、7枚を引き直したあと、手札から${times}枚を選んで、デッキの下に置きます`}
          >
            マリガン（{times + 1}回目{times >= 1 ? `：${times}枚をデッキの下へ` : ''}）
          </button>
        )}
        <span className="text-[#9fc3ca]">手札 {p.handCount}</span>
        <button type="button" className="btn-primary ml-auto" disabled={!drawn || !p.centerSet || p.bottomNeed > 0} onClick={p.onReady} title={!drawn ? '先に、手札を引いてください' : p.bottomNeed > 0 ? `手札から${p.bottomNeed}枚を選んで、デッキの下に置いてください` : !p.centerSet ? 'センターに、ホロメンをセットしてください' : ''}>
          準備完了
        </button>
      </div>
      {p.bottomNeed > 0 && <BottomPicker need={p.bottomNeed} cards={p.handCards} onConfirm={p.onBottom} />}
    </div>
  )
}

// 2回目以降のマリガン：引き直した手札から、(n−1)枚を選んで、デッキのアンダー（いちばん下）に置く
function BottomPicker({ need, cards, onConfirm }: { need: number; cards: PlayCard[]; onConfirm: (uids: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (uid: string) =>
    setPicked((cur) => {
      if (cur.includes(uid)) return cur.filter((u) => u !== uid)
      const next = [...cur, uid]
      return next.length > need ? next.slice(next.length - need) : next // 枚数がいっぱいのときは、いちばん古い選択を、外す
    })
  return createPortal(
    <div className="fixed inset-0 z-[96] grid place-items-center bg-black/70 p-3">
      <div role="dialog" aria-modal="true" aria-label="デッキの下に置くカードを選ぶ" className="hud-panel w-full px-4 py-4" style={{ maxWidth: 560, background: 'var(--hud-bg, #061217)' }}>
        <h3 className="hud-font mb-1 text-base font-bold text-white">デッキの下に置くカードを、{need}枚選んでください</h3>
        <p className="mb-3 text-xs text-[#9fc3ca]">マリガンの{need + 1}回目：引き直した手札から、{need}枚を、デッキのアンダー（いちばん下）に置きます。選んだ枚数：{picked.length} / {need}</p>
        <div className="mb-4 grid grid-cols-4 gap-2 sm:grid-cols-7">
          {cards.map((c) => {
            const idx = picked.indexOf(c.uid)
            const on = idx >= 0
            return (
              <button key={c.uid} type="button" onClick={() => toggle(c.uid)} aria-pressed={on} aria-label={c.card.card_name} title={c.card.card_name} className="relative rounded-md" style={{ aspectRatio: '63 / 88', outline: on ? '3px solid #4ce0e6' : '1px solid rgba(255,255,255,0.25)', outlineOffset: on ? 2 : 0, opacity: on ? 1 : 0.85 }}>
                {c.card.image_url ? <img src={c.card.image_url} alt="" draggable={false} className="h-full w-full rounded-md object-cover" /> : <span className="grid h-full w-full place-items-center rounded-md bg-[#26324f] p-1 text-[10px] text-white">{c.card.card_name}</span>}
                {on && (
                  <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-[#4ce0e6] text-sm font-extrabold text-[#04252a]">{idx + 1}</span>
                )}
              </button>
            )
          })}
        </div>
        <button type="button" className="btn-primary w-full" disabled={picked.length !== need} onClick={() => onConfirm(picked)}>
          選んだ{need}枚を、デッキの下に置く
        </button>
      </div>
    </div>,
    document.body
  )
}