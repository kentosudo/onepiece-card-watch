import { LineChart } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export default function PortfolioPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">ポートフォリオ</h1>
      <EmptyState
        icon={<LineChart />}
        title="所有カードはまだありません"
        description="所有カードの登録と損益の表示は、フェーズ7で使えるようになります。"
      />
    </div>
  );
}
