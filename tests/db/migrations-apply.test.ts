import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const MIGRATIONS = [
  "0000_broken_dragon_man.sql",
  "0001_overconfident_galactus.sql",
  "0002_soft_the_stranger.sql",
  "0003_identity_link.sql",
  "0004_sync_outbox.sql",
  "0005_categories_hybrid.sql",
  "0006_saving_goal_entries.sql",
  "0007_perf_indexes.sql",
  "0008_account_transfers.sql",
];

function applyMigrations(db: DatabaseSync, list: string[]) {
  for (const name of list) {
    const sql = fs.readFileSync(path.join("drizzle", name), "utf8");
    const parts = sql
      .split(/--> statement-breakpoint/)
      .map((s) => s.trim())
      .filter(Boolean);
    db.exec("BEGIN");
    for (const stmt of parts) db.exec(stmt);
    db.exec("COMMIT");
  }
}

function tableInfo(db: DatabaseSync, table: string) {
  return db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
}
function hasColumn(db: DatabaseSync, table: string, col: string) {
  return tableInfo(db, table).some((c) => c.name === col);
}

test("migrations 0000-0007 apply cleanly on a fresh DB", () => {
  const tmp = path.join(os.tmpdir(), `ajiya-mig-${Date.now()}-${Math.random()}.db`);
  const db = new DatabaseSync(tmp);
  db.exec("PRAGMA foreign_keys = ON;");
  try {
    applyMigrations(db, MIGRATIONS);

    const tables = (
      db
        .prepare(
          "select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name"
        )
        .all() as Array<{ name: string }>
    ).map((r) => r.name);

    assert.ok(tables.includes("sync_outbox"));
    assert.ok(tables.includes("saving_goal_entries"));
    assert.ok(tables.includes("transfers"));
    assert.ok(hasColumn(db, "users", "firebase_uid"));
    for (const col of ["scope", "stable_key", "user_id", "is_active"]) {
      assert.ok(hasColumn(db, "categories", col), `categories.${col} missing`);
    }

    const indexes = (
      db
        .prepare(
          "select name, tbl_name from sqlite_master where type='index' and name not like 'sqlite_%'"
        )
        .all() as Array<{ name: string; tbl_name: string }>
    ).map((r) => r.name);
    for (const expected of [
      "users_firebase_uid_unique",
      "idx_outbox_status_created",
      "idx_outbox_status_next",
      "idx_categories_account_scope",
      "idx_categories_account_stable_key",
      "idx_saving_goal_entries_idempotency",
      "idx_saving_goal_entries_goal",
      "idx_tx_account_date",
      "idx_tx_account_category",
      "idx_tx_category",
      "idx_accounts_user_id",
      "idx_budgets_account_category",
      "idx_budgets_account_status",
      "idx_goals_account_status",
      "idx_attachments_account",
      "idx_attachments_transaction",
      "idx_transfers_user_date",
      "idx_transfers_source",
      "idx_transfers_dest",
      "idx_transfers_idempotency",
    ]) {
      assert.ok(indexes.includes(expected), `missing index ${expected}`);
    }
  } finally {
    db.close();
    try {
      fs.unlinkSync(tmp);
    } catch {}
  }
});

test("migrations preserve pre-0005 data (categories backfill + goal kept)", () => {
  const tmp = path.join(os.tmpdir(), `ajiya-mig-data-${Date.now()}-${Math.random()}.db`);
  const db = new DatabaseSync(tmp);
  db.exec("PRAGMA foreign_keys = ON;");
  const now = Date.now();
  const ins = (table: string, obj: Record<string, unknown>) => {
    const ks = Object.keys(obj);
    const vs = Object.values(obj);
    db.prepare(`INSERT INTO ${table}(${ks.join(",")}) VALUES(${ks.map(() => "?").join(",")})`).run(
      ...(vs as any[])
    );
  };
  try {
    applyMigrations(db, MIGRATIONS.slice(0, 5)); // through 0004

    ins("users", {
      id: "u1",
      created_at: now,
      updated_at: now,
      sync_status: "pending",
      device_id: "dev1",
      version: 1,
      metadata: "{}",
      name: "Test",
      phone_number: "+227",
      role: "user",
      default_currency: "XOF",
      account_type: "personal",
      is_synced: 0,
    });
    ins("accounts", {
      id: "a1",
      created_at: now,
      updated_at: now,
      sync_status: "pending",
      device_id: "dev1",
      version: 1,
      metadata: "{}",
      user_id: "u1",
      name: "Main",
      type: "personal",
      balance: 1000,
      currency: "XOF",
      is_active: 1,
    });
    ins("categories", {
      id: "c1",
      created_at: now,
      updated_at: now,
      sync_status: "pending",
      device_id: "dev1",
      version: 1,
      metadata: "{}",
      account_id: "a1",
      name: "Food",
      type: "expense",
      color: "#f00",
      icon: "food",
      is_default: 1,
    });
    ins("categories", {
      id: "c2",
      created_at: now,
      updated_at: now,
      sync_status: "pending",
      device_id: "dev1",
      version: 1,
      metadata: "{}",
      account_id: "a1",
      name: "Food",
      type: "expense",
      color: "#f00",
      icon: "food",
      is_default: 1,
    });
    ins("transactions", {
      id: "t1",
      created_at: now,
      updated_at: now,
      sync_status: "pending",
      device_id: "dev1",
      version: 1,
      metadata: "{}",
      account_id: "a1",
      type: "expense",
      amount: 500,
      currency: "XOF",
      title: "Lunch",
      date: now,
      category_id: "c1",
    });
    ins("saving_goals", {
      id: "g1",
      created_at: now,
      updated_at: now,
      sync_status: "pending",
      device_id: "dev1",
      version: 1,
      metadata: "{}",
      account_id: "a1",
      title: "Goal",
      target_amount: 10000,
      current_amount: 2500,
      deadline: now,
      status: "active",
    });

    applyMigrations(db, MIGRATIONS.slice(5)); // 0005-0007

    const cats = db
      .prepare("select id,name,scope,stable_key,is_active from categories order by id")
      .all() as any[];
    assert.equal(cats.length, 2);
    for (const c of cats) {
      assert.equal(c.scope, "account"); // backfilled default
      assert.equal(c.stable_key, null);
      assert.equal(c.is_active, 1);
    }
    // pre-existing rows preserved (dedupe is handled by app code, not migration)
    assert.equal(cats[0].name, "Food");
    assert.equal(cats[1].name, "Food");

    const goal = db.prepare("select current_amount from saving_goals where id='g1'").get() as any;
    assert.equal(goal.current_amount, 2500);

    // 0006 creates the ledger structure only; legacy opening baseline is materialized by app code.
    const entries = db.prepare("select * from saving_goal_entries").all() as any[];
    assert.equal(entries.length, 0);

    // tx still references its category after migration
    const tx = db.prepare("select category_id from transactions where id='t1'").get() as any;
    assert.equal(tx.category_id, "c1");
  } finally {
    db.close();
    try {
      fs.unlinkSync(tmp);
    } catch {}
  }
});
