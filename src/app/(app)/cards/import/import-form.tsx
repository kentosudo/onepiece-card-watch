"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { CSV_TEMPLATE, parseCardsCsv } from "@/lib/cards/csv";
import { importCardsCsv, type ImportResult } from "../actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const FIELD_LABELS: Record<string, string> = {
  card_number: "カード番号",
  name: "カード名",
  image_url: "画像URL",
  set_name: "収録弾",
  memo: "メモ",
};

function downloadTemplate() {
  const blob = new Blob(["﻿" + CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "cards_template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportForm() {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, startTransition] = useTransition();

  const parsed = useMemo(() => (text.trim() ? parseCardsCsv(text) : null), [text]);
  const okCount = parsed?.rows.filter((r) => r.ok).length ?? 0;
  const ngRows = parsed?.rows.filter((r) => !r.ok) ?? [];

  async function onFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    setText(await file.text());
  }

  if (result?.ok) {
    return (
      <div className="space-y-4 rounded-2xl border p-5">
        <h2 className="text-lg font-bold">{result.message}</h2>
        <ul className="space-y-1 text-sm">
          <li>新しく追加: {result.inserted}枚</li>
          <li>上書き更新: {result.updated}枚</li>
          {result.skipped > 0 && <li>間違いがあり飛ばした行: {result.skipped}行</li>}
        </ul>
        <Link href="/watchlist" className={buttonVariants({ className: "h-12 w-full text-base font-bold" })}>
          ウォッチリストを見る
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          ひな形をダウンロードして、Excel や Numbers で1行に1枚ずつ記入します。
          <button type="button" onClick={downloadTemplate} className="ml-1 text-blue-700 underline dark:text-blue-400">
            ひな形をダウンロード
          </button>
        </li>
        <li>CSV形式で保存して、下で選びます（貼り付けでもOK）。</li>
        <li>内容を確認して「取り込む」を押します。同じカード番号はあとの内容で上書きされます。</li>
      </ol>

      <div className="space-y-2">
        <Label htmlFor="csv-file">CSVファイルを選ぶ</Label>
        <input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onFile(e.target.files?.[0])}
          className="block w-full text-sm file:mr-3 file:h-11 file:rounded-lg file:border-0 file:bg-secondary file:px-4 file:text-sm file:font-medium"
        />
        {fileName && <p className="text-xs text-muted-foreground">選択中: {fileName}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="csv-text">または、CSVの中身を貼り付ける</Label>
        <Textarea
          id="csv-text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }}
          rows={6}
          placeholder={"カード番号,カード名,収録弾\nOP05-119,モンキー・D・ルフィ,新時代の主役 [OP-05]"}
          className="font-mono text-sm"
        />
      </div>

      {parsed && parsed.fileErrors.length > 0 && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {parsed.fileErrors.join(" / ")}
        </p>
      )}

      {parsed && parsed.fileErrors.length === 0 && (
        <div className="space-y-3 rounded-2xl border p-4">
          <p className="text-sm">
            登録できる行: <b className="text-base">{okCount}行</b>
            {ngRows.length > 0 && (
              <>
                {" "}
                ／ 間違いのある行: <b className="text-base text-destructive">{ngRows.length}行</b>（飛ばします）
              </>
            )}
          </p>
          {ngRows.length > 0 && (
            <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">
              {ngRows.map((r) =>
                r.ok ? null : (
                  <li key={r.line} className="text-destructive">
                    {r.line}行目: {Object.entries(r.errors).map(([k, v]) => `${FIELD_LABELS[k] ?? k}「${v}」`).join("、")}
                  </li>
                ),
              )}
            </ul>
          )}
          <ul className="max-h-56 divide-y overflow-y-auto text-sm">
            {parsed.rows.map((r) =>
              r.ok ? (
                <li key={r.line} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0 truncate">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{r.card.card_number}</span>
                    {r.card.name}
                  </span>
                  {r.card.needs_review && <span className="shrink-0 text-xs text-amber-700 dark:text-amber-300">要確認</span>}
                </li>
              ) : null,
            )}
          </ul>
        </div>
      )}

      {result && !result.ok && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {result.message}
        </p>
      )}

      <Button
        type="button"
        disabled={!parsed || okCount === 0 || pending}
        onClick={() => startTransition(async () => setResult(await importCardsCsv(text)))}
        className="h-12 w-full text-base font-bold"
      >
        {pending ? "取り込み中…" : okCount > 0 ? `${okCount}枚を取り込む` : "取り込む"}
      </Button>
    </div>
  );
}
