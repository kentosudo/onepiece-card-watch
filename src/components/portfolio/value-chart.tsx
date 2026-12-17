"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { date: string; value_jpy: number; cost_jpy: number };

const yen = (v: number) => `¥${Math.round(v).toLocaleString("ja-JP")}`;
const short = (v: number) => (v >= 10000 ? `${Math.round(v / 10000).toLocaleString("ja-JP")}万` : String(v));

/** 評価額と取得額の推移（毎日の記録） */
export function ValueChart({ points }: { points: Point[] }) {
  if (points.length < 2) {
    return <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">評価額の推移は、毎日の記録が2日分たまるとグラフになります。</p>;
  }
  const data = points.slice(-90).map((p) => ({ ...p, label: p.date.slice(5).replace("-", "/") }));
  return (
    <div className="h-52 w-full" role="img" aria-label="評価額と取得額の推移のグラフ">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
          <YAxis tickFormatter={short} tick={{ fontSize: 11 }} width={48} />
          <Tooltip formatter={(v) => yen(Number(v))} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="value_jpy" name="評価額" stroke="#2563eb" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="cost_jpy" name="取得額" stroke="#9ca3af" strokeDasharray="4 4" dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
