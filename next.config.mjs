/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // 画像配信: AVIF を優先、WebP をフォールバック、不可なら元の JPEG。
  // - AVIF: 対応ブラウザで WebP より 20〜30% 軽量
  // - WebP: ほぼ全ブラウザ対応、JPEG より 25〜35% 軽量
  // 公式ポスターは Vercel Blob に保存するため、そのドメインだけ許可する。
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
    ],
  },

  // Vercel自動生成ドメイン（yurithai-app.vercel.app）への全アクセスを
  // 正規ドメイン（yurithai.jp）に 308 (Permanent) リダイレクトする。
  //
  // 目的:
  //   - SEO の重複コンテンツ対策（Googleが両方をインデックスするのを防ぐ）
  //   - ブランド統一（yurithai.jp に集約）
  //   - canonical URL と一致させる
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "yurithai-app.vercel.app" }],
        destination: "https://yurithai.jp/:path*",
        permanent: true,
      },

      // ---- 旧URL → 新URL の 301 リダイレクト ----
      // slug変更で生じた404（Search Console）の解消用。
      // 新たなリネームが出たら、ここに { source, destination, permanent:true } を追記する。
      // 自動生成のテスト記事（内容が薄く、推測を含むため削除）
      {
        source: "/blog/2026-06-18-test-update",
        destination: "/blog",
        permanent: true,
      },
      {
        source: "/dramas/rental-love",
        destination: "/dramas/rental-love-lab",
        permanent: true,
      },
      {
        source: "/cast/payar",
        destination: "/cast/pineare",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
