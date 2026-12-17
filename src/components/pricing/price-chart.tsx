"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** 縦軸の目盛り: 10000以上は「万」で表す（例 125.8万） */
export function manYen(v: number): string {
  if (Math.abs(v) >= 10000) {
    const m = v / 10000;
    return `${m >= 100 ? Math.round(m) : Math.round(m * 10) / 10}万`;
  }
  return `${Math.round(v).toLocaleString("ja-JP")}`;
}

/** 値が1つ・全部同じでも目盛りが重ならないよう、上下に少し余白をとる */
export function padDomain([min, max]: readonly [number, number]): [number, number] {
  const pad = min === max ? Math.max(1000, Math.abs(min) * 0.05) : (max - min) * 0.1;
  return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
}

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
                domain={padDomain}
                tickCount={4}
                tickFormatter={manYen}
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
