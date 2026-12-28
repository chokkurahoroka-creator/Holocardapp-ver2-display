import { createClient } from '@supabase/supabase-js'

// 投票ページ用（公開・display の Worker）：LINEログインと投票
// secret：SUPABASE_SERVICE_ROLE_KEY / LINE_LOGIN_CHANNEL_ID / LINE_LOGIN_CHANNEL_SECRET / SESSION_SECRET
export type VoteEnv = { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string; LINE_LOGIN_CHANNEL_ID: string; LINE_LOGIN_CHANNEL_SECRET: string; SESSION_SECRET: string }
type Session = { uid: string; name: string; friend: boolean; exp: number }

const enc = new TextEncoder()
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hmac = async (data: string, secret: string) => {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))))
}
const cookie = (name: string, value: string, maxAge: number) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
const getCookie = (req: Request, name: string) => req.headers.get('Cookie')?.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1]

async function readSession(req: Request, env: VoteEnv): Promise<Session | null> {
  const [body, sig] = (getCookie(req, 'vs') ?? '').split('.')
  if (!body || sig !== (await hmac(body, env.SESSION_SECRET))) return null
  const s = JSON.parse(new TextDecoder().decode(unb64(body))) as Session
  return s.exp > Date.now() ? s : null
}

export async function handleVote(request: Request, env: VoteEnv): Promise<Response> {
  const url = new URL(request.url)
  const redirectUri = `${url.origin}/api/vote`
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const device = getCookie(request, 'vd') ?? crypto.randomUUID()
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  headers.append('Set-Cookie', cookie('vd', device, 31536000))
  const json = (body: unknown, status = 200) => {
    headers.set('Content-Type', 'application/json')
    return new Response(JSON.stringify(body), { status, headers })
  }
  const redirect = (to: string) => {
    headers.set('Location', to)
    return new Response(null, { status: 302, headers })
  }

  if (url.searchParams.has('login')) {
    const state = crypto.randomUUID()
    headers.append('Set-Cookie', cookie('vstate', state, 600))
    const q = new URLSearchParams({ response_type: 'code', client_id: env.LINE_LOGIN_CHANNEL_ID, redirect_uri: redirectUri, state, scope: 'openid profile', bot_prompt: 'aggressive' })
    return redirect(`https://access.line.me/oauth2/v2.1/authorize?${q}`)
  }

  const code = url.searchParams.get('code')
  if (code) {
    if (url.searchParams.get('state') !== getCookie(request, 'vstate')) return redirect('/vote?error=1')
    const token = (await (await fetch('https://api.line.me/oauth2/v2.1/token', {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: env.LINE_LOGIN_CHANNEL_ID, client_secret: env.LINE_LOGIN_CHANNEL_SECRET }),
    })).json()) as { access_token?: string }
    if (!token.access_token) return redirect('/vote?error=1')
    const auth = { headers: { Authorization: `Bearer ${token.access_token}` } }
    const profile = (await (await fetch('https://api.line.me/v2/profile', auth)).json()) as { userId?: string; displayName?: string }
    if (!profile.userId) return redirect('/vote?error=1')
    const fr = (await (await fetch('https://api.line.me/friendship/v1/status', auth)).json()) as { friendFlag?: boolean }
    const session: Session = { uid: profile.userId, name: profile.displayName ?? '', friend: !!fr.friendFlag, exp: Date.now() + 86400000 }
    const body = b64(enc.encode(JSON.stringify(session)))
    headers.append('Set-Cookie', cookie('vs', `${body}.${await hmac(body, env.SESSION_SECRET)}`, 86400))
    return redirect('/vote')
  }

  const session = await readSession(request, env)
  const { data: race, error: raceError } = await db.from('vote_races').select('id,title,status,winner_id').neq('status', 'draft').order('created_at', { ascending: false }).limit(1).maybeSingle()
  // 公開用キーを入れると、エラーにならず「0件」になるので、先に確認する
  if (env.SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_publishable_')) return json({ error: '設定エラー：SUPABASE_SERVICE_ROLE_KEY に公開用キーが登録されています' }, 500)
  if (raceError) {
    console.error('vote race error', raceError)
    return json({ error: `データを読み込めません（${raceError.code || raceError.message}）` }, 500)
  }

  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return json({ error: '不正なアクセスです' }, 403)
    if (!session) return json({ error: 'LINEでログインしてください' }, 401)
    if (!session.friend) return json({ error: '公式アカウントを友だち追加して、ログインし直してください' }, 403)
    const { raceId, horseId } = (await request.json()) as { raceId?: string; horseId?: string }
    if (!race || race.id !== raceId || race.status !== 'open') return json({ error: '受付は終了しました' }, 409)
    const { error } = await db.from('vote_ballots').insert({ race_id: race.id, horse_id: horseId, line_user_id: session.uid, display_name: session.name, device_id: device })
    if (error) return json({ error: error.code === '23505' ? 'このアカウントまたは端末は投票済みです' : '投票できませんでした' }, 409)
    return json({ ok: true })
  }

  if (!race) return json({ race: null })
  const { data: horses } = await db.from('vote_horses').select('id,number,name').eq('race_id', race.id).order('number')
  let voted: string | null = null
  if (session) {
    const { data } = await db.from('vote_ballots').select('horse_id').eq('race_id', race.id).eq('line_user_id', session.uid).maybeSingle()
    voted = data?.horse_id ?? null
  }
  return json({ race, horses, voted, user: session && { name: session.name, friend: session.friend } })
}