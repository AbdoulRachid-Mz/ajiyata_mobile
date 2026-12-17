/**
 * Pure export core (Phase H): request model + file builders for
 * JSON / CSV / XLSX / PDF-HTML. No native imports except the `xlsx`
 * workbook writer, so file correctness is unit-testable under Node.
 * The service layer (export-service.ts) loads data, writes files and
 * shares/saves them; PDF conversion happens there via expo-print.
 */
import XLSX from "xlsx";
import { roundMoney, sumMoney } from "@/lib/finance/money";

export type ExportFormat = "pdf" | "xlsx" | "csv" | "json";
export type ExportScope = "transactions" | "budgets" | "goals" | "categories" | "all";

export const ALL_EXPORT_FIELDS = [
  "date",
  "title",
  "type",
  "category",
  "amount",
  "note",
  "currency",
] as const;
export type ExportField = (typeof ALL_EXPORT_FIELDS)[number];

export interface ExportPeriod {
  start: Date | string;
  end: Date | string;
}

export interface ExportTxLike {
  id: string;
  accountId?: string;
  date: Date | string;
  title?: string | null;
  type: string;
  amount: number;
  categoryId?: string | null;
  note?: string | null;
  currency?: string | null;
}

export interface ExportBudgetLike {
  id: string;
  categoryId?: string | null;
  categoryLabel?: string | null;
  limit: number;
  spent?: number | null;
  period?: string | null;
  status?: string | null;
  startDate: Date | string;
  endDate: Date | string;
}

export interface ExportGoalLike {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  status?: string | null;
  deadline?: Date | string | null;
  createdAt?: Date | string | null;
}

export interface ExportCategoryLike {
  id: string;
  /** Display label already resolved by the caller (localized by key). */
  label: string;
  name: string;
  type: string;
  isDefault?: boolean | null;
}

export interface ExportLabels {
  fieldHeaders: Record<ExportField, string>;
  typeLabels: Record<string, string>;
  totalIncome: string;
  totalExpense: string;
  balance: string;
  transactions: string;
  budgets: string;
  goals: string;
  categories: string;
  summary: string;
  generatedOn: string;
}

export interface ExportAppInfo {
  name?: string;
  tagline?: string;
  phone?: string;
  email?: string;
  version?: string;
  ownerName?: string;
  ownerEmail?: string;
  ownerPhone?: string;
  logo?: string;
}

export const DEFAULT_EXPORT_APP_INFO: Required<ExportAppInfo> = {
  name: "Ajiya Ta",
  tagline: "Personal & Multi-Account Finance",
  phone: "+227 96 02 15 53",
  email: "rashwrightmz@gmail.com",
  version: "2.0.0",
  ownerName: "Abdoul Rachid Mz",
  ownerEmail: "rashwrightmz@gmail.com",
  ownerPhone: '+227 96 02 15 53',
  logo: "@/assets/images/primary.png",
};

export interface ExportRequest {
  format: ExportFormat;
  scope: ExportScope;
  accountName: string;
  accountType?: string | null;
  currency: string;
  language: string;
  theme: "light" | "dark";
  exportedAt: Date;
  period?: ExportPeriod | null;
  fields?: ExportField[];
  includeSummary?: boolean;
  appInfo?: ExportAppInfo;
  labels: ExportLabels;
  categoryLabel?: (categoryId: string) => string;
  transactions?: ExportTxLike[];
  budgets?: ExportBudgetLike[];
  goals?: ExportGoalLike[];
  categories?: ExportCategoryLike[];
}

export interface ExportFile {
  filename: string;
  mimeType: string;
  data: string | Uint8Array;
  encoding: "utf8" | "binary";
}

export interface ExportSummary {
  transactionCount: number;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  budgetCount: number;
  goalCount: number;
  categoryCount: number;
}

export interface FilteredExportData {
  transactions: ExportTxLike[];
  budgets: ExportBudgetLike[];
  goals: ExportGoalLike[];
  categories: ExportCategoryLike[];
}

function toTime(value: Date | string | null | undefined): number {
  if (value == null) return 0;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function isoDate(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function isoDateTime(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function slugifyAccount(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return slug || "compte";
}

/** Period filtering: tx by date, budgets by overlap, goals by createdAt. */
export function filterByPeriod(
  data: FilteredExportData,
  period?: ExportPeriod | null
): FilteredExportData {
  if (!period) return data;
  const start = toTime(period.start);
  const end = toTime(period.end);

  return {
    transactions: data.transactions.filter((tx) => {
      const t = toTime(tx.date);
      return t >= start && t <= end;
    }),
    budgets: data.budgets.filter((b) => toTime(b.startDate) <= end && toTime(b.endDate) >= start),
    goals: data.goals.filter((g) => {
      if (!g.createdAt) return true;
      const t = toTime(g.createdAt);
      return t >= start && t <= end;
    }),
    categories: data.categories,
  };
}

export function summarizeExportData(data: FilteredExportData): ExportSummary {
  const totalIncome = sumMoney(
    data.transactions.filter((t) => t.type === "income").map((t) => Number(t.amount) || 0)
  );
  const totalExpense = sumMoney(
    data.transactions.filter((t) => t.type === "expense").map((t) => Number(t.amount) || 0)
  );
  return {
    transactionCount: data.transactions.length,
    totalIncome,
    totalExpense,
    balance: roundMoney(totalIncome - totalExpense),
    budgetCount: data.budgets.length,
    goalCount: data.goals.length,
    categoryCount: data.categories.length,
  };
}

function selectedFields(request: ExportRequest): ExportField[] {
  if (!request.fields || request.fields.length === 0) return [...ALL_EXPORT_FIELDS];
  return ALL_EXPORT_FIELDS.filter((f) => request.fields!.includes(f));
}

function projectTx(
  tx: ExportTxLike,
  fields: ExportField[],
  request: ExportRequest
): Record<string, string | number> {
  const values: Record<ExportField, string | number> = {
    date: isoDate(tx.date),
    title: tx.title || "-",
    type: request.labels.typeLabels[tx.type] || tx.type,
    category: tx.categoryId ? request.categoryLabel?.(tx.categoryId) || tx.categoryId : "-",
    amount: roundMoney(Number(tx.amount) || 0),
    note: tx.note || "",
    currency: tx.currency || request.currency,
  };
  const row: Record<string, string | number> = {};
  for (const field of fields) {
    row[field] = values[field];
  }
  return row;
}

function scopeSections(request: ExportRequest): Array<keyof FilteredExportData> {
  switch (request.scope) {
    case "transactions":
      return ["transactions"];
    case "budgets":
      return ["budgets"];
    case "goals":
      return ["goals"];
    case "categories":
      return ["categories"];
    case "all":
    default:
      return ["transactions", "budgets", "goals", "categories"];
  }
}

function baseFilename(request: ExportRequest): string {
  const day = request.exportedAt.toISOString().slice(0, 10);
  return `ajiyata_${slugifyAccount(request.accountName)}_${request.scope}_${day}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeCsvField(value: string | number): string {
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function csvTable(headers: string[], rows: Array<Array<string | number>>): string {
  const lines = [headers.map(escapeCsvField).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvField).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function budgetRow(b: ExportBudgetLike, request: ExportRequest): Record<string, string | number> {
  const spent = roundMoney(Number(b.spent) || 0);
  const limit = roundMoney(Number(b.limit) || 0);
  return {
    category:
      b.categoryLabel ||
      (b.categoryId ? request.categoryLabel?.(b.categoryId) || b.categoryId : "-"),
    limit,
    spent,
    remaining: roundMoney(limit - spent),
    progressPct: limit > 0 ? Math.round((spent / limit) * 100) : 0,
    period: b.period || "",
    startDate: isoDate(b.startDate),
    endDate: isoDate(b.endDate),
    status: b.status || "",
  };
}

function goalRow(g: ExportGoalLike): Record<string, string | number> {
  const target = roundMoney(Number(g.targetAmount) || 0);
  const current = roundMoney(Number(g.currentAmount) || 0);
  return {
    title: g.title,
    target,
    current,
    remaining: roundMoney(target - current),
    progressPct: target > 0 ? Math.round((current / target) * 100) : 0,
    status: g.status || "",
    deadline: g.deadline ? isoDate(g.deadline) : "",
  };
}

export function buildExportFiles(request: ExportRequest): ExportFile[] {
  const data = filterByPeriod(
    {
      transactions: request.transactions || [],
      budgets: request.budgets || [],
      goals: request.goals || [],
      categories: request.categories || [],
    },
    request.period
  );
  const sections = scopeSections(request);
  const fields = selectedFields(request);
  const summary = summarizeExportData(data);
  const base = baseFilename(request);

  switch (request.format) {
    case "json":
      return [buildJson(request, data, sections, fields, summary, base)];
    case "csv":
      return buildCsv(request, data, sections, fields, base);
    case "xlsx":
      return [buildXlsx(request, data, sections, fields, summary, base)];
    case "pdf":
      return [
        {
          filename: `${base}.html`,
          mimeType: "text/html",
          data: buildPdfHtml(request, data, sections, fields, summary),
          encoding: "utf8",
        },
      ];
    default:
      throw new Error(`UNSUPPORTED_EXPORT_FORMAT:${request.format}`);
  }
}

function buildJson(
  request: ExportRequest,
  data: FilteredExportData,
  sections: Array<keyof FilteredExportData>,
  fields: ExportField[],
  summary: ExportSummary,
  base: string
): ExportFile {
  const bundle: Record<string, unknown> = {
    app: "Ajiya Ta",
    exportedAt: request.exportedAt.toISOString(),
    language: request.language,
    account: {
      name: request.accountName,
      type: request.accountType || null,
      currency: request.currency,
    },
    period: request.period
      ? { start: isoDateTime(request.period.start), end: isoDateTime(request.period.end) }
      : null,
    currency: request.currency,
  };

  if (request.includeSummary !== false) {
    bundle.summary = summary;
  }
  if (sections.includes("transactions")) {
    bundle.transactions = data.transactions.map((tx) => ({
      id: tx.id,
      ...projectTx(tx, fields, request),
    }));
  }
  if (sections.includes("budgets")) {
    bundle.budgets = data.budgets.map((b) => {
      const row = budgetRow(b, request);
      return {
        id: b.id,
        ...row,
        startDate: isoDateTime(b.startDate),
        endDate: isoDateTime(b.endDate),
      };
    });
  }
  if (sections.includes("goals")) {
    bundle.goals = data.goals.map((g) => goalRow(g));
  }
  if (sections.includes("categories")) {
    bundle.categories = data.categories.map((c) => ({
      id: c.id,
      label: c.label,
      name: c.name,
      type: c.type,
      isDefault: c.isDefault ?? false,
    }));
  }

  return {
    filename: `${base}.json`,
    mimeType: "application/json",
    data: JSON.stringify(bundle, null, 2),
    encoding: "utf8",
  };
}

function buildCsv(
  request: ExportRequest,
  data: FilteredExportData,
  sections: Array<keyof FilteredExportData>,
  fields: ExportField[],
  base: string
): ExportFile[] {
  const files: ExportFile[] = [];
  const headers = fields.map((f) => request.labels.fieldHeaders[f]);

  if (sections.includes("transactions")) {
    const rows = data.transactions.map((tx) => {
      const projected = projectTx(tx, fields, request);
      return fields.map((f) => projected[f]);
    });
    files.push({
      filename: `${base}_transactions.csv`,
      mimeType: "text/csv",
      data: csvTable(headers, rows),
      encoding: "utf8",
    });
  }
  if (sections.includes("budgets")) {
    const budgetHeaders = [
      "category",
      "limit",
      "spent",
      "remaining",
      "progressPct",
      "period",
      "startDate",
      "endDate",
      "status",
    ];
    const rows = data.budgets.map((b) => {
      const row = budgetRow(b, request);
      return budgetHeaders.map((h) => row[h]);
    });
    files.push({
      filename: `${base}_budgets.csv`,
      mimeType: "text/csv",
      data: csvTable(budgetHeaders, rows),
      encoding: "utf8",
    });
  }
  if (sections.includes("goals")) {
    const goalHeaders = [
      "title",
      "target",
      "current",
      "remaining",
      "progressPct",
      "status",
      "deadline",
    ];
    const rows = data.goals.map((g) => {
      const row = goalRow(g);
      return goalHeaders.map((h) => row[h]);
    });
    files.push({
      filename: `${base}_goals.csv`,
      mimeType: "text/csv",
      data: csvTable(goalHeaders, rows),
      encoding: "utf8",
    });
  }
  if (sections.includes("categories")) {
    const rows = data.categories.map((c) => [
      c.label,
      c.name,
      c.type,
      c.isDefault ? "true" : "false",
    ]);
    files.push({
      filename: `${base}_categories.csv`,
      mimeType: "text/csv",
      data: csvTable(["label", "name", "type", "isDefault"], rows),
      encoding: "utf8",
    });
  }
  return files;
}

function buildXlsx(
  request: ExportRequest,
  data: FilteredExportData,
  sections: Array<keyof FilteredExportData>,
  fields: ExportField[],
  summary: ExportSummary,
  base: string
): ExportFile {
  const workbook = XLSX.utils.book_new();

  if (request.includeSummary !== false) {
    const app = { ...DEFAULT_EXPORT_APP_INFO, ...(request.appInfo || {}) };
    const summaryRows = [
      [app.name, app.tagline],
      ["Owner", `${app.ownerName} (${app.ownerEmail} | ${app.ownerPhone})`],
      ["Contact", `${app.phone} | ${app.email}`],
      ["Account", `${request.accountName} (${request.currency})`],
      [request.labels.summary, ""],
      [`${request.labels.generatedOn}`, request.exportedAt.toISOString()],
      [request.labels.transactions, summary.transactionCount],
      [request.labels.totalIncome, summary.totalIncome],
      [request.labels.totalExpense, summary.totalExpense],
      [request.labels.balance, summary.balance],
      [request.labels.budgets, summary.budgetCount],
      [request.labels.goals, summary.goalCount],
      [request.labels.categories, summary.categoryCount],
      ["Footer", `${app.name} v${app.version} — ${app.phone} — ${app.email}`],
    ];
    const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
    summaryWs["!cols"] = [{ wch: 24 }, { wch: 44 }];
    XLSX.utils.book_append_sheet(workbook, summaryWs, "Summary");
  }

  if (sections.includes("transactions")) {
    const headers = fields.map((f) => request.labels.fieldHeaders[f]);
    const rows = data.transactions.map((tx) => {
      const projected = projectTx(tx, fields, request);
      return fields.map((f) => projected[f]);
    });
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws["!cols"] = fields.map(() => ({ wch: 18 }));
    XLSX.utils.book_append_sheet(workbook, ws, "Transactions");
  }
  if (sections.includes("budgets")) {
    const headers = [
      "category",
      "limit",
      "spent",
      "remaining",
      "progressPct",
      "period",
      "startDate",
      "endDate",
      "status",
    ];
    const rows = data.budgets.map((b) => {
      const row = budgetRow(b, request);
      return headers.map((h) => row[h]);
    });
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, ...rows]), "Budgets");
  }
  if (sections.includes("goals")) {
    const headers = [
      "title",
      "target",
      "current",
      "remaining",
      "progressPct",
      "status",
      "deadline",
    ];
    const rows = data.goals.map((g) => {
      const row = goalRow(g);
      return headers.map((h) => row[h]);
    });
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, ...rows]), "Goals");
  }
  if (sections.includes("categories")) {
    const rows = data.categories.map((c) => [
      c.label,
      c.name,
      c.type,
      c.isDefault ? "true" : "false",
    ]);
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["label", "name", "type", "isDefault"], ...rows]),
      "Categories"
    );
  }

  const base64 = XLSX.write(workbook, { type: "base64", bookType: "xlsx" }) as string;
  return {
    filename: `${base}.xlsx`,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    data: base64ToBytes(base64),
    encoding: "binary",
  };
}

export function buildPdfHtml(
  request: ExportRequest,
  data?: FilteredExportData,
  sections?: Array<keyof FilteredExportData>,
  fields?: ExportField[],
  summary?: ExportSummary
): string {
  const resolvedData =
    data ||
    filterByPeriod(
      {
        transactions: request.transactions || [],
        budgets: request.budgets || [],
        goals: request.goals || [],
        categories: request.categories || [],
      },
      request.period
    );
  const resolvedSections = sections || scopeSections(request);
  const resolvedFields = fields || selectedFields(request);
  const totals = summary || summarizeExportData(resolvedData);
  const app = { ...DEFAULT_EXPORT_APP_INFO, ...(request.appInfo || {}) };
  const dark = request.theme === "dark";
  const bg = dark ? "#111827" : "#ffffff";
  const surface = dark ? "#1E293B" : "#F8FAFC";
  const border = dark ? "#334155" : "#E2E8F0";
  const fg = dark ? "#F8FAFC" : "#0F172A";
  const muted = dark ? "#94A3B8" : "#64748B";
  const accent = dark ? "#22C55E" : "#15803D";
  const incomeCol = dark ? "#4ADE80" : "#16A34A";
  const expenseCol = dark ? "#F87171" : "#DC2626";

  const txRows = resolvedSections.includes("transactions")
    ? resolvedData.transactions
        .map((tx) => {
          const projected = projectTx(tx, resolvedFields, request);
          const cells = resolvedFields
            .map((f) => `<td>${escapeHtml(String(projected[f] ?? ""))}</td>`)
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("")
    : "";

  const budgetRows =
    resolvedSections.includes("budgets") && resolvedData.budgets.length > 0
      ? resolvedData.budgets
          .map((b) => {
            const row = budgetRow(b, request);
            return `<tr><td>${escapeHtml(String(row.category))}</td><td>${row.limit}</td><td>${row.spent}</td><td>${row.remaining}</td><td>${row.progressPct}%</td><td>${escapeHtml(String(row.status))}</td></tr>`;
          })
          .join("")
      : "";

  const goalRows =
    resolvedSections.includes("goals") && resolvedData.goals.length > 0
      ? resolvedData.goals
          .map((g) => {
            const row = goalRow(g);
            return `<tr><td>${escapeHtml(String(row.title))}</td><td>${row.current}</td><td>${row.target}</td><td>${row.progressPct}%</td><td>${escapeHtml(String(row.status))}</td></tr>`;
          })
          .join("")
      : "";

  const thead = resolvedFields
    .map((f) => `<th>${escapeHtml(request.labels.fieldHeaders[f])}</th>`)
    .join("");

  const periodStr = request.period
    ? `${isoDate(request.period.start)} → ${isoDate(request.period.end)}`
    : request.labels.transactions;
  const generatedStr = isoDate(request.exportedAt);
  const hasLogoUri =
    typeof app.logo === "string" &&
    (app.logo.startsWith("data:image/") || app.logo.startsWith("http"));
  const logoHtml = hasLogoUri
    ? `<img src="${escapeHtml(app.logo)}" class="brand-logo" alt="logo" />`
    : `<div class="brand-badge">AT</div>`;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
@page { margin: 28px 24px 44px 24px; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 20px; color: ${fg}; background: ${bg}; position: relative; }
.watermark { position: fixed; top: 42%; left: 50%; transform: translate(-50%, -50%) rotate(-28deg); font-size: 72px; font-weight: 800; letter-spacing: 8px; color: ${accent}; opacity: 0.055; pointer-events: none; z-index: 0; white-space: nowrap; }
.doc-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid ${accent}; padding-bottom: 14px; margin-bottom: 18px; position: relative; z-index: 1; }
.brand-row { display: flex; align-items: center; gap: 12px; }
.brand-logo { width: 44px; height: 44px; border-radius: 10px; object-fit: contain; }
.brand-badge { width: 42px; height: 42px; border-radius: 12px; background: ${accent}; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 18px; }
.brand-name { font-size: 20px; font-weight: 800; color: ${accent}; margin: 0; }
.brand-sub { font-size: 11px; color: ${muted}; margin: 2px 0 0 0; }
.meta-right { text-align: right; font-size: 11px; color: ${muted}; line-height: 1.5; }
.kpi-grid { display: flex; gap: 10px; margin-bottom: 18px; position: relative; z-index: 1; }
.kpi { flex: 1; background: ${surface}; border: 1px solid ${border}; border-radius: 10px; padding: 10px 12px; }
.kpi-label { font-size: 10px; text-transform: uppercase; color: ${muted}; margin-bottom: 4px; }
.kpi-val { font-size: 15px; font-weight: 700; }
h2 { font-size: 14px; color: ${accent}; margin: 18px 0 6px 0; border-left: 3px solid ${accent}; padding-left: 8px; position: relative; z-index: 1; }
table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 6px; position: relative; z-index: 1; }
th { text-align: left; background: ${surface}; border-bottom: 2px solid ${accent}; padding: 8px 6px; font-weight: 700; }
td { padding: 7px 6px; border-bottom: 1px solid ${border}; }
tr:nth-child(even) td { background: ${dark ? "rgba(255,255,255,0.02)" : "rgba(15,23,42,0.015)"}; }
.doc-footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid ${border}; display: flex; justify-content: space-between; font-size: 10px; color: ${muted}; position: relative; z-index: 1; }
</style></head>
<body>
<div class="watermark">${escapeHtml(app.name.toUpperCase())}</div>
<header class="doc-header">
  <div class="brand-row">
    ${logoHtml}
    <div>
      <p class="brand-name">${escapeHtml(app.name)} — ${escapeHtml(request.accountName)}</p>
      <p class="brand-sub">${escapeHtml(app.tagline)} • ${escapeHtml(request.currency)}</p>
      ${app.ownerName ? `<p class="brand-sub">${escapeHtml(app.ownerName)} • ${escapeHtml(app.ownerPhone)} • ${escapeHtml(app.ownerEmail)}</p>` : ""}
    </div>
  </div>
  <div class="meta-right">
    <div><strong>${escapeHtml(periodStr)}</strong></div>
    <div>${escapeHtml(request.labels.generatedOn)}: ${escapeHtml(generatedStr)}</div>
    <div>${escapeHtml(app.phone)} • ${escapeHtml(app.email)}</div>
  </div>
</header>
${
  request.includeSummary !== false
    ? `<section class="kpi-grid">
  <div class="kpi"><div class="kpi-label">${escapeHtml(request.labels.totalIncome)}</div><div class="kpi-val" style="color:${incomeCol}">${totals.totalIncome} ${escapeHtml(request.currency)}</div></div>
  <div class="kpi"><div class="kpi-label">${escapeHtml(request.labels.totalExpense)}</div><div class="kpi-val" style="color:${expenseCol}">${totals.totalExpense} ${escapeHtml(request.currency)}</div></div>
  <div class="kpi"><div class="kpi-label">${escapeHtml(request.labels.balance)}</div><div class="kpi-val">${totals.balance} ${escapeHtml(request.currency)}</div></div>
  <div class="kpi"><div class="kpi-label">${escapeHtml(request.labels.transactions)}</div><div class="kpi-val">${totals.transactionCount}</div></div>
</section>`
    : ""
}
${resolvedSections.includes("transactions") ? `<h2>${escapeHtml(request.labels.transactions)}</h2><table><thead><tr>${thead}</tr></thead><tbody>${txRows}</tbody></table>` : ""}
${budgetRows ? `<h2>${escapeHtml(request.labels.budgets)}</h2><table><thead><tr><th>${escapeHtml(request.labels.fieldHeaders.category)}</th><th>Limit</th><th>Spent</th><th>Remaining</th><th>%</th><th>Status</th></tr></thead><tbody>${budgetRows}</tbody></table>` : ""}
${goalRows ? `<h2>${escapeHtml(request.labels.goals)}</h2><table><thead><tr><th>${escapeHtml(request.labels.fieldHeaders.title)}</th><th>Current</th><th>Target</th><th>%</th><th>Status</th></tr></thead><tbody>${goalRows}</tbody></table>` : ""}
<footer class="doc-footer">
  <span>${escapeHtml(app.name)} v${escapeHtml(app.version)} — ${escapeHtml(app.phone)} • ${escapeHtml(app.email)}</span>
  <span>${escapeHtml(request.accountName)} (${escapeHtml(request.currency)}) • ${escapeHtml(generatedStr)}</span>
</footer>
</body></html>`;
}

/** Pure base64 decoder (Buffer may not exist in React Native). */
export function base64ToBytes(base64: string): Uint8Array {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Map<string, number>();
  for (let i = 0; i < chars.length; i++) lookup.set(chars[i], i);

  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup.get(clean[i]) ?? 0;
    const b = lookup.get(clean[i + 1]) ?? 0;
    const c = clean[i + 2] === "=" ? null : (lookup.get(clean[i + 2]) ?? 0);
    const d = clean[i + 3] === "=" ? null : (lookup.get(clean[i + 3]) ?? 0);
    bytes.push((a << 2) | (b >> 4));
    if (c !== null) bytes.push(((b & 0x0f) << 4) | (c >> 2));
    if (c !== null && d !== null) bytes.push(((c & 0x03) << 6) | d);
  }
  return Uint8Array.from(bytes);
}

/** Converts a text ExportFile into UTF-8 bytes (for ZIP packaging). */
export function fileToBytes(file: ExportFile): Uint8Array {
  if (file.data instanceof Uint8Array) return file.data;
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(file.data);
  const bytes: number[] = [];
  for (let i = 0; i < file.data.length; i++) bytes.push(file.data.charCodeAt(i) & 0xff);
  return Uint8Array.from(bytes);
}
