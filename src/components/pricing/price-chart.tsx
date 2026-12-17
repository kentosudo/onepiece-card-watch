"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { date: string; minJpy: number | null };

const RANGES = [
  { days: 7, label: "7日" },
  { days: 30, label: "30日" },
  { days: 90, label: "90日" },
];

/** 日次最安値の推移（相場の線つき） */
export function PriceChart({ series, marketJpy }: { series: Point[]; marketJpy: number | null }) {
  const [days, setDays] = useState(30);
  const data = series.slice(-days).map((p) => ({ ...p, label: p.date.slice(5).replace("-", "/") }));
  const hasData = data.some((p) => p.minJpy !== null);

  return (
    <div className="space-y-2">
      <div className="flex gap-2" role="group" aria-label="グラフの期間">
        {RANGES.map((r) => (
          <button
            key={r.days}
            type="button"
            onClick={() => setDays(r.days)}
            aria-pressed={days === r.days}
            className={
              "h-8 rounded-full border px-3 text-xs " +
              (days === r.days ? "border-foreground bg-foreground text-background" : "bg-background")
            }
          >
            {r.label}
          </button>
        ))}
      </div>
      {hasData ? (
        <div className="h-48 w-full" aria-label="日ごとの最安値のグラフ" role="img">
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" minTickGap={16} />
              <YAxis
                tick={{ fontSize: 10 }}
                width={48}
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => `${Math.round(v / 1000)}千`}
              />
              <Tooltip
                formatter={(v) => [`¥${Number(v).toLocaleString("ja-JP")}`, "その日の最安値"]}
                labelFormatter={(l) => String(l)}
              />
              {marketJpy !== null && (
                <ReferenceLine
                  y={marketJpy}
                  strokeDasharray="4 4"
                  className="stroke-muted-foreground"
                  label={{ value: "相場", position: "insideTopRight", fontSize: 10 }}
                />
              )}
              <Line type="monotone" dataKey="minJpy" stroke="#2563eb" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
          まだ価格の記録がありません。取得が始まると、日ごとの最安値がここにグラフで出ます。
        </p>
      )}
    </div>
  );
}
