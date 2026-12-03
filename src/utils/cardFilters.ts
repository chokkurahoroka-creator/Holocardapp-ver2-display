import type { Card } from '../types/card'
import { RARITY_ORDER, rarityOrderIndex } from './sortCards'

// AND/ORの組み合わせ方は、2段階：
//  ・項目内（groupLogic）：1つの項目（カード色・タグなど）の中で、選んだ値をどう組み合わせるか。
//      AND = 選んだ値をすべて満たす。OR = 選んだ値のどれか1つでも満たす。
//      項目ごとに選べる。選んでいない項目は、下の logic（項目どうし）と同じ組み合わせ方になる。
//  ・項目どうし（logic）：条件のある項目どうしを、どう組み合わせるか。
//      AND = すべての項目を満たすカードだけ表示。OR = どれかの項目を満たせば表示。
// （項目内を選んでいないときは、これまでと同じ動き：logic が、選んだ個々の値すべてに効く）
export type FilterLogic = 'and' | 'or'

// 項目内のAND/ORを選べる項目
export type GroupKey = 'skillTypes' | 'tags' | 'batonTouches' | 'attributes' | 'specialAttackColors' | 'cardTypes' | 'stages' | 'rarities' | 'limited' | 'setCodes'
export type GroupLogic = Partial<Record<GroupKey, FilterLogic>>

export type CardFilters = {
  logic: FilterLogic // 項目どうしの組み合わせ方（項目内を選んでいない項目の、既定の組み合わせ方にもなる）
  groupLogic: GroupLogic // 項目内の組み合わせ方（項目ごと。選んでいない項目は logic と同じ）
  // 区分（新規・再録・パラレル）。未選択ならすべて表示。選んだ区分のどれかに当てはまるカードだけを表示する。
  // 他の条件のAND/ORには含めず、常に「他の条件に加えて」絞り込む
  types: string[]
  skillTypes: string[]
  hpMin: string
  hpMax: string
  tags: string[]
  batonTouches: string[]
  attributes: string[]
  specialAttackColors: string[] // 特攻対象色（アーツの特攻の色）
  cardTypes: string[]
  stages: string[]
  rarities: string[] // レアリティ（SR・UR など）。レアリティが空のカードは「その他」として扱う
  limited: string[] // LIMITEDかどうか（「LIMITED」「LIMITEDではない」。両方選ぶと、すべて表示）
  setCodes: string[] // 「全カード検索」ページでのみ使用（カード一覧側は常に空）
}

export const EMPTY_FILTERS: CardFilters = {
  logic: 'and',
  groupLogic: {},
  types: [],
  skillTypes: [],
  hpMin: '',
  hpMax: '',
  tags: [],
  batonTouches: [],
  attributes: [],
  specialAttackColors: [],
  cardTypes: [],
  stages: [],
  rarities: [],
  limited: [],
  setCodes: [],
}

type SkillRow = { skillType?: string }

function cardSkillTypes(card: Card): string[] {
  // 軽量データ（cards_listビュー）では、スキルの種類が skill_types に入っている
  if (card.lean) return (card.skill_types ?? []).filter((v) => !!v && v !== 'ー')
  const skills = (card.skills_json ?? []) as SkillRow[]
  return skills.map((s) => s.skillType).filter((v): v is string => !!v && v !== 'ー')
}

// タグ文字列から個々のタグを取り出す（空白・カンマ・読点・中黒区切りに対応）
function splitTags(tags: string | null | undefined): string[] {
  return (tags ?? '')
    .split(/[\s,、・]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

function sortJa(values: string[]): string[] {
  return values.slice().sort((a, b) => a.localeCompare(b, 'ja'))
}

// バトンタッチ未設定（null/undefined）のカードは0として扱う
function batonTouchValue(c: Card): number {
  return c.baton_touch_cost ?? 0
}

export function distinctSkillTypes(cards: Card[]): string[] {
  const set = new Set<string>()
  cards.forEach((c) => cardSkillTypes(c).forEach((t) => set.add(t)))
  return sortJa(Array.from(set))
}

export function distinctTags(cards: Card[]): string[] {
  const set = new Set<string>()
  cards.forEach((c) => splitTags(c.tags).forEach((t) => set.add(t)))
  return sortJa(Array.from(set))
}

// タグごとの付いているカード枚数（多い順）。よく使われるタグをワンタップ選択として並べるのに使う
export function tagCounts(cards: Card[]): { tag: string; count: number }[] {
  const map = new Map<string, number>()
  cards.forEach((c) => splitTags(c.tags).forEach((t) => map.set(t, (map.get(t) ?? 0) + 1)))
  return Array.from(map, ([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ja'))
}

// チップ1つ分の条件を外したフィルターを返す（HPは上限・下限をまとめて解除）
export function removeFilterChip(filters: CardFilters, category: keyof CardFilters, value: string): CardFilters {
  if (category === 'hpMin') return { ...filters, hpMin: '', hpMax: '' }
  const current = filters[category] as string[]
  return { ...filters, [category]: current.filter((v) => v !== value) }
}

export function distinctBatonTouch(cards: Card[]): number[] {
  const set = new Set<number>()
  cards.forEach((c) => set.add(batonTouchValue(c)))
  return Array.from(set).sort((a, b) => a - b)
}

// ---- カード色 ----
// 属性は「赤」のような1色、「無色」、複数色の「多色[赤青]」のいずれか。
const BASE_COLORS = ['白', '緑', '赤', '青', '紫', '黄']
// フィルターに並べるカード色の順番
const ATTRIBUTE_ORDER = [...BASE_COLORS, '多色', '無色', 'その他']

// ---- 特攻色 ----
// アーツの「特攻対象色」。軽量データでは special_attack_colors に入っている（cards_tokkou ビューから取得）。
// 全項目のデータ（arts_json を持つ）のときは、アーツから拾う
type ArtRow = { specialAttackColor?: string }

export function cardSpecialAttackColors(card: Card): string[] {
  if (card.special_attack_colors) return card.special_attack_colors
  return Array.from(new Set(((card.arts_json ?? []) as ArtRow[]).map((a) => (a?.specialAttackColor ?? '').trim()).filter(Boolean)))
}

// 複数色の属性から、含まれる色を取り出す。「多色[赤青]」のほか、過去に入れた「白/緑」「白・緑」の形も読み取る
function multiColorParts(attribute: string): string[] {
  const m = attribute.match(/^多色\[(.*)\]$/)
  if (m) return Array.from(m[1] ?? '').filter((ch) => BASE_COLORS.includes(ch))
  const parts = attribute.split(/[\s/／・,、+＋]+/).filter(Boolean)
  return parts.length >= 2 && parts.every((p) => BASE_COLORS.includes(p)) ? parts : []
}

// 属性をフィルターの選択肢（白・緑・…・多色・無色・その他）のどれに当たるかに直す
function attributeBucket(attribute: string | null | undefined): string | null {
  const a = (attribute ?? '').trim()
  if (!a) return null
  if (a.startsWith('多色') || multiColorParts(a).length >= 2) return '多色'
  if (a === '無色') return '無色'
  if (BASE_COLORS.includes(a)) return a
  return 'その他'
}

// 属性がフィルターの選択肢vに当てはまるか。
// 「赤」を選ぶと、赤を含む多色カード（多色[赤青]など）も表示する。「多色」はすべての多色カードが対象
function attributeMatches(attribute: string | null | undefined, v: string): boolean {
  const a = (attribute ?? '').trim()
  if (!a) return false
  if (v === '多色') return attributeBucket(a) === '多色'
  if (BASE_COLORS.includes(v)) return a === v || multiColorParts(a).includes(v)
  return attributeBucket(a) === v
}

// 特攻色の選択肢。カード色と同じ並び（白・緑・赤・青・紫・黄・無色）で、その他の値は最後に並べる
export function distinctSpecialAttackColors(cards: Card[]): string[] {
  const present = new Set<string>()
  cards.forEach((c) => cardSpecialAttackColors(c).forEach((v) => present.add(v)))
  const rank = (v: string) => {
    const i = ATTRIBUTE_ORDER.indexOf(v)
    return i === -1 ? ATTRIBUTE_ORDER.length : i
  }
  return Array.from(present).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ja'))
}

export function distinctAttributes(cards: Card[]): string[] {
  const present = new Set<string>()
  cards.forEach((c) => {
    const b = attributeBucket(c.attribute)
    if (b) present.add(b)
  })
  return ATTRIBUTE_ORDER.filter((v) => present.has(v))
}

// ---- カード種類 ----
// 推しホロメン → ホロメン → Buzzホロメン → サポート（イベント・アイテム・スタッフ・ツール・ファン・マスコット）→ エール
const CARD_TYPE_ORDER = [
  '推しホロメン',
  'ホロメン',
  'Buzzホロメン',
  'サポート・イベント',
  'サポート・アイテム',
  'サポート・スタッフ',
  'サポート・ツール',
  'サポート・ファン',
  'サポート・マスコット',
  'エール',
]

function cardTypeRank(t: string): number {
  const exact = CARD_TYPE_ORDER.indexOf(t)
  if (exact !== -1) return exact
  // 「サポート」だけなど、細かい種類が付いていないものは、サポートのグループの先頭に置く
  if (t.startsWith('サポート')) return CARD_TYPE_ORDER.indexOf('サポート・イベント') - 0.5
  return CARD_TYPE_ORDER.length // 上にない種類は最後に
}

export function distinctCardTypes(cards: Card[]): string[] {
  const values = Array.from(new Set(cards.map((c) => c.card_type).filter((v): v is string => !!v)))
  return values.sort((a, b) => cardTypeRank(a) - cardTypeRank(b) || a.localeCompare(b, 'ja'))
}

// サポートは、1つの項目「サポート」にまとめる。「サポート」だけを選ぶと、すべてのサポート（イベント・アイテム・スタッフ…）が対象。
// 「サポート」を選んだうえで、詳細（サポート・アイテムなど）を選ぶと、その詳細だけに絞る（filters.cardTypes には、「サポート」と詳細の両方が入る）
export const SUPPORT_GROUP = 'サポート'
export const isSupportType = (t: string | null | undefined): boolean => !!t && t.startsWith('サポート')

// フィルターの選択肢：メイン（サポートは1つにまとめる）と、サポートの詳細
export function cardTypeOptions(cards: Card[]): { main: string[]; supportSubs: string[] } {
  const all = distinctCardTypes(cards)
  const main: string[] = []
  let supportAdded = false
  for (const t of all) {
    if (isSupportType(t)) {
      if (!supportAdded) main.push(SUPPORT_GROUP)
      supportAdded = true
    } else main.push(t)
  }
  return { main, supportSubs: all.filter((t) => isSupportType(t) && t !== SUPPORT_GROUP) }
}

// 実際に絞り込みに使う種類（「サポート」と詳細の両方が選ばれているときは、詳細だけ）
export function effectiveCardTypes(values: string[]): string[] {
  const hasSub = values.some((v) => v !== SUPPORT_GROUP && isSupportType(v))
  return hasSub ? values.filter((v) => v !== SUPPORT_GROUP) : values
}

// ---- レアリティ ----
// カードのレアリティを、フィルターの選択肢に直す（大文字にそろえる。空のカードは「その他」。並び替えの「その他」の扱いと同じ）
export function cardRarityKey(c: Card): string {
  return (c.rarity ?? '').toUpperCase().trim() || 'その他'
}

// 一覧にあるレアリティだけを、レアリティ順（SEC → … → C → P → その他）で並べる。決まった順にない値は、最後に名前順
export function distinctRarities(cards: Card[]): string[] {
  const values = Array.from(new Set(cards.map(cardRarityKey)))
  const known = (v: string) => RARITY_ORDER.includes(v)
  return values.sort((a, b) => {
    if (known(a) && known(b)) return rarityOrderIndex(a) - rarityOrderIndex(b)
    if (known(a) !== known(b)) return known(a) ? -1 : 1
    return a.localeCompare(b, 'ja')
  })
}

// ---- LIMITED ----
// カードが、LIMITED（「・LIMITED」の付くカード）かどうか。選択肢は「LIMITED」と「LIMITEDではない」の2つ
export const LIMITED_ON = 'LIMITED'
export const LIMITED_OFF = 'LIMITEDではない'
export const LIMITED_OPTIONS = [LIMITED_ON, LIMITED_OFF]
export function cardLimitedKey(c: Card): string {
  return c.is_limited ? LIMITED_ON : LIMITED_OFF
}

// ---- 進化レベル ----
const STAGE_ORDER = ['debut', '1st', '2nd', 'spot']

function stageRank(s: string): number {
  const i = STAGE_ORDER.indexOf(s.trim().toLowerCase())
  return i === -1 ? STAGE_ORDER.length : i
}

export function distinctStages(cards: Card[]): string[] {
  const values = Array.from(new Set(cards.map((c) => c.stage).filter((v): v is string => !!v)))
  return values.sort((a, b) => stageRank(a) - stageRank(b) || a.localeCompare(b, 'ja'))
}

// カードが実際に持っているHPの最小・最大値（スライダーの可動域に使う）。カードが無ければ既定で0〜200
export function hpBounds(cards: Card[]): { min: number; max: number } {
  const values = cards.map((c) => c.hp).filter((v): v is number => v !== null && v !== undefined)
  if (values.length === 0) return { min: 0, max: 200 }
  const min = Math.floor(Math.min(...values) / 10) * 10
  const max = Math.ceil(Math.max(...values) / 10) * 10
  return { min, max: Math.max(max, min + 10) }
}

function hpInRange(c: Card, filters: CardFilters): boolean {
  if (c.hp === null || c.hp === undefined) return false
  if (filters.hpMin && c.hp < Number(filters.hpMin)) return false
  if (filters.hpMax && c.hp > Number(filters.hpMax)) return false
  return true
}

// 項目（カード色・タグなど）ごとの、現在の項目内の組み合わせ方。選んでいない項目は、項目どうしの組み合わせ方（logic）と同じ
// ただし、レアリティ・カード種類・LIMITEDは、1枚のカードに1つしかないので、複数選んだときは、既定で「どれか」（OR）にする（ANDだと、必ず0件になるため）。切り替えは、できる
export function effectiveGroupLogic(filters: CardFilters, key: GroupKey): FilterLogic {
  return filters.groupLogic[key] ?? (key === 'rarities' || key === 'cardTypes' || key === 'limited' ? 'or' : filters.logic)
}

// 選択された条件を、項目ごとにまとめて、値ごとの判定を並べる（項目内のAND/ORは、この配列単位で適用する）
type CheckGroup = { logic: FilterLogic; checks: boolean[] }

function checkGroups(c: Card, filters: CardFilters): CheckGroup[] {
  const groups: CheckGroup[] = []
  const add = (key: GroupKey, values: string[], test: (v: string) => boolean) => {
    if (values.length > 0) groups.push({ logic: effectiveGroupLogic(filters, key), checks: values.map(test) })
  }
  add('skillTypes', filters.skillTypes, (v) => cardSkillTypes(c).includes(v))
  add('tags', filters.tags, (v) => splitTags(c.tags).includes(v))
  add('batonTouches', filters.batonTouches, (v) => String(batonTouchValue(c)) === v)
  add('attributes', filters.attributes, (v) => attributeMatches(c.attribute, v))
  add('specialAttackColors', filters.specialAttackColors, (v) => cardSpecialAttackColors(c).includes(v))
  add('cardTypes', effectiveCardTypes(filters.cardTypes), (v) => (v === SUPPORT_GROUP ? isSupportType(c.card_type) : c.card_type === v))
  add('stages', filters.stages, (v) => c.stage === v)
  add('rarities', filters.rarities, (v) => cardRarityKey(c) === v)
  add('limited', filters.limited, (v) => cardLimitedKey(c) === v)
  add('setCodes', filters.setCodes, (v) => c.set_code === v)
  // HPの範囲は、1つの条件（項目内の組み合わせは、関係ない）
  if (filters.hpMin || filters.hpMax) groups.push({ logic: filters.logic, checks: [hpInRange(c, filters)] })
  return groups
}

const groupPasses = (g: CheckGroup): boolean => (g.logic === 'or' ? g.checks.some(Boolean) : g.checks.every(Boolean))

export function applyCardFilters(cards: Card[], filters: CardFilters): Card[] {
  return cards.filter((c) => {
    if (filters.types.length > 0 && !filters.types.includes(c.type)) return false
    const groups = checkGroups(c, filters)
    if (groups.length === 0) return true
    return filters.logic === 'or' ? groups.some(groupPasses) : groups.every(groupPasses)
  })
}

// 条件のある項目の数（HPの範囲も1項目。区分は、AND/ORの対象外）。2つ以上あるときに、項目どうしのAND/ORが意味を持つ
export function activeGroupCount(filters: CardFilters): number {
  const lists: string[][] = [filters.skillTypes, filters.tags, filters.batonTouches, filters.attributes, filters.specialAttackColors, filters.cardTypes, filters.stages, filters.rarities, filters.limited, filters.setCodes]
  return lists.filter((l) => l.length > 0).length + (filters.hpMin || filters.hpMax ? 1 : 0)
}

export function hasActiveFilters(filters: CardFilters): boolean {
  return (
    filters.types.length > 0 ||
    filters.skillTypes.length > 0 ||
    filters.hpMin !== '' ||
    filters.hpMax !== '' ||
    filters.tags.length > 0 ||
    filters.batonTouches.length > 0 ||
    filters.attributes.length > 0 ||
    filters.specialAttackColors.length > 0 ||
    filters.cardTypes.length > 0 ||
    filters.stages.length > 0 ||
    filters.rarities.length > 0 ||
    filters.limited.length > 0 ||
    filters.setCodes.length > 0
  )
}

// 現在アクティブなフィルター条件を「カテゴリ: 値」のチップ一覧として返す（選択解除ボタン用）
export function activeFilterChips(filters: CardFilters): { category: keyof CardFilters; value: string; label: string }[] {
  const chips: { category: keyof CardFilters; value: string; label: string }[] = []
  filters.types.forEach((v) => chips.push({ category: 'types', value: v, label: `区分: ${v}` }))
  filters.skillTypes.forEach((v) => chips.push({ category: 'skillTypes', value: v, label: `スキル種類: ${v}` }))
  filters.tags.forEach((v) => chips.push({ category: 'tags', value: v, label: `タグ: ${v}` }))
  filters.batonTouches.forEach((v) => chips.push({ category: 'batonTouches', value: v, label: `バトンタッチ: ${v}` }))
  filters.attributes.forEach((v) => chips.push({ category: 'attributes', value: v, label: `カード色: ${v}` }))
  filters.specialAttackColors.forEach((v) => chips.push({ category: 'specialAttackColors', value: v, label: `特攻色: ${v}` }))
  effectiveCardTypes(filters.cardTypes).forEach((v) => chips.push({ category: 'cardTypes', value: v, label: `カード種類: ${v}` })) // 「サポート」と詳細が両方あるときは、詳細だけ
  filters.stages.forEach((v) => chips.push({ category: 'stages', value: v, label: `進化レベル: ${v}` }))
  filters.rarities.forEach((v) => chips.push({ category: 'rarities', value: v, label: `レアリティ: ${v}` }))
  filters.limited.forEach((v) => chips.push({ category: 'limited', value: v, label: v })) // 「LIMITED」「LIMITEDではない」
  filters.setCodes.forEach((v) => chips.push({ category: 'setCodes', value: v, label: `弾: ${v}` }))
  if (filters.hpMin || filters.hpMax) {
    chips.push({ category: 'hpMin', value: '__hp__', label: `HP: ${filters.hpMin || '0'}〜${filters.hpMax || '∞'}` })
  }
  return chips
}