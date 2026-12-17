import { loadPortfolio } from "@/lib/portfolio/queries";
import { SELL_SITE_LABELS, toCsv } from "@/lib/portfolio/calc";
import { toJstDate } from "@/lib/pricing/market";

/** ポートフォリオを CSV で書き出す（ログインしている本人の分だけ。RLS で守られる） */
export async function GET() {
  const p = await loadPortfolio();
  const header = [
    "状態", "カード番号", "カード名", "バージョン", "枚数", "取得額(1枚)", "取得額(合計)", "買った日", "買った場所", "PSA鑑定番号",
    "相場(1枚)", "評価額", "手取り見込み", "売値(1枚)", "手数料(1枚)", "売った日", "売った場所", "損益", "損益率(%)", "メモ",
  ];
  const rows = p.rows.map(({ holding: h, valuation: v, marketJpy }) => [
    h.status === "sold" ? "売却済み" : "所有中",
    h.card.card_number,
    h.card.name,
    h.card.variant,
    h.quantity,
    h.purchase_price_jpy,
    v.costJpy,
    h.purchase_date,
    h.purchase_site ? SELL_SITE_LABELS[h.purchase_site] : null,
    h.cert_number,
    h.status === "sold" ? null : marketJpy,
    v.valueJpy,
    v.netJpy,
    h.sold_price_jpy,
    h.sold_fees_jpy,
    h.sold_date,
    h.sold_site ? SELL_SITE_LABELS[h.sold_site] : null,
    v.pnlJpy,
    v.pnlPct === null ? null : v.pnlPct.toFixed(1),
    h.memo,
  ]);
  const filename = `portfolio_${toJstDate(new Date())}.csv`;
  return new Response(toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
