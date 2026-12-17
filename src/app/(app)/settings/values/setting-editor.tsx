"use client";

import { useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveSetting } from "./actions";

export type SettingRow = {
  key: string;
  value: unknown;
  description: string | null;
  source_url: string | null;
  needs_review: boolean;
  updated_at: string;
};

type Field = { name: string; kind: "number" | "text" | "boolean" | "list" | "json"; value: string };

/** 値の形に合わせて入力欄を作る（数字 → 数字欄、文字の並び → 1行ずつ、ほか → JSON） */
function toFields(value: unknown): Field[] {
  if (Array.isArray(value) && value.every((v) => typeof v === "string")) {
    return [{ name: "", kind: "list", value: value.join("\n") }];
  }
  if (typeof value === "string") return [{ name: "", kind: "text", value }];
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.every(([, v]) => v === null || ["number", "string", "boolean"].includes(typeof v))) {
      return entries.map(([k, v]) => ({
        name: k,
        kind: typeof v === "string" ? "text" : typeof v === "boolean" ? "boolean" : "number",
        value: v === null ? "" : String(v),
      }));
    }
  }
  return [{ name: "", kind: "json", value: JSON.stringify(value, null, 2) }];
}

function fromFields(fields: Field[]): string {
  if (fields.length === 1 && fields[0].name === "") {
    const f = fields[0];
    if (f.kind === "list") return JSON.stringify(f.value.split("\n").map((s) => s.trim()).filter(Boolean));
    if (f.kind === "text") return JSON.stringify(f.value);
    return f.value;
  }
  const obj: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.kind === "number") obj[f.name] = f.value.trim() === "" ? null : Number(f.value);
    else if (f.kind === "boolean") obj[f.name] = f.value === "true";
    else obj[f.name] = f.value;
  }
  return JSON.stringify(obj);
}

export function SettingEditor({ row, labels }: { row: SettingRow; labels: Record<string, string> }) {
  const order = Object.keys(labels);
  const rank = (n: string) => (order.indexOf(n) < 0 ? 999 : order.indexOf(n));
  const [fields, setFields] = useState(() => toFields(row.value).sort((a, b) => rank(a.name) - rank(b.name)));
  // 説明文の中の英語のキーを、入力欄の名前に置き換える
  const description = (row.description ?? "").replace(/[a-z]+(?:_[a-z0-9]+)+/g, (k) => (labels[k] ? `「${labels[k]}」` : k));
  const [reviewed, setReviewed] = useState(!row.needs_review);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const bad = fields.find((f) => f.kind === "number" && f.value.trim() !== "" && !Number.isFinite(Number(f.value)));
        if (bad) {
          setMessage({ ok: false, text: `「${labels[bad.name] ?? bad.name}」には数字を入れてください` });
          return;
        }
        startTransition(async () => {
          const r = await saveSetting(row.key, fromFields(fields), !reviewed);
          setMessage({ ok: r.ok, text: r.message });
        });
      }}
    >
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      {row.source_url && (
        <a
          href={row.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-blue-700 break-all dark:text-blue-400"
        >
          根拠のページを開く <ExternalLink className="size-3" aria-hidden />
        </a>
      )}

      <div className="space-y-2">
        {fields.map((f, i) => {
          const id = `${row.key}-${f.name || i}`;
          const update = (v: string) => setFields((prev) => prev.map((p, j) => (j === i ? { ...p, value: v } : p)));
          return (
            <div key={id} className="space-y-1">
              {f.kind === "boolean" ? (
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={f.value === "true"}
                    onChange={(e) => update(e.target.checked ? "true" : "false")}
                    className="size-5"
                  />
                  {(labels[f.name] ?? f.name).replace(/（true \/ false）/, "")}
                </label>
              ) : f.name && (
                <label htmlFor={id} className="text-xs font-medium">
                  {labels[f.name] ?? f.name}
                </label>
              )}
              {f.kind === "boolean" ? null : f.kind === "number" ? (
                <Input id={id} inputMode="decimal" value={f.value} onChange={(e) => update(e.target.value)} className="h-11 text-base" />
              ) : f.kind === "text" ? (
                <Input id={id} value={f.value} onChange={(e) => update(e.target.value)} className="h-11 text-base" />
              ) : (
                <Textarea
                  id={id}
                  aria-label={f.kind === "list" ? "1行に1つずつ" : "設定値（JSON）"}
                  value={f.value}
                  onChange={(e) => update(e.target.value)}
                  rows={f.kind === "list" ? 6 : 8}
                  className="font-mono text-sm"
                />
              )}
              {f.kind === "list" && <p className="text-[11px] text-muted-foreground">1行に1つずつ書きます</p>}
            </div>
          );
        })}
      </div>

      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="size-5" />
        内容を確認した（「要確認」を外す）
      </label>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} className="h-11 px-6 text-base font-bold">
          {pending ? "保存中…" : "保存"}
        </Button>
        {message && (
          <p role="status" className={"text-sm " + (message.ok ? "text-green-700 dark:text-green-400" : "text-destructive")}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
