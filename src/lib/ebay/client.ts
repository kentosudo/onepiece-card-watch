/**
 * eBay Browse API とのやり取り（公式仕様: developer.ebay.com の browse_api.json で確認 2026-12-18）
 * - 認証: Client Credentials（アプリのキーだけで取るトークン）scope = https://api.ebay.com/oauth/api_scope
 * - 検索: GET /buy/browse/v1/item_summary/search（1回最大200件、合計最大10,000件）
 * - 詳細: GET /buy/browse/v1/item/{item_id}（輸入関税 importCharges は詳細の shippingOptions にだけある）
 */

const API_BASE = "https://api.ebay.com";
const TOKEN_URL = `${API_BASE}/identity/v1/oauth2/token`;
const SCOPE = "https://api.ebay.com/oauth/api_scope";

export class EbayError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: string,
  ) {
    super(message);
  }
}

type Money = { value: string; currency: string };

export type EbayShippingOption = {
  shippingCost?: Money;
  shippingCostType?: string;
  importCharges?: Money;
  type?: string;
};

export type EbayItemSummary = {
  itemId: string;
  legacyItemId?: string;
  title: string;
  price?: Money;
  image?: { imageUrl: string };
  itemWebUrl: string;
  buyingOptions?: string[];
  shippingOptions?: EbayShippingOption[];
  itemLocation?: { country?: string };
  seller?: { username?: string };
  itemCreationDate?: string;
};

export type EbayItem = EbayItemSummary & {
  estimatedAvailabilities?: { estimatedAvailabilityStatus?: string }[];
};

export type EbaySearchPage = {
  total: number;
  next?: string;
  itemSummaries?: EbayItemSummary[];
};

export type EbayClientOptions = {
  clientId: string;
  clientSecret: string;
  marketplace: string; // 例: EBAY_US
  deliveryCountry: string; // 例: JP（送料を日本向けで出してもらう）
  /** 1回の呼び出しごとの待ち時間（ミリ秒） */
  delayMs?: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class EbayClient {
  private token: { value: string; expiresAt: number } | null = null;
  /** この実行で使った API の回数（トークン取得を含む） */
  calls = 0;

  constructor(private readonly opts: EbayClientOptions) {}

  private async getToken(): Promise<string> {
    if (this.token && Date.now() < this.token.expiresAt - 60_000) return this.token.value;
    const basic = Buffer.from(`${this.opts.clientId}:${this.opts.clientSecret}`).toString("base64");
    this.calls++;
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: SCOPE }),
    });
    const text = await res.text();
    if (!res.ok) throw new EbayError(`eBay の認証に失敗しました（${res.status}）`, res.status, text);
    const json = JSON.parse(text) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  private async get<T>(path: string, params?: URLSearchParams): Promise<{ status: number; data: T | null }> {
    const token = await this.getToken();
    if (this.opts.delayMs) await sleep(this.opts.delayMs);
    this.calls++;
    const url = `${API_BASE}${path}${params ? `?${params}` : ""}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-EBAY-C-MARKETPLACE-ID": this.opts.marketplace,
        // 送料・輸入関税を「日本に届ける場合」で計算してもらう
        "X-EBAY-C-ENDUSERCTX": `contextualLocation=${encodeURIComponent(`country=${this.opts.deliveryCountry}`)}`,
        "Accept-Language": "en-US",
      },
    });
    if (res.status === 404) return { status: 404, data: null };
    const text = await res.text();
    if (!res.ok) throw new EbayError(`eBay API エラー（${res.status}）`, res.status, text.slice(0, 500));
    return { status: res.status, data: JSON.parse(text) as T };
  }

  /** キーワード検索（日本へ発送可・指定の購入方法のみ） */
  async search(q: string, o: { buyingOptions: string[]; limit: number; offset: number }): Promise<EbaySearchPage> {
    const filter = [`buyingOptions:{${o.buyingOptions.join("|")}}`, `deliveryCountry:${this.opts.deliveryCountry}`].join(",");
    const params = new URLSearchParams({ q, filter, limit: String(o.limit), offset: String(o.offset) });
    const { data } = await this.get<EbaySearchPage>("/buy/browse/v1/item_summary/search", params);
    return data ?? { total: 0 };
  }

  /** 1件の詳細（見つからなければ null） */
  async getItem(itemId: string): Promise<EbayItem | null> {
    const { data } = await this.get<EbayItem>(`/buy/browse/v1/item/${encodeURIComponent(itemId)}`);
    return data;
  }
}
