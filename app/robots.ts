import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        // /api/instagram/ はキー必須の内部 API。Claude の取得ツールが
        // robots.txt を守るため明示的に許可する（キーが無ければ 401）。
        allow: ["/", "/api/instagram/"],
        disallow: ["/api/"],
      },
    ],
    sitemap: "https://yurithai.jp/sitemap.xml",
    host: "https://yurithai.jp",
  };
}
