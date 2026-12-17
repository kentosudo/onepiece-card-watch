import { describe, expect, it } from "vitest";
import { containsKeyword, hasCardNumber, hasGrade, matchTitle, type MatchCard, type MatchRules } from "./title";

const rules: MatchRules = {
  globalExcludeKeywords: ["PSA9", "PSA 9", "BGS", "未鑑定", "まとめ", "lot", "proxy", "English", "EN"],
  variantAliases: {
    コミックパラレル: ["コミパラ", "コミックパラレル", "漫画背景", "manga"],
    レッドスーパーパラレル: ["レッド", "red"],
  },
  variantPriority: ["レッドスーパーパラレル", "コミックパラレル"],
};

const card = (over: Partial<MatchCard> = {}): MatchCard => ({
  id: "c1",
  card_number: "OP05-119",
  variant: "コミックパラレル",
  grading_company: "PSA",
  grade: "10",
  search_keywords: [],
  exclude_keywords: [],
  ...over,
});

describe("hasCardNumber", () => {
  it("書き方の揺れを同じとみなす", () => {
    expect(hasCardNumber("PSA10 OP05-119 Luffy", "OP05-119")).toBe(true);
    expect(hasCardNumber("op05 119 luffy", "OP05-119")).toBe(true);
    expect(hasCardNumber("ＯＰ０５－１１９ ルフィ", "OP05-119")).toBe(true);
    expect(hasCardNumber("OP05119", "OP05-119")).toBe(true);
  });
  it("別の番号は一致しない", () => {
    expect(hasCardNumber("OP05-1190", "OP05-119")).toBe(false);
    expect(hasCardNumber("OP05-118", "OP05-119")).toBe(false);
    expect(hasCardNumber("TOP05-119", "OP05-119")).toBe(false);
  });
});

describe("hasGrade", () => {
  it("PSA10 の書き方の揺れ", () => {
    expect(hasGrade("PSA10", "PSA", "10")).toBe(true);
    expect(hasGrade("psa 10 gem mint", "PSA", "10")).toBe(true);
    expect(hasGrade("PSA-10", "PSA", "10")).toBe(true);
    expect(hasGrade("ＰＳＡ１０", "PSA", "10")).toBe(true);
  });
  it("別のグレードは不可", () => {
    expect(hasGrade("PSA 9", "PSA", "10")).toBe(false);
    expect(hasGrade("PSA 100", "PSA", "10")).toBe(false);
    expect(hasGrade("PSA 10.5", "PSA", "10")).toBe(false);
    expect(hasGrade("BGS 10", "PSA", "10")).toBe(false);
  });
});

describe("containsKeyword", () => {
  it("短い英語は単語として一致したときだけ", () => {
    expect(containsKeyword("Luffy EN version", "EN")).toBe(true);
    expect(containsKeyword("Japanese Luffy", "EN")).toBe(false);
    expect(containsKeyword("Golden ticket", "EN")).toBe(false);
  });
  it("日本語は含まれていれば一致", () => {
    expect(containsKeyword("ルフィ 未鑑定品", "未鑑定")).toBe(true);
  });
});

describe("matchTitle", () => {
  it("番号・PSA10・コミパラの言い換えがそろえば一致", () => {
    expect(matchTitle("PSA10 ルフィ OP05-119 コミパラ", [card()], rules)).toEqual({ matched: true, cardId: "c1" });
    expect(matchTitle("PSA 10 One Piece OP05-119 Luffy Manga Japanese", [card()], rules)).toEqual({
      matched: true,
      cardId: "c1",
    });
  });

  it("コミパラの言葉がなければ不一致（通常版・パラレル版を拾わない）", () => {
    const r = matchTitle("PSA10 OP05-119 Luffy SEC Japanese", [card()], rules);
    expect(r).toMatchObject({ matched: false, reason: expect.stringContaining("バージョン") });
  });

  it("カード個別の検索キーワードでも一致できる", () => {
    const r = matchTitle("PSA10 OP05-119 ギア5 ニカ", [card({ search_keywords: ["ニカ"] })], rules);
    expect(r).toEqual({ matched: true, cardId: "c1" });
  });

  it("PSA10 でなければ不一致", () => {
    expect(matchTitle("PSA9 OP05-119 manga", [card()], rules)).toMatchObject({ matched: false });
    expect(matchTitle("OP05-119 manga raw", [card()], rules)).toMatchObject({
      matched: false,
      reason: "鑑定グレードが違う・ない",
    });
  });

  it("全体の除外キーワード・カード個別の除外キーワード", () => {
    expect(matchTitle("PSA10 OP05-119 manga English", [card()], rules)).toMatchObject({
      matched: false,
      reason: expect.stringContaining("English"),
    });
    expect(matchTitle("PSA10 OP05-119 manga lot of 3", [card()], rules)).toMatchObject({ matched: false });
    expect(
      matchTitle("PSA10 OP05-119 manga 傷あり", [card({ exclude_keywords: ["傷あり"] })], rules),
    ).toMatchObject({ matched: false });
  });

  it("通常コミパラとレッドを見分ける", () => {
    const normal = card({ id: "n", card_number: "OP13-118" });
    const red = card({ id: "r", card_number: "OP13-118", variant: "レッドスーパーパラレル" });
    expect(matchTitle("PSA10 OP13-118 Luffy Red Manga", [normal, red], rules)).toEqual({ matched: true, cardId: "r" });
    expect(matchTitle("PSA10 OP13-118 Luffy Manga", [normal, red], rules)).toEqual({ matched: true, cardId: "n" });
    expect(matchTitle("PSA10 OP13-118 ルフィ コミパラ", [normal, red], rules)).toEqual({ matched: true, cardId: "n" });
  });
});
