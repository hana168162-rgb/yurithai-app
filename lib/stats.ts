/**
 * サイト掲載数（サーバー専用）。
 *
 * メタディスクリプションや About ページに「完結作品◯本」などを書くときは、
 * 数字を手書きせずここから取る。デプロイのたびに実データから再計算されるので、
 * 作品やブログが増えても古い数字が残らない。
 *
 * 「◯本以上」表記にするため 10 単位で切り捨てる（例: 65 → 60）。
 * 放送中は日付で自動的に増減するため、本数は出さない。
 */
import { dramas, upcoming, actresses } from "@/lib/content";
import { getAllBlogPosts } from "@/lib/blog";

function floor10(n: number): number {
  return n >= 20 ? Math.floor(n / 10) * 10 : n;
}

export const siteStats = {
  completed: floor10(dramas.length),
  upcoming: floor10(upcoming.length),
  actresses: floor10(actresses.length),
  blog: floor10(getAllBlogPosts().length),
};

/** 説明文用の一文。例: 「完結作品60本以上、公開予定30本以上、女優プロフィール160人以上、ブログ記事100本以上を掲載中。」 */
export const siteStatsSentence = `完結作品${siteStats.completed}本以上、公開予定${siteStats.upcoming}本以上、女優プロフィール${siteStats.actresses}人以上、ブログ記事${siteStats.blog}本以上を掲載中。`;
