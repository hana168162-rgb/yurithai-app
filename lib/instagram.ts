/**
 * Instagram Graph API（Business Discovery）クライアント
 *
 * YuriThai Fetcher アプリのトークンで、他のビジネス／クリエイターアカウントの
 * 公開投稿を取得する。推したい（OshiThai Feed アプリ）とはアプリが別なので、
 * レート上限の枠は共有しない。
 *
 * 必要な環境変数:
 *   INSTAGRAM_ACCESS_TOKEN         YuriThai Fetcher のユーザートークン（期限なし）
 *   INSTAGRAM_BUSINESS_ACCOUNT_ID  自分側のインスタ ビジネスアカウントID
 *   INSTAGRAM_GRAPH_VERSION        省略時 v27.0
 *
 * 注意: トークンの「データアクセスの有効期限」は約90日。切れる前に
 * グラフAPIエクスプローラで Generate Access Token を押し直して再認可する。
 */

import scrapeConfig from "@/scripts/scrape-config.json";

export interface IgPost {
  timestamp: string;
  caption: string;
  permalink: string;
  media_type?: string;
  /** カルーセルの場合の枚数（ポスター選択時の index 指定用） */
  children_count?: number;
}

/** 画像取得用：1投稿分のメディア情報 */
export interface IgMedia {
  permalink: string;
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
  children: { media_type: string; media_url?: string }[];
}

export interface IgAccountResult {
  username: string;
  ok: boolean;
  error?: string;
  posts: IgPost[];
}

/** Instagram の URL からユーザー名を取り出す */
function usernameFromUrl(url: string): string | null {
  const m = url.match(/instagram\.com\/([^/?#]+)/i);
  return m ? m[1].toLowerCase() : null;
}

type ScrapeConfig = {
  lead_accounts: { accounts: string[] };
  official_accounts: {
    production_companies: Record<string, string[]>;
    individual_agencies: Record<string, unknown>;
  };
};

const config = scrapeConfig as unknown as ScrapeConfig;

/** リード元（ニュース／ファンアカウント） */
export function leadUsernames(): string[] {
  return config.lead_accounts.accounts
    .map(usernameFromUrl)
    .filter((u): u is string => !!u);
}

/** 公式アカウント（事務所・作品公式・個人事務所）全件 */
export function officialUsernames(): string[] {
  const out = new Set<string>();
  for (const urls of Object.values(config.official_accounts.production_companies)) {
    for (const url of urls) {
      const u = usernameFromUrl(url);
      if (u) out.add(u);
    }
  }
  for (const [key, value] of Object.entries(config.official_accounts.individual_agencies)) {
    if (key.startsWith("_") || typeof value !== "object" || value === null) continue;
    for (const url of Object.values(value as Record<string, string>)) {
      const u = usernameFromUrl(url);
      if (u) out.add(u);
    }
  }
  return Array.from(out);
}

/** 取得を許可するアカウント（設定ファイルにあるものだけ） */
export function allowedUsernames(): Set<string> {
  return new Set([...leadUsernames(), ...officialUsernames()]);
}

/** 1アカウント分の直近投稿を取得 */
export async function fetchAccount(
  username: string,
  limit = 25
): Promise<IgAccountResult> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  const igId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  const version = process.env.INSTAGRAM_GRAPH_VERSION || "v27.0";

  if (!token || !igId) {
    return { username, ok: false, error: "INSTAGRAM_* 環境変数が未設定", posts: [] };
  }

  const safeLimit = Math.min(Math.max(limit, 1), 50);
  const fields = `business_discovery.username(${username}){username,media.limit(${safeLimit}){caption,timestamp,permalink,media_type,children{media_type}}}`;
  const url =
    `https://graph.facebook.com/${version}/${igId}` +
    `?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;

  try {
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok || data.error) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      return { username, ok: false, error: msg, posts: [] };
    }
    const media = data?.business_discovery?.media?.data ?? [];
    const posts: IgPost[] = media.map((m: Record<string, string>) => ({
      timestamp: m.timestamp,
      caption: m.caption ?? "",
      permalink: m.permalink,
      media_type: m.media_type,
      children_count: (m as unknown as { children?: { data?: unknown[] } }).children?.data?.length,
    }));
    return { username, ok: true, posts };
  } catch (e) {
    return {
      username,
      ok: false,
      error: e instanceof Error ? e.message : "unknown error",
      posts: [],
    };
  }
}

/** 複数アカウントを同時実行数を絞って取得 */
export async function fetchAccounts(
  usernames: string[],
  limit = 25,
  concurrency = 5
): Promise<IgAccountResult[]> {
  const results: IgAccountResult[] = [];
  for (let i = 0; i < usernames.length; i += concurrency) {
    const batch = usernames.slice(i, i + concurrency);
    results.push(...(await Promise.all(batch.map((u) => fetchAccount(u, limit)))));
  }
  return results;
}

/** permalink の短縮コード（/p/XXXX/ や /reel/XXXX/ の XXXX）を取り出す */
export function shortcodeFromPermalink(url: string): string | null {
  const m = url.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|tv)\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : null;
}

/**
 * 指定アカウントの直近投稿から、permalink が一致する投稿のメディア情報を返す。
 * Business Discovery は ID 指定で他人の投稿を取れないため、直近50件から探す。
 */
export async function findMediaByPermalink(
  username: string,
  permalink: string
): Promise<{ ok: true; media: IgMedia } | { ok: false; error: string }> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  const igId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  const version = process.env.INSTAGRAM_GRAPH_VERSION || "v27.0";
  if (!token || !igId) return { ok: false, error: "INSTAGRAM_* 環境変数が未設定" };

  const target = shortcodeFromPermalink(permalink);
  if (!target) return { ok: false, error: "permalink の形式が不正" };

  const fields = `business_discovery.username(${username}){media.limit(50){permalink,media_type,media_url,thumbnail_url,children{media_type,media_url}}}`;
  const url =
    `https://graph.facebook.com/${version}/${igId}` +
    `?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok || data.error) {
    return { ok: false, error: data?.error?.message || `HTTP ${res.status}` };
  }
  const list = (data?.business_discovery?.media?.data ?? []) as Record<string, unknown>[];
  const hit = list.find((m) => shortcodeFromPermalink(String(m.permalink)) === target);
  if (!hit) return { ok: false, error: "直近50件の中に該当投稿が見つからない" };

  const children = ((hit.children as { data?: Record<string, string>[] })?.data ?? []).map((c) => ({
    media_type: c.media_type,
    media_url: c.media_url,
  }));
  return {
    ok: true,
    media: {
      permalink: String(hit.permalink),
      media_type: String(hit.media_type),
      media_url: hit.media_url as string | undefined,
      thumbnail_url: hit.thumbnail_url as string | undefined,
      children,
    },
  };
}
