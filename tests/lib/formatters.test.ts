import test from "node:test";
import assert from "node:assert/strict";
import i18next from "i18next";
import { formatCurrency } from "@/lib/formatters/currency";
import { formatDate, formatRelativeToNow } from "@/lib/formatters/date";

const plain = (text: string) => text.replace(/[\u00A0\u202F]/g, " ");
const use = (lng: string) => i18next.init({ lng, resources: {} });

test("amounts keep their cents and follow the app language", async () => {
  await use("fr");
  assert.equal(plain(formatCurrency(48.6, "EUR")), "48,60 €");
  assert.equal(plain(formatCurrency(50, "EUR")), "50 €");
  assert.match(plain(formatCurrency(1500.4, "XOF")), /^1 500 F/);
  await use("en");
  assert.equal(formatCurrency(1234.5, "USD"), "$1,234.50");
  assert.equal(formatCurrency(-0.001, "USD"), "$0");
  assert.match(formatCurrency(Number.NaN, "bad"), /0/);
  await use("ar");
  assert.match(formatCurrency(1500, "XOF"), /1.500/, "Latin digits");
});

test("dates follow the app language", async () => {
  const day = new Date(2026, 2, 9, 12);
  await use("fr");
  assert.equal(formatDate(day, "long"), "9 mars 2026");
  assert.equal(formatDate(day, "full"), "lundi 9 mars 2026");
  await use("zrm");
  assert.equal(formatDate(day, "long"), "9 mars 2026");
  await use("en");
  assert.equal(formatDate(day, "long"), "March 9, 2026");
  assert.equal(formatDate("nope"), "");
  assert.match(formatRelativeToNow(new Date(Date.now() - 5 * 60_000)), /5 minutes ago/);
});
