import { describe, expect, it } from "vitest";
import { findCardForSales, normalizeCardName } from "./record";

const base = { variant: "コミックパラレル", grading_company: "PSA", grade: "10", search_keywords: [], exclude_keywords: [] };
const cards = [
  { ...base, id: "sanji", card_number: "OP06-119", name: "サンジ SEC-SP (コミパラ) [OP06-119]" },
  { ...base, id: "luffy1", card_number: "OP05-119", name: "モンキー・D・ルフィ SEC-SP (コミパラ) [OP05-119]" },
  { ...base, id: "luffy2", card_number: "OP09-119", name: "モンキー・D・ルフィ SEC-SP (コミパラ) [OP09-119]" },
];
const more = [
  { ...base, id: "ace", card_number: "OP13-119", name: "ポートガス・Ｄ・エース SEC-SP (コミパラ) [OP13-119]" },
  { ...base, id: "ace-red", card_number: "OP13-119", variant: "レッドスーパーパラレル", name: "ポートガス・D・エース" },
  { ...base, id: "mihawk", card_number: "OP14-119", name: "ジュラキュール・ミホーク" },
  { ...base, id: "zoro", card_number: "OP06-118", name: "ロロノア・ゾロ SEC-SP (コミパラ) [OP06-118]" },
];
const rules = { globalExcludeKeywords: [], variantAliases: {}, variantPriority: [] };

describe("販売履歴のカードを決める", () => {
  it("番号が読めればその番号のカード", () => {
    expect(findCardForSales(cards, { card_number: "OP06-119", item_name: null }, rules, "PSA10").card?.id).toBe("sanji");
  });
  it("番号が読めなくても、名前が1枚だけ一致すればそのカード（全角・空白の違いは無視）", () => {
    expect(findCardForSales(cards, { card_number: null, item_name: "サンジ SEC-SP(コミパラ)" }, rules, "PSA10").card?.id).toBe("sanji");
    expect(normalizeCardName("モンキー・Ｄ・ルフィ SEC-SP （コミパラ）")).toBe(normalizeCardName("モンキー・D・ルフィ SEC-SP (コミパラ) [OP05-119]"));
  });
  it("同じ名前が複数あれば決めない", () => {
    const r = findCardForSales(cards, { card_number: null, item_name: "モンキー・D・ルフィ SEC-SP (コミパラ)" }, rules, "PSA10");
    expect(r.card).toBeNull();
    expect(r.reason).toContain("2枚");
  });

  it("「…」で省略された名前でも、前の部分が合うカードを探す", () => {
    const all = [...cards, ...more];
    expect(findCardForSales(all, { card_number: null, item_name: "ポートガス・D・エース SEC-SP (コミパ..." }, rules, "PSA10").card?.id).toBe("ace");
    expect(findCardForSales(all, { card_number: null, item_name: "ジュラキュール・ミホーク SEC-SP (コミ…" }, rules, "PSA10").card?.id).toBe("mihawk");
  });

  it("番号が途中まで（OP06-）なら、名前の候補をその頭で絞る", () => {
    const all = [...cards, ...more];
    expect(findCardForSales(all, { card_number: "OP06-", item_name: "サンジ SEC-SP (コミ…" }, rules, "PSA10").card?.id).toBe("sanji");
    const r = findCardForSales(all, { card_number: "OP05-", item_name: "モンキー・D・ルフィ SEC-SP (コ…" }, rules, "PSA10");
    expect(r.card?.id).toBe("luffy1");
  });
});
