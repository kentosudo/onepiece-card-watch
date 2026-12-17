import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * LINE Messaging API（公式: https://developers.line.biz/en/reference/messaging-api/ ）
 * - プッシュ: POST /v2/bot/message/push（無料プランの月200通に数える）
 * - 応答:     POST /v2/bot/message/reply（数えない）
 */
const API = "https://api.line.me/v2/bot/message";

/** Webhook の署名を確かめる。本文（加工前の文字列）をチャネルシークレットで HMAC-SHA256 → Base64 */
export function verifyLineSignature(rawBody: string, signature: string | null, channelSecret: string): boolean {
  if (!signature || !channelSecret) return false;
  const expected = createHmac("sha256", channelSecret).update(rawBody).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export class LineError extends Error {
  constructor(
    public status: number,
    public body: string,
  ) {
    super(`LINE の送信に失敗しました（HTTP ${status}）`);
  }
}

async function post(path: string, token: string, body: unknown, retryKey?: string) {
  const res = await fetch(`${API}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(retryKey ? { "X-Line-Retry-Key": retryKey } : {}),
    },
    body: JSON.stringify(body),
  });
  // 409 = 同じ再送キーで受け付け済み（二重送信にはならない）
  if (!res.ok && res.status !== 409) throw new LineError(res.status, (await res.text()).slice(0, 500));
}

/** プッシュ送信（1回に最大5メッセージ） */
export async function pushLine(token: string, to: string, messages: unknown[]): Promise<void> {
  await post("push", token, { to, messages: messages.slice(0, 5) }, randomUUID());
}

/** 応答（Webhook の replyToken を使う。通数に数えない） */
export async function replyLine(token: string, replyToken: string, messages: unknown[]): Promise<void> {
  await post("reply", token, { replyToken, messages: messages.slice(0, 5) });
}
