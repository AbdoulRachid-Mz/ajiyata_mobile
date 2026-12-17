import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  buildExportFiles,
  escapeCsvField,
  fileToBytes,
  filterByPeriod,
  slugifyAccount,
  summarizeExportData,
  type ExportRequest,
} from "../../src/lib/export/export-core.ts";
import { crc32, createZip } from "../../src/lib/export/zip.ts";

const labels = {
  fieldHeaders: {
    date: "Date",
    title: "Title",
    type: "Type",
    category: "Category",
    amount: "Amount",
    note: "Note",
    currency: "Currency",
  },
  typeLabels: { income: "Income", expense: "Expense", transfer: "Transfer" },
  totalIncome: "Total income",
  totalExpense: "Total expenses",
  balance: "Balance",
  transactions: "Transactions",
  budgets: "Budgets",
  goals: "Goals",
  categories: "Categories",
  summary: "Summary",
  generatedOn: "Generated on",
};

const baseRequest = (overrides: Partial<ExportRequest> = {}): ExportRequest => ({
  format: "json",
  scope: "all",
  accountName: "Mon Compte Perso",
  accountType: "personal",
  currency: "XOF",
  language: "fr",
  theme: "light",
  exportedAt: new Date("2026-01-15T10:00:00Z"),
  labels,
  categoryLabel: (id: string) => (id === "c1" ? "Alimentation" : id),
  transactions: [
    {
      id: "t1",
      date: "2026-01-02",
      title: "Salaire",
      type: "income",
      amount: 1000,
      categoryId: "c1",
      note: "Janvier",
      currency: "XOF",
    },
    {
      id: "t2",
      date: "2026-01-03",
      title: 'Marché, frais "divers"',
      type: "expense",
      amount: 250.5,
      categoryId: "c1",
      note: "",
      currency: "XOF",
    },
    {
      id: "t3",
      date: "2025-12-01",
      title: "Ancien",
      type: "expense",
      amount: 10,
      categoryId: null,
      note: null,
      currency: "XOF",
    },
  ],
  budgets: [
    {
      id: "b1",
      categoryId: "c1",
      categoryLabel: "Alimentation",
      limit: 500,
      spent: 250.5,
      period: "monthly",
      status: "active",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
    },
  ],
  goals: [
    {
      id: "g1",
      title: "Voyage",
      targetAmount: 2000,
      currentAmount: 500,
      status: "active",
      deadline: "2026-12-01",
      createdAt: "2026-01-05",
    },
  ],
  categories: [
    { id: "c1", label: "Alimentation", name: "Alimentation", type: "expense", isDefault: true },
  ],
  ...overrides,
});

test("slugifyAccount produces filesystem-safe names", () => {
  assert.equal(slugifyAccount("Mon Compte Perso"), "Mon_Compte_Perso");
  assert.equal(slugifyAccount("Épargne été"), "Epargne_ete");
  assert.equal(slugifyAccount("  /weird:name*  "), "weird_name");
  assert.equal(slugifyAccount(""), "compte");
});

test("escapeCsvField quotes only when needed and doubles quotes", () => {
  assert.equal(escapeCsvField("plain"), "plain");
  assert.equal(escapeCsvField("a,b"), '"a,b"');
  assert.equal(escapeCsvField('a"b'), '"a""b"');
  assert.equal(escapeCsvField("a\nb"), '"a\nb"');
  assert.equal(escapeCsvField(42), "42");
});

test("summarizeExportData uses minor-unit totals", () => {
  const summary = summarizeExportData({
    transactions: baseRequest().transactions!,
    budgets: [],
    goals: [],
    categories: [],
  });
  assert.equal(summary.totalIncome, 1000);
  assert.equal(summary.totalExpense, 260.5);
  assert.equal(summary.balance, 739.5);
  assert.equal(summary.transactionCount, 3);
});

test("filterByPeriod filters transactions by date and budgets by overlap", () => {
  const data = {
    transactions: baseRequest().transactions!,
    budgets: baseRequest().budgets!,
    goals: baseRequest().goals!,
    categories: [],
  };
  const filtered = filterByPeriod(data, { start: "2026-01-01", end: "2026-01-31" });
  assert.deepEqual(
    filtered.transactions.map((t) => t.id),
    ["t1", "t2"]
  );
  assert.deepEqual(
    filtered.budgets.map((b) => b.id),
    ["b1"]
  );
  assert.deepEqual(
    filtered.goals.map((g) => g.id),
    ["g1"]
  );
});

test("JSON export bundles scoped sections with summary and projected fields", () => {
  const [file] = buildExportFiles(baseRequest({ format: "json", scope: "all" }));
  assert.equal(file.filename, "ajiyata_Mon_Compte_Perso_all_2026-01-15.json");
  const parsed = JSON.parse(file.data as string);
  assert.equal(parsed.account.name, "Mon Compte Perso");
  assert.equal(parsed.summary.totalIncome, 1000);
  assert.equal(parsed.transactions.length, 3);
  assert.equal(parsed.transactions[0].category, "Alimentation");
  assert.equal(parsed.budgets.length, 1);
  assert.equal(parsed.budgets[0].remaining, 249.5);
  assert.equal(parsed.goals[0].progressPct, 25);
  assert.equal(parsed.categories[0].label, "Alimentation");
});

test("JSON export respects scope and field selection", () => {
  const [file] = buildExportFiles(
    baseRequest({ format: "json", scope: "transactions", fields: ["date", "amount"] })
  );
  const parsed = JSON.parse(file.data as string);
  assert.equal(parsed.budgets, undefined);
  assert.deepEqual(Object.keys(parsed.transactions[0]).sort(), ["amount", "date", "id"]);
});

test("JSON export omits summary when includeSummary is false", () => {
  const [file] = buildExportFiles(baseRequest({ format: "json", includeSummary: false }));
  const parsed = JSON.parse(file.data as string);
  assert.equal(parsed.summary, undefined);
});

test("CSV export writes BOM, headers and escaped rows", () => {
  const files = buildExportFiles(baseRequest({ format: "csv", scope: "transactions" }));
  assert.equal(files.length, 1);
  const csv = files[0].data as string;
  assert.ok(csv.startsWith("\uFEFF"));
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "\uFEFFDate,Title,Type,Category,Amount,Note,Currency");
  assert.match(lines[2], /"Marché, frais ""divers"""/);
});

test("CSV field selection reduces columns", () => {
  const [file] = buildExportFiles(
    baseRequest({ format: "csv", scope: "transactions", fields: ["title", "amount"] })
  );
  const firstLine = (file.data as string).split("\r\n")[0];
  assert.equal(firstLine, "\uFEFFTItle,Amount".replace("TItle", "Title"));
});

test("CSV all-scope produces one file per entity (zip packaging input)", () => {
  const files = buildExportFiles(baseRequest({ format: "csv", scope: "all" }));
  assert.deepEqual(
    files.map((f) => f.filename.split("_").pop()),
    ["transactions.csv", "budgets.csv", "goals.csv", "categories.csv"]
  );
});

test("XLSX export round-trips through the xlsx reader", () => {
  const [file] = buildExportFiles(baseRequest({ format: "xlsx", scope: "all" }));
  assert.ok(file.filename.endsWith(".xlsx"));
  const workbook = XLSX.read(Buffer.from(fileToBytes(file)), { type: "buffer" });
  assert.ok(workbook.SheetNames.includes("Summary"));
  assert.ok(workbook.SheetNames.includes("Transactions"));
  assert.ok(workbook.SheetNames.includes("Budgets"));
  assert.ok(workbook.SheetNames.includes("Goals"));

  const txSheet = workbook.Sheets["Transactions"];
  const rows = XLSX.utils.sheet_to_json(txSheet, { header: 1 }) as any[][];
  assert.equal(rows[0][0], "Date");
  assert.equal(rows.length, 4); // header + 3 transactions
  assert.equal(rows[1][1], "Salaire");
});

test("PDF export produces escaped HTML (print source)", () => {
  const malicious = baseRequest({
    format: "pdf",
    scope: "transactions",
    transactions: [
      {
        id: "x",
        date: "2026-01-01",
        title: "<script>alert(1)</script>",
        type: "expense",
        amount: 5,
        categoryId: null,
      },
    ],
  });
  const [file] = buildExportFiles(malicious);
  const html = file.data as string;
  assert.ok(file.filename.endsWith(".html"));
  assert.match(html, /<html>/);
  assert.equal(html.includes("<script>alert(1)</script>"), false);
  assert.match(html, /&lt;script&gt;/);
});

test("PDF export honors dark theme background", () => {
  const [light] = buildExportFiles(baseRequest({ format: "pdf", theme: "light" }));
  const [dark] = buildExportFiles(baseRequest({ format: "pdf", theme: "dark" }));
  assert.match(light.data as string, /background: #ffffff/);
  assert.match(dark.data as string, /background: #111827/);
});

test("crc32 matches the standard check value", () => {
  const bytes = new TextEncoder().encode("123456789");
  assert.equal(crc32(bytes), 0xcbf43926);
});

test("createZip writes stored entries parseable by structure", () => {
  const zip = createZip(
    [
      { name: "a.txt", data: new TextEncoder().encode("hello") },
      { name: "folder/b.csv", data: new TextEncoder().encode("x,y\n1,2") },
    ],
    new Date("2026-01-15T10:00:00Z")
  );
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // Local header signature + first entry name/data
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const name1 = new TextDecoder().decode(zip.slice(30, 35));
  assert.equal(name1, "a.txt");
  assert.equal(new TextDecoder().decode(zip.slice(35, 40)), "hello");
  // End of central directory at the very end
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 22 + 10, true), 2); // total entries
  // Contains both filenames
  const text = new TextDecoder().decode(zip);
  assert.ok(text.includes("folder/b.csv"));
});

test("fileToBytes encodes strings as UTF-8", () => {
  const bytes = fileToBytes({
    filename: "x.txt",
    mimeType: "text/plain",
    data: "café",
    encoding: "utf8",
  });
  assert.equal(new TextDecoder().decode(bytes), "café");
  assert.equal(bytes.length, 5); // é is 2 bytes in UTF-8
});
