// Content loader - reads JSON files at build time

import dramasData from "@/content/dramas.json";
import watchingData from "@/content/watching.json";
import upcomingData from "@/content/upcoming.json";
import actressesData from "@/content/actresses.json";
import pairsData from "@/content/pairs.json";
import companiesData from "@/content/companies.json";
import taxonomyData from "@/content/taxonomy.json";
import questionsData from "@/content/diagnostic/questions.json";
import eventsData from "@/content/events.json";
import type {
  Drama,
  WatchingDrama,
  UpcomingDrama,
  AnyDrama,
  Actress,
  Company,
  Taxonomy,
  QuestionsFile,
  GLEvent,
} from "./types";

export const dramas = dramasData as unknown as Drama[];
const watchingRaw = watchingData as unknown as WatchingDrama[];

// `pending: true` の作品は一覧上で末尾にまわす。
// 公式が放送日程・キャストをペンディング扱いの作品が、確定作品より上に出てしまうのを防ぐ。
const upcomingRaw = upcomingData as unknown as UpcomingDrama[];

// =============================================
//  「1週間以内プレミア」自動プロモート
//    announced_for が "YYYY年MM月DD日" 形式で、今日から +7日以内の
//    upcoming 作品は、自動的に watching（放送中）扱いにする。
//    JSON を手動で移動しなくても、放送直前に自動で放送中一覧へ表示される。
// =============================================

const IMMINENT_WINDOW_DAYS = 7;

function parseAnnouncedDate(d: UpcomingDrama): Date | null {
  const a = d.announced_for || "";
  const m = a.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (!m) return null;
  const [, y, mo, day] = m;
  const iso = `${y}-${mo.padStart(2, "0")}-${day.padStart(2, "0")}T00:00:00+07:00`;
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function isPremieringSoon(d: UpcomingDrama): boolean {
  const premiere = parseAnnouncedDate(d);
  if (!premiere) return false;
  const now = new Date();
  const windowEnd = new Date(
    now.getTime() + IMMINENT_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  );
  return premiere <= windowEnd;
}

/**
 * UpcomingDrama を WatchingDrama 形式に変換（1週間以内プレミア自動プロモート用）。
 * start_date は announced_for から抽出、その他 watching 固有フィールドは null / undefined。
 */
function promoteUpcomingToWatching(d: UpcomingDrama): WatchingDrama {
  // Date を経由すると UTC 変換で1日前にずれるため、announced_for の年月日をそのまま使う
  const m = (d.announced_for || "").match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  const startDate = m
    ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`
    : null;
  return {
    id: d.id,
    slug: d.slug,
    title_ja: d.title_ja,
    title_en: d.title_en,
    title_th: d.title_th ?? null,
    production: d.production,
    cast_pair: d.cast_pair,
    status: "airing",
    note: d.note ?? "",
    cover_image: d.cover_image ?? null,
    cover_credit: d.cover_credit ?? null,
    youtube_teaser: d.youtube_teaser ?? null,
    streaming: [],
    start_date: startDate,
    end_date: null,
    episodes: null,
  } as WatchingDrama;
}

/**
 * 「1週間以内プレミア」で watching に自動昇格した作品リスト。
 * getActiveWatching() から参照される。
 */
const promotedFromUpcoming: WatchingDrama[] = upcomingRaw
  .filter((d) => isPremieringSoon(d))
  .map(promoteUpcomingToWatching);

/**
 * 公開ページで使う watching 配列（実 watching + 1週間以内昇格分）。
 */
export const watching: WatchingDrama[] = [
  ...watchingRaw,
  ...promotedFromUpcoming,
];

/**
 * 公開ページで使う upcoming 配列（1週間以内昇格分は除外）。
 * pending 作品は末尾に。
 */
export const upcoming: UpcomingDrama[] = [
  ...upcomingRaw.filter((d) => !isPremieringSoon(d) && !d.pending),
  ...upcomingRaw.filter((d) => !isPremieringSoon(d) && d.pending),
];

/**
 * 公開予定作品を「公開日が近い順」にソートして返す。
 * トップページと /dramas/upcoming で共通利用する。
 *   優先度 -1: featured（featured_rank 昇順、先頭固定）
 *   優先度 0:  具体的な公開日が判明（announced_for に "YYYY年MM月DD日"）→ 日付昇順
 *   優先度 1:  filming（撮影中フラグ）→ 日付未確定だが確度高、年/月のみ判明の上に配置
 *   優先度 2:  年/月のみ判明（"2026年内予定" 等）→ 文字列昇順
 *   優先度 3:  未発表 / pending → 末尾寄り
 *   優先度 4:  always_last → 絶対末尾
 */
export function getUpcomingSortedByDate(): UpcomingDrama[] {
  const priority = (d: UpcomingDrama): [number, number, string] => {
    // always_last 作品は絶対末尾
    if (d.always_last) return [4, 0, d.announced_for || ""];
    // featured 作品は先頭固定
    if (d.featured) return [-1, d.featured_rank ?? 999, d.announced_for || ""];
    const a = d.announced_for || "";
    const m = a.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
    if (m) {
      const [, y, mo, day] = m;
      return [0, 0, `${y}-${mo.padStart(2, "0")}-${day.padStart(2, "0")}`];
    }
    // filming フラグ: 日付は未確定だが撮影中で確度が高い作品
    if (d.filming) return [1, 0, a];
    if (d.pending || !a || a === "未発表" || a === "未定") return [3, 0, a];
    return [2, 0, a];
  };
  return [...upcoming].sort((a, b) => {
    const [pa, ra, ka] = priority(a);
    const [pb, rb, kb] = priority(b);
    if (pa !== pb) return pa - pb;
    if (ra !== rb) return ra - rb;
    return ka.localeCompare(kb);
  });
}
/**
 * birth_date から今日時点の満年齢を返す。形式エラー時は null。
 * JSON の age フィールドは経年で陳腐化するため、ビルド時に動的計算で上書きする。
 */
function calcAgeFromBirthDate(birthDate: string | null | undefined): number | null {
  if (!birthDate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const today = new Date();
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d)) {
    age -= 1;
  }
  return age;
}

export const actresses = (actressesData as unknown as Actress[]).map((a) => {
  const computed = calcAgeFromBirthDate(a.birth_date);
  return computed !== null ? { ...a, age: computed } : a;
});
export const companies = companiesData as unknown as Company[];
export const taxonomy = taxonomyData as unknown as Taxonomy;
export const questionsFile = questionsData as unknown as QuestionsFile;
export const events = eventsData as unknown as GLEvent[];

// =============================================
//  Event helpers
// =============================================

export const EVENT_CATEGORY_LABELS: Record<string, string> = {
  birthday: "誕生日",
  broadcast: "放送・配信",
  "fan-meeting": "ファンミ",
  concert: "コンサート",
  premiere: "プレミア",
  press: "プレス",
  release: "リリース",
  fashion: "ファッション",
  "award-ceremony": "授賞式",
  event: "イベント",
  other: "その他",
};

/**
 * カテゴリごとの色クラス（Tailwind tree-shake のためリテラルで列挙）。
 * 背景・文字・ボーダーをひと組のセットで持つ。
 */
export const EVENT_CATEGORY_STYLES: Record<string, string> = {
  birthday:
    "bg-pink-100 text-pink-800 border border-pink-200",
  broadcast:
    "bg-sky-100 text-sky-800 border border-sky-200",
  "fan-meeting":
    "bg-rose-100 text-rose-800 border border-rose-200",
  concert:
    "bg-violet-100 text-violet-800 border border-violet-200",
  premiere:
    "bg-amber-100 text-amber-800 border border-amber-200",
  press:
    "bg-slate-100 text-slate-700 border border-slate-200",
  release:
    "bg-emerald-100 text-emerald-800 border border-emerald-200",
  fashion:
    "bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200",
  "award-ceremony":
    "bg-yellow-100 text-yellow-800 border border-yellow-200",
  event:
    "bg-indigo-100 text-indigo-800 border border-indigo-200",
  other:
    "bg-yuri-cream text-yuri-ink border border-yuri-edge",
};

/**
 * 表記ゆれを公式カテゴリキーに正規化する。
 * events.json の category 値が "Award Ceremony" や "Fan Meeting" のような
 * 英語ラベル風表記でも、正規キーに変換して色付け等を機能させる。
 *
 * 例:
 *   "Award Ceremony" → "award-ceremony"
 *   "Fan Meeting"    → "fan-meeting"
 *   "Event"          → "event"
 *   "FAN-MEETING"    → "fan-meeting"
 */
export function normalizeEventCategory(raw: string): string {
  if (!raw) return "other";
  const normalized = raw.toLowerCase().trim().replace(/\s+/g, "-");

  // 既知のキーに含まれていればそれ
  if (EVENT_CATEGORY_LABELS[normalized]) return normalized;

  // 英語ラベル → 内部カテゴリ
  const aliases: Record<string, string> = {
    awards: "award-ceremony",
    award: "award-ceremony",
    "award-ceremonies": "award-ceremony",
    fanmeeting: "fan-meeting",
    fanmeet: "fan-meeting",
    "fan-meet": "fan-meeting",
    fm: "fan-meeting",
    bday: "birthday",
    "broadcast-start": "broadcast",
    "broadcast-end": "broadcast",
    airing: "broadcast",
    movie: "premiere",
    "movie-premiere": "premiere",
  };
  if (aliases[normalized]) return aliases[normalized];

  return "other";
}

/**
 * 女優の birth_date から、今後1年分の誕生日イベントを自動生成。
 * 同じ日に同じ女優の誕生日が重複しないよう、id にスラッグ + 年を含める。
 */
function generateBirthdayEvents(): GLEvent[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const horizon = new Date(today);
  horizon.setFullYear(horizon.getFullYear() + 1);

  const out: GLEvent[] = [];
  for (const a of actresses) {
    if (!a.birth_date) continue;
    const m = a.birth_date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) continue;
    const month = m[2];
    const day = m[3];
    const baseYear = today.getFullYear();
    // 今年と来年、horizon の範囲内の誕生日を生成
    for (const y of [baseYear, baseYear + 1]) {
      const dateStr = `${y}-${month}-${day}`;
      const d = new Date(dateStr);
      if (Number.isNaN(d.getTime())) continue;
      if (d < today || d > horizon) continue;
      const age = y - Number(m[1]);
      const displayName = a.name_en || a.name_ja || a.id;
      out.push({
        id: `birthday-${a.id}-${y}`,
        title: `${displayName} 誕生日（${age}歳）`,
        date: dateStr,
        category: "birthday",
        link: `/cast/${a.id}`,
        description: `${displayName}（${a.real_name ?? a.name_ja ?? a.id}）の${age}歳の誕生日。`,
      });
    }
  }
  return out;
}

/**
 * ドラマの start_date / end_date / announced_for から、放送・配信関連の
 * イベントを自動生成。watching: 開始日 + 最終話、upcoming: 開始日のみ。
 */
function generateBroadcastEvents(): GLEvent[] {
  const out: GLEvent[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const horizon = new Date(today);
  horizon.setFullYear(horizon.getFullYear() + 1);

  const within = (s: string) => {
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return false;
    return d >= today && d <= horizon;
  };

  // watching: start_date と end_date 両方
  for (const w of watching) {
    if (w.start_date && within(w.start_date)) {
      out.push({
        id: `broadcast-start-${w.slug}`,
        title: `${w.title_ja} 放送開始`,
        date: w.start_date,
        category: "broadcast",
        link: `/dramas/${w.slug}`,
        pair: w.cast_pair ?? null,
        description: w.production ? `制作: ${w.production}` : null,
      });
    }
    if (w.end_date && within(w.end_date)) {
      out.push({
        id: `broadcast-end-${w.slug}`,
        title: `${w.title_ja} 最終話`,
        date: w.end_date,
        category: "broadcast",
        link: `/dramas/${w.slug}`,
        pair: w.cast_pair ?? null,
      });
    }
  }

  // upcoming: announced_for が "YYYY年M月D日〜" の形式なら抽出
  const dateRe = /(\d{4})年(\d{1,2})月(\d{1,2})日/;
  for (const u of upcoming) {
    const af = u.announced_for ?? "";
    const m = af.match(dateRe);
    if (!m) continue;
    const dateStr = `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
    if (!within(dateStr)) continue;
    out.push({
      id: `broadcast-start-${u.slug}`,
      title: `${u.title_ja} 放送開始`,
      date: dateStr,
      category: "broadcast",
      link: `/dramas/${u.slug}`,
      pair: u.cast_pair ?? null,
      description: u.production ? `制作: ${u.production}` : null,
    });
  }

  return out;
}

/**
 * events.json の生レコードを GLEvent 形式に正規化する。
 * 運用上、events.json は以下の "拡張" キーで書かれている場合があり、
 * 旧来の GLEvent 型と互換性を保つためにここでマップする：
 *
 *   - `pairs: string[]`     → 先頭要素を `pair: string` に
 *   - `cast: string[]`      → そのまま保持（モバイルでは詳細ページのみ表示）
 *   - `company`             → `agency`
 *   - `official_link`       → `link`
 *   - `location`            → `venue`（city/country は未設定なら venue に集約）
 */
function normalizeRawEvent(raw: Record<string, unknown>): GLEvent {
  const pairs = raw.pairs as string[] | undefined;
  const pairField =
    raw.pair ?? (Array.isArray(pairs) && pairs.length > 0 ? pairs[0] : null);
  const agency =
    (raw.agency as string | undefined) ??
    (raw.company as string | undefined) ??
    null;
  const link =
    (raw.link as string | undefined) ??
    (raw.official_link as string | undefined) ??
    null;
  const venue =
    (raw.venue as string | undefined) ??
    (raw.location as string | undefined) ??
    null;

  return {
    id: raw.id as string,
    title: (raw.title_ja as string | undefined) ?? (raw.title as string),
    title_th: (raw.title_th as string | undefined) ?? null,
    date: raw.date as string,
    end_date: (raw.end_date as string | undefined) ?? null,
    time: (raw.time as string | undefined) ?? null,
    venue,
    city: (raw.city as string | undefined) ?? null,
    country: (raw.country as string | undefined) ?? null,
    category: (raw.category as GLEvent["category"]) ?? "other",
    pair: (pairField as string | null) ?? null,
    agency,
    description: (raw.description as string | undefined) ?? null,
    link,
    cover_image: (raw.cover_image as string | undefined) ?? null,
  };
}

/**
 * 静的 events.json + 自動生成（誕生日・放送）をマージした全イベント。
 * id 重複は静的側を優先（手動で詳細を上書きできるように）。
 */
function buildMergedEvents(): GLEvent[] {
  const staticEvents = (events as unknown as Record<string, unknown>[]).map(
    normalizeRawEvent,
  );
  const auto = [...generateBirthdayEvents(), ...generateBroadcastEvents()];
  const staticIds = new Set(staticEvents.map((e) => e.id));
  return [...staticEvents, ...auto.filter((e) => !staticIds.has(e.id))];
}

export function getAllEvents(): GLEvent[] {
  return buildMergedEvents();
}

/**
 * 未来イベント（本日以降）/ 過去イベントを分けて返す
 * （誕生日・放送を含む全イベントを対象）
 */
export function getUpcomingEvents(): GLEvent[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return buildMergedEvents()
    .filter((e) => new Date(e.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function getPastEvents(): GLEvent[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return buildMergedEvents()
    .filter((e) => new Date(e.date) < today)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * イベントの pair フィールドから「短縮ペア名」（または個人ニックネーム）を抽出。
 * 優先順位:
 *   1) `"LingLing × Orm（LingOrm）"` のような括弧内ショート名（"LingOrm"）
 *   2) `"Freen Sarocha"` のように個人名フル → 先頭ワードが name_en に一致するなら短縮（"Freen"）
 *   3) actresses.json の `name_en` / `name_ja` と完全一致
 *   4) × より前の先頭部分（複数人並んだ最初のひとり）
 *   5) フォールバック（先頭40字でカット）
 */
export function shortPairLabel(pairStr: string | null | undefined): string {
  if (!pairStr) return "";
  const trimmed = pairStr.trim();

  // 1) 括弧（全角・半角どちらも）内の短縮名を最優先で使う
  const m = trimmed.match(/[（(]([^）)]+)[）)]/);
  if (m) return m[1].trim();

  // 2) "Becky Armstrong" や "Freen Sarocha" のような個人名フル →
  //    先頭ワードが actresses.json の name_en に一致するなら、その短縮を返す
  const firstWord = trimmed.split(/\s+/)[0];
  if (firstWord) {
    const matchByFirst = actresses.find(
      (a) => a.name_en && a.name_en.toLowerCase() === firstWord.toLowerCase()
    );
    if (matchByFirst) return matchByFirst.name_en;
  }

  // 3) 完全一致
  const exact = actresses.find(
    (a) =>
      (a.name_en && a.name_en === trimmed) ||
      (a.name_ja && a.name_ja === trimmed)
  );
  if (exact) return exact.name_en || exact.name_ja || trimmed;

  // 4) × より前の先頭部分
  const head = trimmed.split(/×|x|✕/i)[0].trim();
  if (head.length > 0 && head.length <= 30) return head;

  // 5) フォールバック
  return trimmed.slice(0, 40);
}

/**
 * 全イベントから絞り込み用のオプションを抽出。
 * - `pairs`: 短縮ペア名で重複排除（"LingLing Sirilak Kwong × Orm Kornnaphat..."
 *   のような長文ではなく "LingOrm" を返す）。
 * - `agencies`: 大文字小文字違いを正規化（"ME MIND Y" と "Me Mind Y" を1つに集約）。
 *   "X / Y" のような共催表記は分割せず、そのまま1エントリ。
 * - `categories`: 表記ゆれは normalizeEventCategory に従う。
 */
export function getEventFilterOptions() {
  const merged = buildMergedEvents();
  const pairs = new Set<string>();
  // 案件キー（lowercase）→ 表示用文字列 を保持して大文字小文字違いを集約
  const agencyMap = new Map<string, string>();
  const categories = new Set<string>();
  for (const e of merged) {
    if (e.pair) {
      const short = shortPairLabel(e.pair);
      if (short) pairs.add(short);
    }
    if (e.agency) {
      const key = e.agency.toLowerCase().replace(/\s+/g, " ").trim();
      // 先勝ち：最初に現れた表記を採用
      if (!agencyMap.has(key)) agencyMap.set(key, e.agency);
    }
    if (e.category) categories.add(e.category);
  }
  return {
    pairs: Array.from(pairs).sort(),
    agencies: Array.from(agencyMap.values()).sort(),
    categories: Array.from(categories).sort(),
  };
}

export function getActressById(id: string): Actress | undefined {
  return actresses.find((a) => a.id === id);
}

export function allActressIds(): string[] {
  return actresses.map((a) => a.id);
}

/**
 * 女優IDから出演作品（dramas + watching + upcoming）を返す
 * 1) pairs.json で女優が紐付くペアを取得
 * 2) そのペアが含まれる作品 + 個別 filmography に含まれる作品名で逆引き
 */
export function getDramasForActress(
  actressId: string
): { drama: AnyDrama; title_ja: string }[] {
  const actress = getActressById(actressId);
  if (!actress) return [];

  // この女優が含まれるペア名を全て取得
  const myPairs = Object.entries(pairsData as Record<string, string[]>)
    .filter(([, ids]) => ids.includes(actressId))
    .map(([name]) => name);

  const allWorks = [...dramas, ...watching, ...upcoming];
  const result: { drama: AnyDrama; title_ja: string }[] = [];
  const seen = new Set<string>();

  // 1) ペア名で逆引き
  for (const w of allWorks) {
    const cp = w.cast_pair ?? "";
    if (myPairs.some((p) => cp.includes(p))) {
      if (!seen.has(w.slug)) {
        seen.add(w.slug);
        result.push({ drama: w, title_ja: w.title_ja });
      }
    }
  }

  // 2) filmography のタイトル文字列で逆引き（補完用）
  //    年表記などのサフィックスを除去した上で「完全一致」のみ採用する。
  //    例：filmography に "Us" がある女優を "The Secret of Us" にマッチさせない。
  const normalize = (t: string): string =>
    t.replace(/\s*\([^)]*\)\s*$/g, "").trim().toLowerCase();
  const fm = (actress.filmography ?? []).map(normalize);
  for (const w of allWorks) {
    if (seen.has(w.slug)) continue;
    const candidates = [w.title_ja, w.title_en]
      .filter(Boolean)
      .map((c) => normalize(c as string));
    if (fm.some((f) => candidates.includes(f))) {
      seen.add(w.slug);
      result.push({ drama: w, title_ja: w.title_ja });
    }
  }

  return result;
}

export const pairs = pairsData as Record<string, string[]>;

export function getActressesForPair(shipName: string): Actress[] {
  const ids = pairs[shipName] ?? [];
  return ids
    .map((id) => getActressById(id))
    .filter((a): a is Actress => Boolean(a));
}

export function getDramaBySlug(slug: string): Drama | undefined {
  return dramas.find((d) => d.slug === slug);
}

export function getAnyDramaBySlug(slug: string): AnyDrama | undefined {
  return (
    dramas.find((d) => d.slug === slug) ??
    watching.find((d) => d.slug === slug) ??
    upcoming.find((d) => d.slug === slug)
  );
}

export function allDramaSlugs(): string[] {
  return [
    ...dramas.map((d) => d.slug),
    ...watching.map((d) => d.slug),
    ...upcoming.map((d) => d.slug),
  ];
}

// Extract pair short name like "FreenBecky" from cast_pair string
export function extractPairName(castPair: string | null): string | null {
  if (!castPair) return null;
  const m = castPair.match(/（([^）]+)）/);
  return m ? m[1] : null;
}

export function getAiringDramas(): Drama[] {
  return dramas.filter((d) => d.status === "airing");
}

export function getCompletedDramas(): Drama[] {
  return dramas.filter((d) => d.status === "completed");
}

// =============================================
//  トップページ「作品一覧」のローテーション
//  3日ごとに完結作品プールから決定論的にシャッフルし、N件を選ぶ。
//  ISR (revalidate=3600) と組み合わせると、3日窓を跨いだ最初の
//  再生成タイミングでラインナップが切り替わる。
// =============================================
const FEATURED_ROTATION_DAYS = 3;
const FEATURED_EPOCH_MS = Date.UTC(2026, 0, 1); // 2026-01-01 (UTC)

function featuredWindowIndex(): number {
  return Math.floor(
    (Date.now() - FEATURED_EPOCH_MS) /
      (FEATURED_ROTATION_DAYS * 24 * 60 * 60 * 1000)
  );
}

// 軽量な決定論的 RNG（Mulberry32）。
// 同じ seed なら毎回同じ乱数列を返すので、同じ窓内の再生成では結果が変わらない。
function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 完結作品から、3日に1回シャッフルされる N 件を返す。
 * ピックアップが固定化せず、いろんな作品が回るようになる。
 */
export function getFeaturedCompletedDramas(limit = 6): Drama[] {
  // プールは完結作品全体。スラッグ順で安定ソートしてから seed シャッフル。
  const pool = [...getCompletedDramas()].sort((a, b) =>
    a.slug.localeCompare(b.slug)
  );
  const rng = mulberry32(featuredWindowIndex() + 1);
  // Fisher-Yates shuffle（決定論的）
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, limit);
}

// =============================================
//  放送曜日ベースの「ピックアップ」優先ソート
// =============================================

/**
 * 日本語の曜日漢字 → 数値 (Sun=0, Mon=1, ..., Sat=6) マップ
 */
const DAY_OF_WEEK_JA: Record<string, number> = {
  日: 0, 月: 1, 火: 2, 水: 3, 木: 4, 金: 5, 土: 6,
};

/**
 * note フィールドから「毎週X曜」を抽出して放送曜日を返す。
 * 見つからない場合は null。
 */
function getBroadcastDay(d: WatchingDrama): number | null {
  const note = d.note || "";
  const m = note.match(/毎週\s*(日|月|火|水|木|金|土)曜/);
  if (!m) return null;
  return DAY_OF_WEEK_JA[m[1]] ?? null;
}

/**
 * note フィールドから「HH:MM タイ時間」を抽出して放送開始時刻（タイ時間）を返す。
 * 見つからない場合は、その曜日のあいだ先頭をキープできるよう 23:59 を既定とする。
 */
function getBroadcastTime(d: WatchingDrama): { hour: number; minute: number } {
  const note = d.note || "";
  const m = note.match(/(\d{1,2}):(\d{2})\s*タイ時間/);
  if (m) {
    return { hour: Number(m[1]), minute: Number(m[2]) };
  }
  return { hour: 23, minute: 59 };
}

/**
 * 「次の放送が最も近い作品」を先頭にするためのソートキー。
 * = 現在（タイ時間）から次回放送までの「分数」。小さいほど先頭。
 *
 * 仕様（ユーザーリクエスト）:
 *   放送時刻を過ぎるまでは、その作品を常に先頭にキープする。
 *   例）金曜夜放送の Hometown Romance は、金曜の放送が終わるまで先頭。
 *       放送が過ぎてから、次に近い土曜夜放送の The Air が先頭に上がる。
 *
 * 放送曜日が抽出できない作品は末尾（大きな値）に。
 */
function pickupSortKey(d: WatchingDrama, now: BangkokNow): number {
  // pending（後半未定 等）は常に末尾に固定
  if (d.pending) return Number.MAX_SAFE_INTEGER;
  const bd = getBroadcastDay(d);
  if (bd === null) return Number.MAX_SAFE_INTEGER;
  const { hour, minute } = getBroadcastTime(d);

  const WEEK_MIN = 7 * 24 * 60;
  const nowMin = now.dow * 24 * 60 + now.hour * 60 + now.minute;
  const bcMin = bd * 24 * 60 + hour * 60 + minute;

  // 次回放送までの分数（1週間内に正規化）。
  // 0 は「ちょうど今が放送時刻」を意味し最優先。
  // 放送時刻を過ぎた直後は約1週間後の値になり、自動的に末尾側へ移動する。
  return ((bcMin - nowMin) % WEEK_MIN + WEEK_MIN) % WEEK_MIN;
}

interface BangkokNow {
  dow: number; // 0=Sun..6=Sat
  hour: number;
  minute: number;
}

/**
 * Asia/Bangkok タイムゾーンでの現在「曜日・時・分」を取得する。
 * watching の note にある放送日時はタイ時間基準なので、ソートもタイ時間で行う。
 */
function getBangkokNow(): BangkokNow {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const dowMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  // hour は 24時制。"24" になるケースを 0 に正規化。
  let hour = Number(get("hour"));
  if (hour === 24) hour = 0;
  return {
    dow: dowMap[get("weekday")] ?? 0,
    hour,
    minute: Number(get("minute")) || 0,
  };
}

/**
 * トップページの「ピックアップ」セクション用。
 * 放送中作品を「次回放送が近い順」に並べる。
 * 放送時刻を過ぎるまでは先頭をキープし、過ぎたら次に近い作品が先頭へ。
 * ビルド時の日時ベースなので、ISR (revalidate) と組み合わせて使う。
 */
export function getCurrentPickup(): WatchingDrama[] {
  // getActiveWatching() がすでに次回放送順でソート済み
  return getActiveWatching().slice(0, 4);
}

// =============================================
//  end_date によるステータス判定
// =============================================

/**
 * end_date が過去（または本日含む過去）かどうか
 * end_date が無い場合は false（放送中扱い）
 */
export function hasEnded(d: WatchingDrama): boolean {
  if (!d.end_date) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const endDate = new Date(d.end_date);
  if (Number.isNaN(endDate.getTime())) return false;
  return endDate < today;
}

/**
 * 放送中の watching 作品（end_date 未到来 or 不明）。
 * 「次回放送が近い順」にソートして返す（pickupSortKey と同じロジック）。
 *   - 放送曜日・時刻を note から抽出し、現在のタイ時間から最短の作品を先頭に
 *   - 放送曜日が分からない作品は末尾
 *   - 放送時刻を過ぎるまでは、その作品が先頭をキープする仕様
 */
export function getActiveWatching(): WatchingDrama[] {
  const now = getBangkokNow();
  const sorted = watching
    .filter((d) => !hasEnded(d))
    .sort((a, b) => pickupSortKey(a, now) - pickupSortKey(b, now));

  // シリーズグループ化：同じ series キーを持つ作品は、最初に現れたメンバーの位置に
  // 続けて並べる（4 Elements 等の連続作品を隣接表示するため）。
  const groups = new Map<string, WatchingDrama[]>();
  for (const d of sorted) {
    if (d.series) {
      const arr = groups.get(d.series) ?? [];
      arr.push(d);
      groups.set(d.series, arr);
    }
  }
  const out: WatchingDrama[] = [];
  const placed = new Set<string>();
  for (const d of sorted) {
    if (placed.has(d.slug)) continue;
    if (d.series && groups.has(d.series)) {
      for (const m of groups.get(d.series)!) {
        if (!placed.has(m.slug)) {
          out.push(m);
          placed.add(m.slug);
        }
      }
    } else {
      out.push(d);
      placed.add(d.slug);
    }
  }
  return out;
}

/**
 * 既に最終話放送日が過ぎた watching 作品（自動完結扱い）
 */
export function getRecentlyEndedWatching(): WatchingDrama[] {
  return watching.filter((d) => hasEnded(d));
}

// =============================================
//  放送スケジュール計算
//  start_date / end_date / episodes から「今が何話目か・次回放送日」を逆算する。
//  毎週同じ曜日の放送を前提とする（タイGL の標準形式）。
// =============================================

export interface EpisodeProgress {
  /** 全話数（不明なら null）*/
  total: number | null;
  /** 今日時点で何話まで放送済みか（不明なら null）*/
  current: number | null;
  /** 次回放送日（最終話放送後 or 不明なら null）*/
  nextBroadcast: Date | null;
  /** 最終話が放送済みかどうか */
  isFinaleAired: boolean;
}

/** "YYYY-MM-DD" を UTC 0時の Date に変換（タイムゾーン由来のズレ回避） */
function parseYMDToUTC(s: string): Date | null {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** Asia/Bangkok 基準の「今日」を UTC 0時 Date で返す（放送日はタイ時間ベースのため） */
function todayInBangkokAsUTC(): Date {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const ymd = fmt.format(new Date()); // "YYYY-MM-DD"
  return parseYMDToUTC(ymd)!;
}

/**
 * 放送中の作品について、現在の放送進行を返す。
 * 毎週1話ペースを仮定し、start_date を基準に経過週数で現在話数を算出。
 * end_date があれば最終話放送済みかも判定。すべて UTC 基準・タイ時間の日付で扱う。
 *
 * 例: Fulfill (start 4/24, end 6/12, 全8話) を today=5/29(金) で呼ぶと
 *     { total: 8, current: 6, nextBroadcast: 2026-06-05, isFinaleAired: false }
 */
export function getEpisodeProgress(d: WatchingDrama): EpisodeProgress {
  const total = d.episodes ?? null;
  const start = d.start_date ? parseYMDToUTC(d.start_date) : null;
  const end = d.end_date ? parseYMDToUTC(d.end_date) : null;

  if (!start) {
    return { total, current: null, nextBroadcast: null, isFinaleAired: false };
  }

  const today = todayInBangkokAsUTC();
  const dayMs = 24 * 60 * 60 * 1000;

  // 経過週数 → 放送済み話数（EP1 は start_date 当日）
  const weeksElapsed = Math.floor(
    (today.getTime() - start.getTime()) / (7 * dayMs)
  );
  let current: number | null = weeksElapsed + 1;
  if (current < 1) current = 0;
  if (total !== null && current > total) current = total;

  // 次回放送日（最終話放送後は null）
  let nextBroadcast: Date | null = null;
  if (total === null || (current !== null && current < total)) {
    const off = current === null ? 0 : current;
    nextBroadcast = new Date(start.getTime() + off * 7 * dayMs);
    if (nextBroadcast.getTime() <= today.getTime()) {
      nextBroadcast = new Date(nextBroadcast.getTime() + 7 * dayMs);
    }
  }

  // 最終話放送済み判定
  let isFinaleAired = false;
  if (end) {
    isFinaleAired = end.getTime() <= today.getTime();
  } else if (total !== null && current !== null && current >= total) {
    isFinaleAired = true;
  }

  return { total, current, nextBroadcast, isFinaleAired };
}

// =============================================
//  Related dramas
// =============================================

export interface RelatedGroup {
  label: string;
  reason: string;
  dramas: AnyDrama[];
}

/**
 * 関連作品を3つのグループで返す
 * 1) 同じペア（cast_pair に含まれるペア名で逆引き）
 * 2) 同じ制作会社/シリーズ
 * 3) 同じジャンルの作品（フォールバック）
 */
export function getRelatedDramas(current: AnyDrama, limit = 4): RelatedGroup[] {
  const all = [...dramas, ...watching, ...upcoming].filter(
    (d) => d.slug !== current.slug
  );
  const groups: RelatedGroup[] = [];
  const used = new Set<string>([current.slug]);

  // 1) 同じペア
  const currentPair = extractPairName(current.cast_pair);
  const pairsObj = pairsData as Record<string, string[]>;
  const knownPairs = Object.keys(pairsObj);
  const currentPairNames = currentPair
    ? [currentPair]
    : knownPairs.filter((p) =>
        (current.cast_pair ?? "").includes(p)
      );

  if (currentPairNames.length > 0) {
    const samePair = all.filter((d) =>
      currentPairNames.some((p) => (d.cast_pair ?? "").includes(p))
    );
    if (samePair.length > 0) {
      groups.push({
        label: "同じペアの他作品",
        reason: currentPairNames.join(" / "),
        dramas: samePair.slice(0, limit),
      });
      samePair.forEach((d) => used.add(d.slug));
    }
  }

  // 2) 同じ制作会社（部分一致）
  if (current.production) {
    const studios = current.production.split(/\s*[×x]\s*|\s*\/\s*/);
    const sameStudio = all.filter((d) => {
      if (used.has(d.slug)) return false;
      if (!d.production) return false;
      return studios.some((s) => s && d.production!.includes(s));
    });
    if (sameStudio.length > 0) {
      groups.push({
        label: "同じ制作・シリーズ",
        reason: current.production,
        dramas: sameStudio.slice(0, limit),
      });
      sameStudio.forEach((d) => used.add(d.slug));
    }
  }

  // 3) 同じジャンル（完結作品のみ）
  const currentFull =
    "tags" in current && "review" in current ? (current as Drama) : null;
  if (currentFull && currentFull.tags) {
    const myGenres = currentFull.tags.genre ?? [];
    const myTones = currentFull.tags.tone ?? [];
    const sameGenre = dramas.filter((d) => {
      if (used.has(d.slug)) return false;
      const gs = d.tags?.genre ?? [];
      const ts = d.tags?.tone ?? [];
      return (
        myGenres.some((g) => gs.includes(g)) ||
        myTones.some((t) => ts.includes(t))
      );
    });
    if (sameGenre.length > 0) {
      groups.push({
        label: "似た雰囲気の作品",
        reason: [...myGenres.slice(0, 1), ...myTones.slice(0, 1)].join(" / "),
        dramas: sameGenre.slice(0, limit),
      });
    }
  }

  return groups;
}

// =============================================
//  Tag-related helpers
// =============================================

export type TagCategoryKey =
  | "genre"
  | "relationship"
  | "tone"
  | "pacing"
  | "intimacy"
  | "production_quality"
  | "warnings";

export const TAG_CATEGORY_LABELS: Record<TagCategoryKey, string> = {
  genre: "ジャンル",
  relationship: "関係性",
  tone: "トーン",
  pacing: "ペース",
  intimacy: "描写の濃さ",
  production_quality: "プロダクション",
  warnings: "注意点",
};

export interface TagSummary {
  tag: string;
  category: TagCategoryKey;
  count: number;
}

/**
 * 全タグを集計（カテゴリ別 / 件数付き）
 */
export function allTags(): TagSummary[] {
  const map = new Map<string, TagSummary>();

  for (const d of dramas) {
    if (!d.tags) continue;
    for (const cat of Object.keys(TAG_CATEGORY_LABELS) as TagCategoryKey[]) {
      const tagsInCat = d.tags[cat] ?? [];
      for (const t of tagsInCat) {
        const key = `${cat}::${t}`;
        if (!map.has(key)) {
          map.set(key, { tag: t, category: cat, count: 0 });
        }
        map.get(key)!.count += 1;
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

/**
 * 指定タグを含む完結作品を返す
 */
export function getDramasByTag(tag: string): Drama[] {
  return dramas.filter((d) => {
    if (!d.tags) return false;
    return Object.values(d.tags).some(
      (arr) => Array.isArray(arr) && arr.includes(tag)
    );
  });
}

/**
 * タグからカテゴリを推定（最初に見つかったもの）
 */
export function getCategoryForTag(tag: string): TagCategoryKey | null {
  for (const cat of Object.keys(TAG_CATEGORY_LABELS) as TagCategoryKey[]) {
    if (dramas.some((d) => d.tags?.[cat]?.includes(tag))) {
      return cat;
    }
  }
  return null;
}

/**
 * タグから URL safe slug を生成（日本語そのまま encoded）
 * 長すぎる場合（>120バイト）は短縮 + ハッシュで衝突回避
 */
const SLUG_BYTE_LIMIT = 120;

function simpleHash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

/**
 * タグをURLスラッグに変換。
 * Next.js App Router では params.slug が URL エンコード形のまま渡るケースがあるため、
 * tagToSlug は encodeURIComponent 済みの値を返し、ルートと整合させる。
 *
 * 長すぎる場合（>120バイト）はファイルシステム制限回避のためハッシュ化。
 */
export function tagToSlug(tag: string): string {
  const enc = encodeURIComponent(tag);
  if (enc.length <= SLUG_BYTE_LIMIT) return enc;
  return `_h_${simpleHash(tag)}`;
}

/**
 * slug → tag への逆変換。
 * params.slug が URL エンコードされて来ても、URL デコード済みでも、両方対応する。
 */
export function slugToTag(slug: string): string {
  // ハッシュ形式の場合は全タグから逆引き
  if (slug.startsWith("_h_")) {
    for (const t of allTags()) {
      if (tagToSlug(t.tag) === slug) return t.tag;
    }
    return slug; // 該当なし
  }
  // %xx を含むかで分岐
  try {
    return decodeURIComponent(slug);
  } catch {
    // 不正なエスケープシーケンスがある場合はそのまま返す
    return slug;
  }
}

/**
 * sitemap で全タグの URL を出力するためのリスト
 * 同じタグが複数カテゴリに存在する可能性があるため Set で重複排除
 */
export function allTagSlugs(): string[] {
  const set = new Set<string>();
  for (const t of allTags()) {
    set.add(tagToSlug(t.tag));
  }
  return Array.from(set);
}

/**
 * 検索エンジンに載せるタグページの最低作品数。
 * これ未満のタグページは作品ページとほぼ同じ内容の「薄いページ」になるため、
 * noindex にしてサイトマップからも外す（ページ自体はサイト内回遊用に残す）。
 */
export const TAG_INDEX_MIN_DRAMAS = 3;

/** サイトマップに載せるタグ（作品数が TAG_INDEX_MIN_DRAMAS 以上） */
export function indexableTagSlugs(): string[] {
  return allTagSlugs().filter(
    (slug) => getDramasByTag(slugToTag(slug)).length >= TAG_INDEX_MIN_DRAMAS,
  );
}

/**
 * 作品ごとの聖地巡礼ブログ記事スラッグ。
 * 作品詳細ページからこのマップを参照し、該当記事がなければ一般ガイドへフォールバック。
 */
const PILGRIMAGE_BLOG_SLUGS: Record<string, string> = {
  gap: "pilgrimage-gap",
  "the-loyal-pin": "pilgrimage-the-loyal-pin",
  pluto: "pilgrimage-pluto",
  "23-5": "pilgrimage-23-5",
  affair: "pilgrimage-affair",
  us: "pilgrimage-us",
  "dangerous-queen": "pilgrimage-dangerous-queen",
  "poisonous-love": "pilgrimage-poisonous-love",
};

export function pilgrimageBlogSlugForDrama(slug: string): string | null {
  return PILGRIMAGE_BLOG_SLUGS[slug] ?? null;
}
