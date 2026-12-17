import { describe, expect, it } from "vitest";
import { parseSnkrdunkMail, snkrdunkDisplayName } from "./mail";

const listedBody = `NoName様

スニーカーダンクのご利用ありがとうございます。
お気に入りのエドワード・ニューゲート SR-SP (コミパラ) [OP17-005](ブースターパック「世界最強の戦士」)が出品されました

■ 商品情報
・エドワード・ニューゲート SR-SP (コミパラ) [OP17-005](ブースターパック「世界最強の戦士」)
・状態: PSA10
・商品金額: 137,000円
・URL: https://snkrdunk.com/apparels/871065/used/54918422
・0名がお気に入り登録中

アプリを起動する
https://snkrdunk.onelink.me/nLVt/c43bmvoa`;

describe("スニダンのお知らせメール", () => {
  it("出品メールから金額・状態・URL・出品番号を読む", () => {
    const m = parseSnkrdunkMail("【137,000円】お気に入りのエドワード・ニューゲート SR-SP (コミパラ) [OP17-005]が出品されました", listedBody);
    expect(m).toMatchObject({
      kind: "listed",
      condition: "PSA10",
      priceJpy: 137000,
      url: "https://snkrdunk.com/apparels/871065/used/54918422",
      externalId: "54918422",
    });
    expect(m?.title).toContain("[OP17-005]");
    expect(m?.title).toContain("PSA10");
  });

  it("値下げメールは後ろの金額（今の値段）を使う", () => {
    const body = `■ 商品情報
・ウタ SEC-SP (コミパラ) [EB03-061]
・状態: PSA10
・商品金額：154000 ⇒ 140000円
・URL：https://snkrdunk.com/apparels/1/used/999`;
    expect(parseSnkrdunkMail("【154,000⇒140,000円】お気に入りのウタが値下げされました", body)).toMatchObject({ kind: "price_down", priceJpy: 140000, externalId: "999" });
  });

  it("自分の出品の最安値更新など、ほかのメールは読まない", () => {
    expect(parseSnkrdunkMail("【SNKRDUNK】あなたが出品している商品の最安値が¥99,000に更新されました。", "■ 商品情報\n・x\n・現在の最安値出品：¥99000")).toBeNull();
  });

  it("表示名は「…[番号]」までにする", () => {
    expect(snkrdunkDisplayName("ウタ SEC-SP (コミパラ) [EB03-061](エクストラブースター「ワンピース ヒロインズエディション」)")).toBe("ウタ SEC-SP (コミパラ) [EB03-061]");
    expect(snkrdunkDisplayName("ロロノア・ゾロ L [OP01-001] (週刊少年ジャンプ)")).toBe("ロロノア・ゾロ L [OP01-001]");
  });
});
