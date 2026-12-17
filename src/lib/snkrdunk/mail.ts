/**
 * スニダン（SNKRDUNK）から Gmail に届く「お気に入りの商品が出品・値下げされました」メールを読む。
 * スニダンのサイトにはアクセスしない（利用規約でスクレイピング等が禁止のため）。メールに書かれた情報だけを使う。
 */

export type SnkrdunkMail = {
  kind: "listed" | "price_down";
  /** 商品名＋状態（例: 「エドワード・ニューゲート SR-SP (コミパラ) [OP17-005] PSA10」）。カードの照合に使う */
  title: string;
  itemName: string;
  condition: string | null;
  priceJpy: number;
  url: string;
  /** URL の最後の数字（出品ごとの番号） */
  externalId: string;
};

const yen = (s: string) => Number(s.replace(/[,，\s]/g, ""));

export function parseSnkrdunkMail(subject: string, body: string): SnkrdunkMail | null {
  const text = body.replace(/\r\n/g, "\n");
  const kind = /が出品されました/.test(subject) ? "listed" : /が値下げされました/.test(subject) ? "price_down" : null;
  if (!kind) return null; // 自分の出品の最安値更新などは対象外

  const info = text.split("■ 商品情報")[1];
  if (!info) return null;
  const lines = info.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("・"));
  const itemName = lines[0]?.replace(/^・\s*/, "").trim();
  if (!itemName) return null;

  const condition = /・状態[:：]\s*(.+)/.exec(info)?.[1]?.trim() ?? null;
  // 出品: 「商品金額: 137,000円」／値下げ: 「商品金額：54000 ⇒ 50000円」（後ろの金額が今の値段）
  const priceLine = /・商品金額[:：]\s*([^\n]+)/.exec(info)?.[1] ?? "";
  const nums = [...priceLine.matchAll(/([\d,，]+)\s*(?=円|⇒|→|$)/g)].map((m) => yen(m[1])).filter((n) => n > 0);
  const priceJpy = nums.at(-1);
  const url = /・URL[:：]\s*(https:\/\/snkrdunk\.com\/\S+)/.exec(info)?.[1];
  if (!priceJpy || !url) return null;
  const externalId = /(\d+)\/?(?:\?.*)?$/.exec(url)?.[1];
  if (!externalId) return null;

  return { kind, title: [itemName, condition].filter(Boolean).join(" "), itemName, condition, priceJpy, url, externalId };
}

/** スニダンの表示名（例「ウタ SEC-SP (コミパラ) [EB03-061]」）。後ろの「(ブースターパック「…」)」は外す */
export function snkrdunkDisplayName(itemName: string): string {
  const m = /^(.*\[[A-Z]+\d*-\d{3}\])/.exec(itemName.trim());
  return (m ? m[1] : itemName).trim();
}
