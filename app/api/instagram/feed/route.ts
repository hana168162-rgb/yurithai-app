/**
 * Instagram 公式投稿の取得エンドポイント（週次→日次スクレイプの Apify 置き換え）
 *
 * Claude の日次スケジュールタスクがこのエンドポイントを読みに行く。
 *
 * 使い方:
 *   GET /api/instagram/feed?group=leads&since=2026-12-10&key=SECRET
 *     → ニュース／ファンアカウント（リード元）の、since 以降の投稿
 *   GET /api/instagram/feed?accounts=change2561original,hgl3.5&key=SECRET
 *     → 指定した公式アカウントの直近投稿（裏取り用）
 *   GET /api/instagram/feed?group=official&since=...&key=SECRET
 *     → 公式アカウント全件（必要なときだけ）
 *
 * パラメータ:
 *   group       leads | official
 *   accounts    カンマ区切りのユーザー名（scripts/scrape-config.json にあるものだけ許可）
 *   since       YYYY-MM-DD。これ以降の投稿だけ返す（省略時は全件）
 *   limit       1アカウントあたりの取得件数（1〜50、既定25）
 *   maxCaption  キャプションの最大文字数（既定800）
 *   key         INSTAGRAM_FEED_SECRET と一致する必要あり（Authorization: Bearer でも可）
 */

import { NextRequest, NextResponse } from "next/server";
import {
  allowedUsernames,
  fetchAccounts,
  leadUsernames,
  officialUsernames,
} from "@/lib/instagram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.INSTAGRAM_FEED_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "INSTAGRAM_FEED_SECRET が未設定です" },
      { status: 503 }
    );
  }

  const sp = req.nextUrl.searchParams;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (sp.get("key") !== secret && bearer !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // 対象アカウントの決定
  const allowed = allowedUsernames();
  let targets: string[] = [];
  const group = sp.get("group");
  if (group === "leads") targets = leadUsernames();
  else if (group === "official") targets = officialUsernames();

  const explicit = (sp.get("accounts") || "")
    .split(",")
    .map((s) => s.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);
  const rejected = explicit.filter((u) => !allowed.has(u));
  targets = Array.from(new Set([...targets, ...explicit.filter((u) => allowed.has(u))]));

  if (targets.length === 0) {
    return NextResponse.json(
      {
        error: "対象アカウントがありません（group か accounts を指定）",
        rejected,
      },
      { status: 400 }
    );
  }

  const limit = Number(sp.get("limit") || 25);
  const maxCaption = Number(sp.get("maxCaption") || 800);
  const since = sp.get("since");
  const sinceTime = since ? Date.parse(`${since}T00:00:00Z`) : NaN;

  const results = await fetchAccounts(targets, limit);

  const accounts = results.map((r) => {
    const posts = r.posts
      .filter((p) => Number.isNaN(sinceTime) || Date.parse(p.timestamp) >= sinceTime)
      .map((p) => ({
        ...p,
        caption:
          p.caption.length > maxCaption ? `${p.caption.slice(0, maxCaption)}…` : p.caption,
      }));
    return { username: r.username, ok: r.ok, error: r.error, count: posts.length, posts };
  });

  return NextResponse.json(
    {
      fetched_at: new Date().toISOString(),
      since: since || null,
      requested: targets.length,
      failed: accounts.filter((a) => !a.ok).map((a) => ({ username: a.username, error: a.error })),
      rejected,
      accounts,
    },
    { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } }
  );
}
