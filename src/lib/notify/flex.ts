/** LINE に送るお得通知（Flex Message のカルーセル。1通にまとめる） */

export type DealMessageItem = {
  cardName: string;
  cardNumber: string;
  variant: string;
  site: string; // 表示名（eBay / メルカリ / スニダン）
  rank: "good" | "great";
  totalJpy: number;
  marketJpy: number;
  discountPct: number;
  listingUrl: string;
  appUrl: string; // アプリのカード詳細
  imageUrl: string | null;
};

const yen = (v: number) => `¥${Math.round(v).toLocaleString("ja-JP")}`;
const RANK_LABEL = { good: "お得", great: "🔥 かなりお得" } as const;
const RANK_COLOR = { good: "#C2410C", great: "#DC2626" } as const;

function bubble(i: DealMessageItem) {
  return {
    type: "bubble",
    size: "kilo",
    ...(i.imageUrl?.startsWith("https://")
      ? { hero: { type: "image", url: i.imageUrl, size: "full", aspectRatio: "3:4", aspectMode: "fit", backgroundColor: "#F4F4F5" } }
      : {}),
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        {
          type: "text",
          text: `${RANK_LABEL[i.rank]} −${Math.floor(i.discountPct)}%`,
          color: RANK_COLOR[i.rank],
          weight: "bold",
          size: "sm",
        },
        { type: "text", text: i.cardName || i.cardNumber, weight: "bold", size: "md", wrap: true, maxLines: 2 },
        { type: "text", text: `${i.cardNumber}・${i.variant}・PSA10`, size: "xs", color: "#71717A", wrap: true },
        {
          type: "box",
          layout: "baseline",
          spacing: "sm",
          contents: [
            { type: "text", text: "実質", size: "xs", color: "#71717A", flex: 0 },
            { type: "text", text: yen(i.totalJpy), size: "xl", weight: "bold", flex: 0 },
          ],
        },
        {
          type: "text",
          text: `相場 ${yen(i.marketJpy)}（${yen(i.marketJpy - i.totalJpy)} 安い）・${i.site}`,
          size: "xs",
          color: "#71717A",
          wrap: true,
        },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        { type: "button", style: "primary", height: "sm", action: { type: "uri", label: `${i.site}で見る`, uri: i.listingUrl } },
        { type: "button", style: "secondary", height: "sm", action: { type: "uri", label: "アプリで詳細", uri: i.appUrl } },
      ],
    },
  };
}

/** お得通知のメッセージ（カルーセルは最大12枚） */
export function buildDealMessage(items: DealMessageItem[]) {
  const shown = items.slice(0, 12);
  const top = shown[0];
  const altText =
    shown.length === 1
      ? `${RANK_LABEL[top.rank]}: ${top.cardName || top.cardNumber} 実質${yen(top.totalJpy)}（相場より${Math.floor(top.discountPct)}%安い）`
      : `お得な出品が${shown.length}件あります（最大 −${Math.floor(top.discountPct)}%）`;
  return {
    type: "flex",
    altText: altText.slice(0, 400),
    contents: { type: "carousel", contents: shown.map(bubble) },
  };
}

/** 取得エラーなどの知らせ（文字だけ） */
export function buildAlertMessage(text: string) {
  return { type: "text", text: `⚠️ ワンピカード相場ウォッチ\n${text}`.slice(0, 5000) };
}
