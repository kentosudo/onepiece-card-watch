/**
 * 出品タイトルが「どのカード（バージョン）の、どの鑑定品か」を判定する。
 * 条件（PSA10・コミパラの言い換え・除外する言葉）はすべて引数で受け取り、ここには直書きしない。
 */

export type MatchCard = {
  id: string;
  card_number: string;
  variant: string;
  grading_company: string;
  grade: string;
  search_keywords: string[];
  exclude_keywords: string[];
};

export type MatchRules = {
  /** どのカードでも、この言葉が入っていたら対象外（例: PSA9, BGS, まとめ） */
  globalExcludeKeywords: string[];
  /** バージョンごとの言い換え（例: コミックパラレル → コミパラ, manga） */
  variantAliases: Record<string, string[]>;
  /**
   * 判定が引き分けたときに優先するバージョンの順（先頭ほど優先）。
   * 例: レッドの出品は「manga」も書かれがちなので、レッドを通常コミパラより先にする
   */
  variantPriority?: string[];
};

export type MatchResult =
  | { matched: true; cardId: string }
  | { matched: false; reason: string };

/** 比べやすい形にそろえる（全角→半角、小文字、空白をまとめる） */
export function normalizeText(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/[\s　]+/g, " ").trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** カード番号がタイトルに入っているか。「OP05-119」「OP05 119」「op05119」も同じとみなす */
export function hasCardNumber(title: string, cardNumber: string): boolean {
  const m = /^([A-Z]+)(\d*)-(\d{3})$/.exec(cardNumber.toUpperCase());
  if (!m) return normalizeText(title).includes(normalizeText(cardNumber));
  const [, letters, digits, num] = m;
  const re = new RegExp(`(^|[^a-z0-9])${letters.toLowerCase()}-?${digits}[\\s\\-_]?${num}(?!\\d)`);
  return re.test(normalizeText(title));
}

/** 鑑定会社とグレードがタイトルに入っているか（例: PSA10 / PSA 10 / PSA-10。PSA 100 や PSA 9 は不可） */
export function hasGrade(title: string, company: string, grade: string): boolean {
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(company.toLowerCase())}\\s*-?\\s*${escapeRegExp(grade)}(?![\\d.])`);
  return re.test(normalizeText(title));
}

/** 言葉がタイトルに入っているか。英字だけの短い言葉（en, lot など）は単語として一致したときだけ */
export function containsKeyword(title: string, keyword: string): boolean {
  const t = normalizeText(title);
  const k = normalizeText(keyword);
  if (!k) return false;
  if (/^[a-z0-9 ]+$/.test(k)) {
    return new RegExp(`(^|[^a-z0-9])${escapeRegExp(k)}($|[^a-z0-9])`).test(t);
  }
  return t.includes(k);
}

function aliasesOf(card: MatchCard, rules: MatchRules): string[] {
  return [...(rules.variantAliases[card.variant] ?? [card.variant]), ...card.search_keywords];
}

/**
 * タイトルを、同じカード番号で登録されているカード（バージョン違いを含む）のどれに当たるか判定する。
 * - カード番号・鑑定会社とグレードが入っていること
 * - 除外キーワード（全体・カード個別）が入っていないこと
 * - バージョンの言い換えのどれかが入っていること
 * - 複数のバージョンに当てはまるときは、そのバージョンにしかない言い換えが多いほうを選ぶ
 *   （例: 「manga」は通常コミパラにもレッドにも当てはまるが、「red」があればレッドを選ぶ）
 */
export function matchTitle(title: string, candidates: MatchCard[], rules: MatchRules): MatchResult {
  if (candidates.length === 0) return { matched: false, reason: "候補のカードがありません" };
  const cardNumber = candidates[0].card_number;
  if (!hasCardNumber(title, cardNumber)) return { matched: false, reason: "カード番号がない" };

  for (const kw of rules.globalExcludeKeywords) {
    if (containsKeyword(title, kw)) return { matched: false, reason: `除外キーワード「${kw}」` };
  }

  const scored = candidates
    .filter((c) => hasGrade(title, c.grading_company, c.grade))
    .filter((c) => !c.exclude_keywords.some((kw) => containsKeyword(title, kw)))
    .map((c) => {
      const own = aliasesOf(c, rules);
      const others = new Set(
        candidates.filter((o) => o.id !== c.id).flatMap((o) => aliasesOf(o, rules).map(normalizeText)),
      );
      const hits = own.filter((a) => containsKeyword(title, a));
      const exclusiveHits = hits.filter((a) => !others.has(normalizeText(a)));
      return { card: c, hits: hits.length, exclusive: exclusiveHits.length };
    })
    .filter((s) => s.hits > 0);

  if (scored.length === 0) {
    const graded = candidates.some((c) => hasGrade(title, c.grading_company, c.grade));
    return { matched: false, reason: graded ? "バージョン（コミパラ等）の言葉がない" : "鑑定グレードが違う・ない" };
  }

  const rank = (v: string) => {
    const i = (rules.variantPriority ?? []).indexOf(v);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  // 先に「そのバージョンにしかない言葉」が入っているかで絞り、次に優先順、最後に一致した言葉の数で決める
  const withExclusive = scored.some((s) => s.exclusive > 0) ? scored.filter((s) => s.exclusive > 0) : scored;
  withExclusive.sort((a, b) => rank(a.card.variant) - rank(b.card.variant) || b.exclusive - a.exclusive || b.hits - a.hits);
  const [first, second] = withExclusive;
  if (
    second &&
    rank(first.card.variant) === rank(second.card.variant) &&
    first.exclusive === second.exclusive &&
    first.hits === second.hits
  ) {
    return { matched: false, reason: "どのバージョンか判断できない" };
  }
  return { matched: true, cardId: first.card.id };
}
