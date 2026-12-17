import { Eye } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export default function WatchlistPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">ウォッチリスト</h1>
      <EmptyState
        icon={<Eye />}
        title="監視中のカードはまだありません"
        description="カードの登録とCSVでの一括登録は、次のフェーズ2で使えるようになります。"
      />
    </div>
  );
}
