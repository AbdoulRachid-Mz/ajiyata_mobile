const LOOKALIKES: Record<string, string> = {
  O: "0",
  o: "0",
  I: "1",
  l: "1",
  "|": "1",
  S: "5",
  s: "5",
  B: "8",
};

/** Digits, separators and look-alike letters only, with at least one real digit. */
const NUMERIC_TOKEN = /(?<![\p{L}\d])(?=[\dOoIlSsB|.,]*\d)[\dOoIlSsB|][\dOoIlSsB|.,]*(?![\p{L}])/gu;

/** Repairs digits read as letters ("1 5OO" -> "1 500") without touching words. */
export function normalizeOcrText(text: string): string {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) =>
      line
        .replace(/[\t \u00A0\u202F]+/g, " ")
        .replace(NUMERIC_TOKEN, (token) =>
          token.replace(/[OoIlSsB|]/g, (letter) => LOOKALIKES[letter])
        )
        .trim()
    )
    .filter(Boolean)
    .join("\n");
}
