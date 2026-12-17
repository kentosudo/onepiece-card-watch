import type { MetadataRoute } from "next";

/** スマホの「ホーム画面に追加」でアプリのように開けるようにする */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ワンピカード相場ウォッチ",
    short_name: "相場ウォッチ",
    description: "コミパラPSA10の相場監視とポートフォリオ管理",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    lang: "ja",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
