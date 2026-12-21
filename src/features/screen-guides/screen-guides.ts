// Pure registry for first-visit screen guides.
// IDs must be stable (persisted). Text lives in i18n: screen_guides.<id>.*
export type ScreenGuideId =
  | "dashboard"
  | "transactions"
  | "transaction_create"
  | "transaction_edit"
  | "transaction_details"
  | "transfers"
  | "transfer_create"
  | "budgets"
  | "budget_create"
  | "budget_edit"
  | "goals"
  | "saving_goal_create"
  | "saving_goal_edit"
  | "accounts"
  | "categories"
  | "stats"
  | "settings"
  | "restore_points"
  | "currency_converter"
  | "calculator"
  | "receipt_scanner"
  | "export_data"
  | "about"
  | "profile_config";

export interface ScreenGuideDefinition {
  id: ScreenGuideId;
  /** i18n key under screen_guides.<id> */
  i18nKey: string;
}

export const SCREEN_GUIDES: Record<ScreenGuideId, ScreenGuideDefinition> = {
  dashboard: { id: "dashboard", i18nKey: "screen_guides.dashboard" },
  transactions: { id: "transactions", i18nKey: "screen_guides.transactions" },
  transaction_create: { id: "transaction_create", i18nKey: "screen_guides.transaction_create" },
  transaction_edit: { id: "transaction_edit", i18nKey: "screen_guides.transaction_edit" },
  transaction_details: { id: "transaction_details", i18nKey: "screen_guides.transaction_details" },
  transfers: { id: "transfers", i18nKey: "screen_guides.transfers" },
  transfer_create: { id: "transfer_create", i18nKey: "screen_guides.transfer_create" },
  budgets: { id: "budgets", i18nKey: "screen_guides.budgets" },
  budget_create: { id: "budget_create", i18nKey: "screen_guides.budget_create" },
  budget_edit: { id: "budget_edit", i18nKey: "screen_guides.budget_edit" },
  goals: { id: "goals", i18nKey: "screen_guides.goals" },
  saving_goal_create: { id: "saving_goal_create", i18nKey: "screen_guides.saving_goal_create" },
  saving_goal_edit: { id: "saving_goal_edit", i18nKey: "screen_guides.saving_goal_edit" },
  accounts: { id: "accounts", i18nKey: "screen_guides.accounts" },
  categories: { id: "categories", i18nKey: "screen_guides.categories" },
  stats: { id: "stats", i18nKey: "screen_guides.stats" },
  settings: { id: "settings", i18nKey: "screen_guides.settings" },
  restore_points: { id: "restore_points", i18nKey: "screen_guides.restore_points" },
  currency_converter: { id: "currency_converter", i18nKey: "screen_guides.currency_converter" },
  calculator: { id: "calculator", i18nKey: "screen_guides.calculator" },
  receipt_scanner: { id: "receipt_scanner", i18nKey: "screen_guides.receipt_scanner" },
  export_data: { id: "export_data", i18nKey: "screen_guides.export_data" },
  about: { id: "about", i18nKey: "screen_guides.about" },
  profile_config: { id: "profile_config", i18nKey: "screen_guides.profile_config" },
};

export const SCREEN_GUIDE_IDS = Object.keys(SCREEN_GUIDES) as ScreenGuideId[];

export function isScreenGuideId(value: unknown): value is ScreenGuideId {
  return typeof value === "string" && value in SCREEN_GUIDES;
}
