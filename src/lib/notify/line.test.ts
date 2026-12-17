import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyLineSignature } from "./line";
import { buildDealMessage, type DealMessageItem } from "./flex";

describe("Webhook の署名検証", () => {
  const secret = "test-channel-secret";
  const body = '{"events":[{"type":"follow","source":{"type":"user","userId":"U123"}}]}';
  const good = createHmac("sha256", secret).update(body).digest("base64");

  it("正しい署名なら通す", () => expect(verifyLineSignature(body, good, secret)).toBe(true));
  it("本文が1文字でも違えば拒否", () => expect(verifyLineSignature(body + " ", good, secret)).toBe(false));
  it("署名がない・シークレットが違うなら拒否", () => {
    expect(verifyLineSignature(body, null, secret)).toBe(false);
    expect(verifyLineSignature(body, good, "other")).toBe(false);
    expect(verifyLineSignature(body, "not-base64!!", secret)).toBe(false);
  });
});

describe("お得通知のメッセージ", () => {
  const item = (n: number): DealMessageItem => ({
    cardName: `カード${n}`, cardNumber: "OP05-119", variant: "コミックパラレル", site: "eBay", rank: n === 0 ? "great" : "good",
    totalJpy: 70000, marketJpy: 100000, discountPct: 30 - n, listingUrl: "https://www.ebay.com/itm/1",
    appUrl: "https://onepiece-card-watch.vercel.app/cards/x", imageUrl: "https://i.ebayimg.com/x.jpg",
  });

  it("カルーセルは最大12枚・サイズ上限（50KB）以内", () => {
    const m = buildDealMessage(Array.from({ length: 15 }, (_, i) => item(i)));
    expect(m.contents.contents).toHaveLength(12);
    expect(new TextEncoder().encode(JSON.stringify(m.contents)).length).toBeLessThan(50_000);
  });

  it("通知の一覧に出る文（altText）に要点が入る", () => {
    expect(buildDealMessage([item(0)]).altText).toBe("🔥 かなりお得: カード0 実質¥70,000（相場より30%安い）");
    expect(buildDealMessage([item(0), item(1)]).altText).toContain("2件");
  });
});
