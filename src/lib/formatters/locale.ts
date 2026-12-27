import i18next from "i18next";

/**
 * Intl locale of each app language. Arabic keeps Latin digits, like the keypad
 * and the amounts typed by the user; Zarma has no Intl data and uses French.
 */
const INTL_LOCALES: Record<string, string> = {
  fr: "fr-FR",
  en: "en-US",
  ar: "ar-u-nu-latn",
  ha: "ha-NG",
  zrm: "fr-FR",
};

export function intlLocale(language: string | null | undefined = i18next.language): string {
  return INTL_LOCALES[(language ?? "fr").split(/[-_]/)[0].toLowerCase()] ?? "fr-FR";
}
