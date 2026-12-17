import { describe, expect, it } from "vitest";
import { findCardForSales, normalizeCardName } from "./record";

const base = { variant: "コミックパラレル", grading_company: "PSA", grade: "10", search_keywords: [], exclude_keywords: [] };
const cards = [
  { ...base, id: "sanji", card_number: "OP06-119", name: "サンジ SEC-SP (コミパラ) [OP06-119]" },
  { ...base, id: "luffy1", card_number: "OP05-119", name: "モンキー・D・ルフィ SEC-SP (コミパラ) [OP05-119]" },
  { ...base, id: "luffy2", card_number: "OP09-119", name: "モンキー・D・ルフィ SEC-SP (コミパラ) [OP09-119]" },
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
});
