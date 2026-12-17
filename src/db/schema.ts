import { relations } from "drizzle-orm";
import { int, real, sqliteTable, text, index } from "drizzle-orm/sqlite-core";

// Shared sync columns base for all tables (sync-first design requirement)
const baseSyncColumns = {
  id: text("id").primaryKey(), // UUID
  createdAt: int("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: int("updated_at", { mode: "timestamp" }).notNull(),
  deletedAt: int("deleted_at", { mode: "timestamp" }),
  syncStatus: text("sync_status", { enum: ["pending", "synced", "failed"] })
    .notNull()
    .default("pending"),
  lastSyncedAt: int("last_synced_at", { mode: "timestamp" }),
  deviceId: text("device_id").notNull(),
  version: int("version").notNull().default(1),
  metadata: text("metadata", { mode: "json" }).notNull().default("{}"),
};

// Users table - core system user
export const users = sqliteTable("users", {
  ...baseSyncColumns,
  // Canonical remote identity. Nullable for guest/local-only profiles.
  firebaseUid: text("firebase_uid"),
  name: text("name").notNull(),
  email: text("email"),
  phoneNumber: text("phone_number").notNull(),
  role: text("role", { enum: ["user", "admin"] })
    .notNull()
    .default("user"),
  country: text("country"),
  language: text("language"),
  defaultCurrency: text("default_currency").notNull(),
  accountType: text("account_type", {
    enum: ["personal", "business", "family"],
  }).notNull(),
  isSynced: int("is_synced", { mode: "boolean" }).notNull().default(false),
});

// Auth Sessions table - local tracking of active sessions
export const authSessions = sqliteTable("auth_sessions", {
  id: text("id").primaryKey(), // UUID
  firebaseUid: text("firebase_uid"), // Optionnel si session locale pure
  provider: text("provider", {
    enum: ["email", "google", "apple", "anonymous", "local"],
  }).notNull(),
  deviceId: text("device_id").notNull(),
  isLocal: int("is_local", { mode: "boolean" }).notNull().default(true),
  isSynced: int("is_synced", { mode: "boolean" }).notNull().default(false),
  biometricEnabled: int("biometric_enabled", { mode: "boolean" }).notNull().default(false),
  createdAt: int("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: int("updated_at", { mode: "timestamp" }).notNull(),
  lastLogin: int("last_login", { mode: "timestamp" }).notNull(),
  lastSync: int("last_sync", { mode: "timestamp" }),
  metadata: text("metadata", { mode: "json" }).notNull().default("{}"),
});

// Sync Outbox table - persistent queue for offline-first sync.
// Each business mutation must enqueue an outbox row in the same
// transaction as the domain write.
export const syncOutbox = sqliteTable(
  "sync_outbox",
  {
    id: text("id").primaryKey(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    op: text("op").notNull(), // create | update | delete
    payload: text("payload", { mode: "json" }).notNull().default("{}"),
    version: int("version").notNull().default(0),
    status: text("status").notNull().default("pending"), // pending | done | failed
    attempts: int("attempts").notNull().default(0),
    nextAttemptAt: int("next_attempt_at", { mode: "timestamp" }),
    lastError: text("last_error"),
    createdAt: int("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: int("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("idx_outbox_status_created").on(t.status, t.createdAt),
    index("idx_outbox_status_next").on(t.status, t.nextAttemptAt),
  ]
);

// Accounts table - multi-account core (personal/business separation)
export const accounts = sqliteTable(
  "accounts",
  {
    ...baseSyncColumns,
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    type: text("type", {
      enum: [
        "personal",
        "business",
        "family",
        "cash",
        "bank",
        "card",
        "savings",
        "mobile_money",
        "investment",
        "crypto",
      ],
    }).notNull(),
    currency: text("currency").notNull(),
    initialBalance: real("initial_balance").notNull().default(0), // Initial balance set by user during onboarding
    balance: real("balance").notNull().default(0), // Derived value: initialBalance + (sum of income - sum of expenses)
    isActive: int("is_active", { mode: "boolean" }).notNull().default(true),
  },
  (t) => [index("idx_accounts_user_id").on(t.userId)]
);

// Categories table - transaction categorization (hybrid scope model, Phase E)
export const categories = sqliteTable(
  "categories",
  {
    ...baseSyncColumns,
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    // Hybrid scope: system (seeded per account, stableKey-localized labels),
    // user (visible on every account of the owner), account (local to accountId).
    scope: text("scope", { enum: ["system", "user", "account"] })
      .notNull()
      .default("account"),
    stableKey: text("stable_key"), // i18n key for system categories, e.g. categories.expense.food
    userId: text("user_id").references(() => users.id), // owner for scope="user"
    name: text("name").notNull(),
    type: text("type", { enum: ["income", "expense"] }).notNull(),
    color: text("color").notNull(),
    icon: text("icon").notNull(),
    isDefault: int("is_default", { mode: "boolean" }).notNull().default(false),
    isActive: int("is_active", { mode: "boolean" }).notNull().default(true),
  },
  (t) => [index("idx_categories_account_scope").on(t.accountId, t.scope)]
);

// Transactions table - core financial records
export const transactions = sqliteTable(
  "transactions",
  {
    ...baseSyncColumns,
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    type: text("type", { enum: ["income", "expense", "transfer"] }).notNull(),
    title: text("title").notNull(),
    amount: real("amount").notNull(),
    currency: text("currency").notNull(),
    categoryId: text("category_id").references(() => categories.id),
    note: text("note"),
    date: int("date", { mode: "timestamp" }).notNull(),
    isSynced: int("is_synced", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    index("idx_tx_account_date").on(t.accountId, t.date),
    index("idx_tx_account_category").on(t.accountId, t.categoryId),
    index("idx_tx_category").on(t.categoryId),
  ]
);

// Attachments table - receipt/document storage (upload integration)
export const attachments = sqliteTable(
  "attachments",
  {
    ...baseSyncColumns,
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    transactionId: text("transaction_id").references(() => transactions.id),
    type: text("type", { enum: ["image", "receipt", "document"] }).notNull(),
    localUri: text("local_uri").notNull(),
    uploadUrl: text("upload_url"),
    uploadId: text("upload_id"),
    size: int("size"),
    isSynced: int("is_synced", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    index("idx_attachments_transaction").on(t.transactionId),
    index("idx_attachments_account").on(t.accountId),
  ]
);

// Budgets table - spending tracking per category
export const budgets = sqliteTable(
  "budgets",
  {
    ...baseSyncColumns,
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    limit: real("limit").notNull(),
    spent: real("spent").notNull().default(0), // Derived value from transactions
    period: text("period", { enum: ["daily", "weekly", "monthly"] })
      .notNull()
      .default("daily"),
    startDate: int("start_date", { mode: "timestamp" }).notNull(),
    endDate: int("end_date", { mode: "timestamp" }).notNull(),
    status: text("status", { enum: ["active", "exceeded", "completed"] })
      .notNull()
      .default("active"),
  },
  (t) => [
    index("idx_budgets_account_category").on(t.accountId, t.categoryId),
    index("idx_budgets_account_status").on(t.accountId, t.status),
  ]
);

// Saving goals table - savings tracking
export const savingGoals = sqliteTable(
  "saving_goals",
  {
    ...baseSyncColumns,
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    title: text("title").notNull(),
    targetAmount: real("target_amount").notNull(),
    currentAmount: real("current_amount").notNull().default(0),
    deadline: int("deadline", { mode: "timestamp" }),
    status: text("status", { enum: ["active", "completed", "paused"] })
      .notNull()
      .default("active"),
  },
  (t) => [index("idx_goals_account_status").on(t.accountId, t.status)]
);

// Saving goal ledger entries (Phase F): source of truth for currentAmount.
// contribution/opening +, withdrawal -, reversal undoes reversesKind.
export const savingGoalEntries = sqliteTable(
  "saving_goal_entries",
  {
    ...baseSyncColumns,
    goalId: text("goal_id")
      .notNull()
      .references(() => savingGoals.id),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    kind: text("kind", { enum: ["contribution", "withdrawal", "opening", "reversal"] }).notNull(),
    amount: real("amount").notNull(),
    currency: text("currency").notNull(),
    transactionId: text("transaction_id").references(() => transactions.id),
    reversesEntryId: text("reverses_entry_id"),
    reversesKind: text("reverses_kind", { enum: ["contribution", "withdrawal", "opening"] }),
    note: text("note"),
    idempotencyKey: text("idempotency_key"),
  },
  (t) => [index("idx_saving_goal_entries_goal").on(t.goalId, t.createdAt)]
);

// Account-to-account transfers table (Phase 3): single source of truth for
// same-currency and multi-currency transfers with explicit fees & idempotency.
export const transfers = sqliteTable(
  "transfers",
  {
    ...baseSyncColumns,
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    sourceAccountId: text("source_account_id")
      .notNull()
      .references(() => accounts.id),
    destinationAccountId: text("destination_account_id")
      .notNull()
      .references(() => accounts.id),
    sourceAmount: real("source_amount").notNull(),
    destinationAmount: real("destination_amount").notNull(),
    grossConvertedAmount: real("gross_converted_amount").notNull(),
    sourceCurrency: text("source_currency").notNull(),
    destinationCurrency: text("destination_currency").notNull(),
    exchangeRate: real("exchange_rate").notNull().default(1),
    feeAmount: real("fee_amount").notNull().default(0),
    feeCurrency: text("fee_currency"),
    feeMode: text("fee_mode", { enum: ["none", "source", "destination"] })
      .notNull()
      .default("none"),
    totalSourceDebit: real("total_source_debit").notNull(),
    feeTransactionId: text("fee_transaction_id").references(() => transactions.id),
    date: int("date", { mode: "timestamp" }).notNull(),
    note: text("note"),
    status: text("status", { enum: ["completed", "cancelled"] })
      .notNull()
      .default("completed"),
    idempotencyKey: text("idempotency_key"),
    cancelledAt: int("cancelled_at", { mode: "timestamp" }),
    cancellationReason: text("cancellation_reason"),
  },
  (t) => [
    index("idx_transfers_user_date").on(t.userId, t.date),
    index("idx_transfers_source").on(t.sourceAccountId, t.date),
    index("idx_transfers_dest").on(t.destinationAccountId, t.date),
  ]
);
// Exchange rates table - multi-currency support
export const exchangeRates = sqliteTable("exchange_rates", {
  ...baseSyncColumns,
  baseCurrency: text("base_currency").notNull(),
  targetCurrency: text("target_currency").notNull(),
  rate: real("rate").notNull(),
});

// Devices table - multi-device sync tracking
export const devices = sqliteTable("devices", {
  ...baseSyncColumns,
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  platform: text("platform", { enum: ["android", "ios", "web"] }).notNull(),
  lastActiveAt: int("last_active_at", { mode: "timestamp" }).notNull(),
});

// Sync logs table - sync operation audit
export const syncLogs = sqliteTable("sync_logs", {
  ...baseSyncColumns,
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  deviceId: text("device_id")
    .notNull()
    .references(() => devices.id),
  action: text("action", { enum: ["create", "update", "delete"] }).notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  status: text("status", { enum: ["pending", "synced", "failed"] })
    .notNull()
    .default("pending"),
});

// Settings table - user preferences
export const settings = sqliteTable("settings", {
  ...baseSyncColumns,
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  theme: text("theme", { enum: ["light", "dark", "system"] })
    .notNull()
    .default("system"),
  language: text("language").notNull(),
  currency: text("currency").notNull(),
  biometricEnabled: int("biometric_enabled", { mode: "boolean" }).notNull().default(false),
  syncEnabled: int("sync_enabled", { mode: "boolean" }).notNull().default(true),
});

// Drizzle relations schema definition (used for querying)
export const relationsSchema = relations(users, ({ one, many }) => ({
  accounts: many(accounts),
  devices: many(devices),
  syncLogs: many(syncLogs),
  settings: one(settings, {
    fields: [users.id],
    references: [settings.userId],
  }),
}));

export const accountsRelations = relations(accounts, ({ one, many }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
  categories: many(categories),
  transactions: many(transactions),
  attachments: many(attachments),
  budgets: many(budgets),
  savingGoals: many(savingGoals),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  account: one(accounts, {
    fields: [categories.accountId],
    references: [accounts.id],
  }),
  transactions: many(transactions),
  budgets: many(budgets),
}));

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  account: one(accounts, {
    fields: [transactions.accountId],
    references: [accounts.id],
  }),
  category: one(categories, {
    fields: [transactions.categoryId],
    references: [categories.id],
  }),
  attachments: many(attachments),
}));

export const attachmentsRelations = relations(attachments, ({ one }) => ({
  account: one(accounts, {
    fields: [attachments.accountId],
    references: [accounts.id],
  }),
  transaction: one(transactions, {
    fields: [attachments.transactionId],
    references: [transactions.id],
  }),
}));

export const budgetsRelations = relations(budgets, ({ one }) => ({
  account: one(accounts, {
    fields: [budgets.accountId],
    references: [accounts.id],
  }),
  category: one(categories, {
    fields: [budgets.categoryId],
    references: [categories.id],
  }),
}));

export const savingGoalsRelations = relations(savingGoals, ({ one }) => ({
  account: one(accounts, {
    fields: [savingGoals.accountId],
    references: [accounts.id],
  }),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  user: one(users, {
    fields: [devices.userId],
    references: [users.id],
  }),
  syncLogs: many(syncLogs),
}));

export const syncLogsRelations = relations(syncLogs, ({ one }) => ({
  user: one(users, {
    fields: [syncLogs.userId],
    references: [users.id],
  }),
  device: one(devices, {
    fields: [syncLogs.deviceId],
    references: [devices.id],
  }),
}));

export const settingsRelations = relations(settings, ({ one }) => ({
  user: one(users, {
    fields: [settings.userId],
    references: [users.id],
  }),
}));

export const authSessionsRelations = relations(authSessions, ({ one }) => ({
  // Optionnel: on pourrait lier à users si firebaseUid == users.id, mais c'est découplé pour le moment.
}));
