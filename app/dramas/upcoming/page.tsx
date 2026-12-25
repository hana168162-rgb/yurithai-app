import type { Metadata } from "next";
import { getUpcomingSortedByDate, actresses } from "@/lib/content";
import { DramaListNav } from "@/components/DramaListNav";
import { DramaFilterBar } from "@/components/DramaFilterBar";

// 放送開始日が来た作品の取り扱いを反映するため、1時間ごとに再生成
export const revalidate = 3600;

/** 日本時間の「YYYY年M月」（ISR で再生成されるたびに最新の年月になる） */
function jstYearMonth(): { y: number; m: number; label: string } {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  return { y, m, label: `${y}年${m}月` };
}

export function generateMetadata(): Metadata {
  const { y } = jstYearMonth();
  const titles = getUpcomingSortedByDate().map((d) => d.title_ja);
  const sample = titles.slice(0, 8).join("、");
  return {
    title: `公開予定のタイGLドラマ一覧（${y}〜${y + 1}年）｜新作ラインナップ`,
    description: `これから放送・配信予定のタイGL（タイ百合）ドラマ${titles.length}作品の最新ラインナップ。${sample}${
      titles.length > 8 ? " など" : ""
    }の主演ペア・あらすじ・最新情報を日本語でまとめています。`,
    keywords: [
      "タイGL",
      "タイGLドラマ",
      "タイGL 公開予定",
      "タイGL 新作",
      `タイGL ${y}`,
      `タイGL ${y + 1}`,
      "タイ百合 新作",
      ...titles.slice(0, 8),
      "YuriThai",
      "ユリタイ",
    ],
    alternates: { canonical: "https://yurithai.jp/dramas/upcoming" },
    openGraph: {
      title: `公開予定のタイGLドラマ（${y}〜${y + 1}年）｜YuriThai`,
      url: "https://yurithai.jp/dramas/upcoming",
      type: "website",
      siteName: "YuriThai（ユリタイ）",
    },
  };
}

export default function UpcomingPage() {
  // 公開日が近い順（具体的日付 → 年/月のみ → 未発表/pending の順）
  const sortedUpcoming = getUpcomingSortedByDate();

  return (
    <div className="mx-auto max-w-6xl px-4 md:px-6 py-8 md:py-10">
      <header className="mb-6">
        <h1 className="text-2xl md:text-3xl font-display font-medium text-yuri-ink mb-1">
          公開予定のタイGLドラマ
        </h1>
        <p className="text-sm text-yuri-muted mt-1">
          これから配信開始のタイ百合ドラマ新作ラインナップ
        </p>
      </header>

      <DramaListNav current="upcoming" />

      {sortedUpcoming.length === 0 ? (
        <div className="bg-yuri-surface border border-yuri-edge rounded-lg p-8 text-center text-sm text-yuri-muted">
          まだ追加情報がありません
        </div>
      ) : (
        <DramaFilterBar
          dramas={sortedUpcoming}
          actresses={actresses}
          cardType="upcoming"
        />
      )}
    </div>
  );
}
