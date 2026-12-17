import { describe, expect, it } from "vitest";
import { parseCardsCsv } from "./csv";
import { normalizeCardNumber, splitKeywords } from "./schema";

describe("normalizeCardNumber", () => {
  it("全角・小文字・長音をそろえる", () => {
    expect(normalizeCardNumber("ｏｐ０５ー１１９")).toBe("OP05-119");
    expect(normalizeCardNumber(" op05-119 ")).toBe("OP05-119");
  });
});

describe("splitKeywords", () => {
  it("読点・カンマ・改行・縦棒で区切り、空と重複を除く", () => {
    expect(splitKeywords("コミパラ、manga, 漫画背景|コミパラ\n")).toEqual(["コミパラ", "manga", "漫画背景"]);
    expect(splitKeywords("")).toEqual([]);
    expect(splitKeywords(undefined)).toEqual([]);
  });
});

describe("parseCardsCsv", () => {
  it("日本語の見出しで読める", () => {
    const csv = "カード番号,カード名,収録弾,要確認\nOP05-119,モンキー・D・ルフィ,新時代の主役,はい\n";
    const { rows, fileErrors } = parseCardsCsv(csv);
    expect(fileErrors).toEqual([]);
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.card.card_number).toBe("OP05-119");
      expect(r.card.name).toBe("モンキー・D・ルフィ");
      expect(r.card.set_name).toBe("新時代の主役");
      expect(r.card.needs_review).toBe(true);
      expect(r.card.image_url).toBeNull();
    }
  });

  it("英語の見出し・BOM付き・キーワード区切りに対応する", () => {
    const csv =
      "﻿card_number,name,search_keywords,exclude_keywords\n" +
      'op01-120,シャンクス,"コミパラ,manga",PSA9|BGS\n';
    const { rows } = parseCardsCsv(csv);
    expect(rows[0].ok).toBe(true);
    if (rows[0].ok) {
      expect(rows[0].card.card_number).toBe("OP01-120");
      expect(rows[0].card.search_keywords).toEqual(["コミパラ", "manga"]);
      expect(rows[0].card.exclude_keywords).toEqual(["PSA9", "BGS"]);
      expect(rows[0].card.needs_review).toBe(false);
    }
  });

  it("必須の列がないとファイル全体のエラーになる", () => {
    const { rows, fileErrors } = parseCardsCsv("カード名\nルフィ\n");
    expect(rows).toEqual([]);
    expect(fileErrors).toContain("「カード番号」の列が見つかりません");
  });

  it("行ごとの間違いを行番号つきで返す", () => {
    const csv =
      "カード番号,カード名,画像URL\n" +
      "OP05-119,ルフィ,\n" +
      "ABC,ゾロ,\n" +
      "OP06-118,,\n" +
      "OP07-109,ナミ,not-a-url\n" +
      "op05-119,ルフィ2,\n";
    const { rows } = parseCardsCsv(csv);
    expect(rows.map((r) => r.ok)).toEqual([true, false, false, false, false]);
    expect(rows[1]).toMatchObject({ line: 3, errors: { card_number: expect.stringContaining("OP05-119") } });
    expect(rows[2]).toMatchObject({ line: 4, errors: { name: "カード名を入力してください" } });
    expect(rows[3]).toMatchObject({ line: 5, errors: { image_url: expect.any(String) } });
    expect(rows[4]).toMatchObject({ line: 6, errors: { card_number: "2行目と同じカード番号・バージョンです" } });
  });

  it("バージョンが違えば同じカード番号でも別のカードとして読む", () => {
    const csv = "カード番号,カード名,バージョン\nOP13-118,ルフィ,\nOP13-118,ルフィ,レッドスーパーパラレル\n";
    const { rows } = parseCardsCsv(csv);
    expect(rows.map((r) => r.ok)).toEqual([true, true]);
    if (rows[0].ok && rows[1].ok) {
      expect(rows[0].card.variant).toBe("コミックパラレル");
      expect(rows[1].card.variant).toBe("レッドスーパーパラレル");
    }
  });

  it("空行は無視する", () => {
    const { rows } = parseCardsCsv("カード番号,カード名\n\nOP05-119,ルフィ\n\n");
    expect(rows).toHaveLength(1);
  });
});
