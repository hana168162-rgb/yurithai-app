/**
 * 公式ポスター画像の保存エンドポイント
 *
 * 公式アカウントの投稿（permalink）から画像を取得し、Vercel Blob に保存して
 * 恒久的な URL を返す。Instagram の画像 URL は期限付きで切れるため、
 * そのまま cover_image には使わず、必ずここで保存したものを使う。
 *
 * GET /api/instagram/save-cover
 *   ?slug=love-trap                  保存名（作品 slug）
 *   &account=change2561original      投稿した公式アカウント（設定ファイルの許可リストのみ）
 *   &permalink=https://www.instagram.com/p/XXXX/
 *   &index=0                         カルーセルの何枚目か（0始まり、省略時 0）
 *   &key=INSTAGRAM_FEED_SECRET
 *
 * 返り値: { ok, url, slug, source: { account, permalink, index }, bytes, content_type }
 *   → url を content/*.json の cover_image に入れる
 *
 * 必要な環境変数: BLOB_READ_WRITE_TOKEN（Vercel の Storage → Blob をプロジェクトに接続すると自動で入る）
 */

import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { allowedUsernames, findMediaByPermalink, officialUsernames } from "@/lib/instagram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;

export async function GET(req: NextRequest) {
  const secret = process.env.INSTAGRAM_FEED_SECRET;
  if (!secret) {
    return NextResponse.json({ ok: false, error: "INSTAGRAM_FEED_SECRET が未設定" }, { status: 503 });
  }
  const sp = req.nextUrl.searchParams;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (sp.get("key") !== secret && bearer !== secret) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { ok: false, error: "BLOB_READ_WRITE_TOKEN が未設定（Vercel で Blob ストアを接続してください）" },
      { status: 503 }
    );
  }

  const slug = (sp.get("slug") || "").trim();
  const account = (sp.get("account") || "").trim().replace(/^@/, "").toLowerCase();
  const permalink = (sp.get("permalink") || "").trim();
  const index = Math.max(0, Number(sp.get("index") || 0));

  if (!/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json({ ok: false, error: "slug が不正（半角英小文字・数字・ハイフンのみ）" }, { status: 400 });
  }
  // ポスターは公式アカウントからのみ取得する（リード元＝ファンアカウントは不可）
  if (!officialUsernames().includes(account) || !allowedUsernames().has(account)) {
    return NextResponse.json(
      { ok: false, error: `@${account} は公式アカウントとして設定ファイルに登録されていません` },
      { status: 400 }
    );
  }
  if (!permalink) {
    return NextResponse.json({ ok: false, error: "permalink が必要です" }, { status: 400 });
  }

  const found = await findMediaByPermalink(account, permalink);
  if (!found.ok) {
    return NextResponse.json({ ok: false, error: found.error }, { status: 404 });
  }
  const { media } = found;

  // 画像 URL の決定
  let imageUrl: string | undefined;
  if (media.media_type === "CAROUSEL_ALBUM") {
    const child = media.children[index];
    if (!child) {
      return NextResponse.json(
        { ok: false, error: `カルーセルは ${media.children.length} 枚です（index=${index} は範囲外）` },
        { status: 400 }
      );
    }
    if (child.media_type !== "IMAGE") {
      return NextResponse.json(
        { ok: false, error: `index=${index} は ${child.media_type} です。画像の index を指定してください` },
        { status: 400 }
      );
    }
    imageUrl = child.media_url;
  } else if (media.media_type === "IMAGE") {
    imageUrl = media.media_url;
  } else {
    return NextResponse.json(
      { ok: false, error: `この投稿は ${media.media_type} です。ポスター画像の投稿を指定してください` },
      { status: 400 }
    );
  }
  if (!imageUrl) {
    return NextResponse.json({ ok: false, error: "画像 URL が取得できませんでした" }, { status: 502 });
  }

  const imgRes = await fetch(imageUrl, { cache: "no-store" });
  if (!imgRes.ok) {
    return NextResponse.json({ ok: false, error: `画像取得失敗 HTTP ${imgRes.status}` }, { status: 502 });
  }
  const contentType = imgRes.headers.get("content-type") || "image/jpeg";
  const buf = Buffer.from(await imgRes.arrayBuffer());
  if (buf.length > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "画像が大きすぎます" }, { status: 413 });
  }
  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";

  const blob = await put(`dramas/${slug}.${ext}`, buf, {
    access: "public",
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
  });

  return NextResponse.json(
    {
      ok: true,
      url: blob.url,
      slug,
      source: { account, permalink: media.permalink, index },
      bytes: buf.length,
      content_type: contentType,
    },
    { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } }
  );
}
