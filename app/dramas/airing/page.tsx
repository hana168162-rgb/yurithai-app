import type { Metadata } from "next";
import { getActiveWatching, actresses } from "@/lib/content";
import { DramaListNav } from "@/components/DramaListNav";
import { DramaFilterBar } from "@/components/DramaFilterBar";

// end_date を過ぎた作品を自動完結扱いにするため、1時間ごとに再生成
export const revalidate = 3600;

/** 日本時間の「YYYY年M月」（ISR で再生成されるたびに最新の年月になる） */
function jstYearMonth(): { y: number; m: number; label: string } {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  return { y, m, label: `${y}年${m}月` };
}

export function generateMetadata(): Metadata {
  const { label } = jstYearMonth();
  const titles = getActiveWatching().map((d) => d.title_ja);
  const sample = titles.slice(0, 6).join("、");
  return {
    title: `放送中のタイGLドラマ一覧（${label}）｜配信先・放送曜日まとめ`,
    description: `${label}現在、放送・配信中のタイGL（タイ百合）ドラマ${titles.length}作品を一覧で。${sample}${
      titles.length > 6 ? " など" : ""
    }の配信先・放送曜日・キャスト・あらすじを日本語で紹介します。`,
    keywords: [
      "タイGL",
      "タイGLドラマ",
      "タイGL 放送中",
      `タイGL ${label}`,
      "タイGL 配信",
      "タイGL 最新",
      "タイ百合 ドラマ",
      ...titles.slice(0, 6),
      "YuriThai",
      "ユリタイ",
    ],
    alternates: { canonical: "https://yurithai.jp/dramas/airing" },
    openGraph: {
      title: `放送中のタイGLドラマ（${label}）｜YuriThai`,
      url: "https://yurithai.jp/dramas/airing",
      type: "website",
      siteName: "YuriThai（ユリタイ）",
    },
  };
}

export default function AiringPage() {
  const active = getActiveWatching();
  return (
    <div className="mx-auto max-w-6xl px-4 md:px-6 py-8 md:py-10">
      <header className="mb-6">
        <h1 className="text-2xl md:text-3xl font-display font-medium text-yuri-ink mb-1">
          放送中のタイGLドラマ
          <span className="block md:inline text-base md:text-lg text-yuri-muted md:ml-2">
            （{jstYearMonth().label}）
          </span>
        </h1>
        <p className="text-sm text-yuri-muted mt-1">
          現在配信・放送中のタイ百合ドラマ最新作を、配信先付きで
        </p>
      </header>

      <DramaListNav current="airing" />

      <DramaFilterBar
        dramas={active}
        actresses={actresses}
        cardType="watching"
      />
    </div>
  );
}
