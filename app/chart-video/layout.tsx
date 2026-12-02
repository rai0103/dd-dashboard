import type { Metadata } from "next";

// タブのタイトルを「グラフ動画」にする（本体の「DD戦略ダッシュボード」・「動画作成」と見分けるため）。
export const metadata: Metadata = {
  title: "グラフ動画",
};

export default function ChartVideoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
