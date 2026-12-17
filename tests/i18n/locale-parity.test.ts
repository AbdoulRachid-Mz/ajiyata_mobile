import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const LANGS = ["fr", "en", "ar", "ha", "zrm"] as const;

/** Keys allowed to be intentionally empty (Arabic plural suffix is a no-op). */
const EMPTY_ALLOWLIST = new Set(["export.items_plural_suffix"]);

type FlatMap = Record<string, unknown>;

function flatten(value: unknown, prefix = "", out: FlatMap = {}): FlatMap {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out[prefix] = value;
  }
  return out;
}

function loadLocale(lang: string): FlatMap {
  const path = join(process.cwd(), "src", "locales", lang, "translation.json");
  return flatten(JSON.parse(readFileSync(path, "utf8")));
}

function interpolationVars(value: unknown): string[] {
  return [...String(value ?? "").matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
}

test("locale parity: every locale defines every key", () => {
  const maps = Object.fromEntries(LANGS.map((l) => [l, loadLocale(l)]));
  const union = new Set<string>();
  for (const lang of LANGS) Object.keys(maps[lang]).forEach((k) => union.add(k));

  for (const lang of LANGS) {
    const missing = [...union].filter((k) => !(k in maps[lang]));
    assert.deepEqual(missing, [], `${lang} is missing keys: ${missing.join(", ")}`);
  }
});

test("locale parity: no empty translation values (except allowlist)", () => {
  for (const lang of LANGS) {
    const map = loadLocale(lang);
    const empty = Object.entries(map)
      .filter(([k, v]) => typeof v === "string" && v.trim() === "" && !EMPTY_ALLOWLIST.has(k))
      .map(([k]) => k);
    assert.deepEqual(empty, [], `${lang} has empty values: ${empty.join(", ")}`);
  }
});

test("locale parity: interpolation variables match across locales", () => {
  const maps = Object.fromEntries(LANGS.map((l) => [l, loadLocale(l)]));
  const mismatches: string[] = [];

  for (const key of Object.keys(maps.fr)) {
    const reference = interpolationVars(maps.fr[key]).join(",");
    for (const lang of LANGS) {
      if (interpolationVars(maps[lang][key]).join(",") !== reference) {
        mismatches.push(`${key} (${lang})`);
      }
    }
  }
  assert.deepEqual(mismatches, [], `interpolation mismatches: ${mismatches.join(", ")}`);
});
