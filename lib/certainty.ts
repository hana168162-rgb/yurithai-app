/**
 * 「確定している情報だけを表示する」ためのフィルター。
 *
 * YuriThai の方針: 未発表・未確認・未定・続報待ちなどの情報は、
 * 「未発表です」と書くのではなく、そもそも表示しない。
 * データに紛れ込んでも画面に出ないよう、表示直前にこのフィルターを通す。
 */

/** 「まだ分からない」ことを表す語（日付・キャスト・あらすじ・備考すべてで除外） */
const UNCERTAIN_RE =
  /未発表|未確認|未定|未確定|未記載|続報|TBA|TBD|確認中|準備中|発表待ち|発表されていません|決まっていません/i;

/** 推測を表す語（制作・放送情報の項目でのみ除外。あらすじの「〜かもしれない」等は物語の表現なので対象外） */
const SPECULATION_RE = /想定|見込み|噂|とみられ|可能性/;

/** ファン・メディアアカウント（内部リード）を公開面に出さないためのパターン */
const LEAD_SOURCE_RE = /sawadee\s*gl|sawadeegl|lesbocine|thaiupdate/i;

export function isUncertain(text: string | null | undefined): boolean {
  return !!text && UNCERTAIN_RE.test(text);
}

/** 公開予定日などの値。不確定な表現なら null を返す */
export function knownOrNull(text: string | null | undefined): string | null {
  if (!text) return null;
  return isUncertain(text) ? null : text;
}

/**
 * "/" 区切りの制作・放送情報から、不確定な項目とファンアカウント由来の項目を除く。
 */
export function cleanNote(note: string | null | undefined): string {
  if (!note) return "";
  return note
    .split("/")
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length > 0 && !isUncertain(s) && !SPECULATION_RE.test(s) && !LEAD_SOURCE_RE.test(s),
    )
    .join(" / ");
}

/**
 * あらすじ等の文章から、不確定な内容を含む文だけを取り除く。
 * 文の区切りは「。」「！」「？」と改行。
 */
export function cleanSentences(text: string | null | undefined): string {
  if (!text) return "";
  const parts = text.split(/(?<=[。！？!?\n])/);
  return parts
    .filter((s) => !isUncertain(s))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
