import { Directory, Paths, File } from "expo-file-system";
import { Asset } from "expo-asset";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import i18n from "@/configs/i18n";
import { accountRepository } from "@/features/accounts/repositories";
import { userRepository } from "@/features/users/identity.service";
import { budgetRepository } from "@/features/budgets/repositories";
import { categoryRepository } from "@/features/categories/repositories";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { savingGoalRepository } from "@/features/saving-goals/repositories";
import { transactionRepository } from "@/features/transactions/repositories";
import {
  buildExportFiles,
  fileToBytes,
  type ExportField,
  type ExportFormat,
  type ExportLabels,
  type ExportPeriod,
  type ExportScope,
} from "./export-core";
import { createZip } from "./zip";

export interface RunExportOptions {
  format: ExportFormat;
  scope: ExportScope;
  accountId: string;
  period?: ExportPeriod | null;
  fields?: ExportField[];
  includeSummary?: boolean;
  theme?: "light" | "dark";
  /** "save" (default): ask user for folder via system directory picker; "share": open share sheet. */
  destination?: "save" | "share";
  /** When false, files are only written (no share/save prompt). Default: true. */
  share?: boolean;
}

export interface RunExportResult {
  /** URIs of the produced file(s) — a single archive when packaged. */
  uris: string[];
  packaged: boolean;
  fileCount: number;
  savedToFolder?: boolean;
}

function buildLabels(): ExportLabels {
  const t = i18n.t.bind(i18n) as (key: string) => string;
  return {
    fieldHeaders: {
      date: t("export.header_date"),
      title: t("export.header_title"),
      type: t("export.header_type"),
      category: t("export.header_category"),
      amount: t("export.header_amount"),
      note: t("export.header_note"),
      currency: t("export.header_currency"),
    },
    typeLabels: {
      income: t("export.type_income"),
      expense: t("export.type_expense"),
      transfer: t("export.type_transfer"),
    },
    totalIncome: t("export.total_income"),
    totalExpense: t("export.total_expense"),
    balance: t("export.balance_label"),
    transactions: t("export.type_transactions"),
    budgets: t("export.type_budgets"),
    goals: t("export.type_goals"),
    categories: t("export.categories_label"),
    summary: t("export.summary_title"),
    generatedOn: t("export.generated_on"),
  };
}

async function writeFile(filename: string, data: string | Uint8Array): Promise<string> {
  const file = new File(Paths.cache, filename);
  if (typeof data === "string") {
    await file.write(data);
  } else {
    await (file as any).write(data);
  }
  return file.uri;
}

async function saveToPickedDirectory(
  filename: string,
  mimeType: string,
  data: string | Uint8Array
): Promise<string> {
  const dir = await Directory.pickDirectoryAsync();
  const target = dir.createFile(filename, mimeType);
  if (typeof data === "string") {
    await target.write(data);
  } else {
    await (target as any).write(data);
  }
  return target.uri;
}

async function shareFile(uri: string, mimeType: string): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) return;
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: "Ajiya Ta" });
}

async function loadBrandLogoDataUri(): Promise<string | undefined> {
  try {
    const asset = Asset.fromModule(require("@/assets/images/primary.png"));
    await asset.downloadAsync();
    const uri = asset.localUri || asset.uri;
    if (!uri) return undefined;
    const b64 = await new File(uri).base64();
    return b64 ? `data:image/png;base64,${b64}` : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Unified export (Phase H): loads the FULL account dataset (no pagination),
 * builds file(s) with the pure core, packages multiple files into a ZIP,
 * writes them to the cache directory and opens the system share sheet so
 * the user picks the real destination (Files, Drive, mail, ...).
 */
export async function runExport(options: RunExportOptions): Promise<RunExportResult> {
  const account = await accountRepository.getById(options.accountId);
  if (!account) {
    throw new Error("ACCOUNT_NOT_FOUND");
  }

  const needsTransactions = options.scope === "all" || options.scope === "transactions";
  const needsBudgets = options.scope === "all" || options.scope === "budgets";
  const needsGoals = options.scope === "all" || options.scope === "goals";
  const needsCategories = options.scope !== "budgets" && options.scope !== "goals";

  const [transactions, budgetsPage, goalsPage, visibleCategories, owner, logoDataUri] =
    await Promise.all([
      needsTransactions
        ? transactionRepository.getAllForAccountFlat(options.accountId)
        : Promise.resolve([]),
      needsBudgets ? budgetRepository.getAllForAccount(options.accountId) : Promise.resolve([]),
      needsGoals ? savingGoalRepository.getAllForAccount(options.accountId) : Promise.resolve([]),
      needsCategories
        ? categoryRepository.getAllForAccount(options.accountId, account.userId)
        : Promise.resolve([]),
      account.userId ? userRepository.findById(account.userId).catch(() => null) : Promise.resolve(null),
      loadBrandLogoDataUri(),
    ]);

  const t = i18n.t.bind(i18n) as (key: string, options?: Record<string, unknown>) => string;
  const categoryById = new Map(visibleCategories.map((c) => [c.id, c]));

  const files = buildExportFiles({
    format: options.format,
    scope: options.scope,
    accountName: account.name,
    accountType: account.type,
    currency: account.currency,
    language: i18n.language || "fr",
    theme: options.theme || "light",
    exportedAt: new Date(),
    period: options.period ?? null,
    fields: options.fields,
    includeSummary: options.includeSummary !== false,
    appInfo: {
      ...(logoDataUri ? { logo: logoDataUri } : {}),
      ...(owner?.name ? { ownerName: owner.name } : {}),
      ...(owner?.email ? { ownerEmail: owner.email } : {}),
      ...(owner?.phoneNumber ? { ownerPhone: owner.phoneNumber } : {}),
    },
    labels: buildLabels(),
    categoryLabel: (categoryId: string) => {
      const category = categoryById.get(categoryId);
      return category ? resolveCategoryLabel(category, t) : categoryId;
    },
    transactions,
    budgets: budgetsPage as any,
    goals: goalsPage as any,
    categories: visibleCategories.map((c) => ({
      id: c.id,
      label: resolveCategoryLabel(c, t),
      name: c.name,
      type: c.type,
      isDefault: c.isDefault,
    })),
  });

  if (files.length === 0) {
    throw new Error("NO_DATA_TO_EXPORT");
  }

  const shouldDeliver = options.share !== false;
  const destination = options.destination ?? "save";

  // PDF: core produces HTML; expo-print renders the real PDF file.
  if (options.format === "pdf") {
    const html = files[0].data as string;
    const { uri } = await Print.printToFileAsync({ html });
    if (shouldDeliver) {
      if (destination === "save") {
        const bytes = await new File(uri).bytes();
        const savedUri = await saveToPickedDirectory(files[0].filename, "application/pdf", bytes);
        return { uris: [savedUri], packaged: false, fileCount: 1, savedToFolder: true };
      }
      await shareFile(uri, "application/pdf");
    }
    return { uris: [uri], packaged: false, fileCount: 1 };
  }

  // Single file: save to picked folder or share.
  if (files.length === 1) {
    const file = files[0];
    if (shouldDeliver && destination === "save") {
      const savedUri = await saveToPickedDirectory(file.filename, file.mimeType, file.data);
      return { uris: [savedUri], packaged: false, fileCount: 1, savedToFolder: true };
    }
    const uri = await writeFile(file.filename, file.data);
    if (shouldDeliver) {
      await shareFile(uri, file.mimeType);
    }
    return { uris: [uri], packaged: false, fileCount: 1 };
  }

  // Multiple files: package into a single ZIP archive.
  const zipBytes = createZip(files.map((f) => ({ name: f.filename, data: fileToBytes(f) })));
  const zipName = `${files[0].filename.replace(/\.[^.]+$/, "")}_bundle.zip`;
  if (shouldDeliver && destination === "save") {
    const savedUri = await saveToPickedDirectory(zipName, "application/zip", zipBytes);
    return { uris: [savedUri], packaged: true, fileCount: files.length, savedToFolder: true };
  }
  const uri = await writeFile(zipName, zipBytes);
  if (shouldDeliver) {
    await shareFile(uri, "application/zip");
  }
  return { uris: [uri], packaged: true, fileCount: files.length };
}
