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
  "0009_admin_restore_usage.sql",
  "0010_usage_sync_batches.sql",
  "0011_outbox_owner.sql",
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

test("migrations 0000-0010 apply cleanly on a fresh DB", () => {
  const tmp = path.join(os.tmpdir(), `ajiya-mig-${Date.now()}-${Math.random()}.db`);
  const db = new DatabaseSync(tmp);
  db.exec("PRAGMA synchronous = OFF;"); // throwaway file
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
    for (const table of [
      "app_settings",
      "app_versions",
      "app_announcements",
      "announcement_dismissals",
      "users_usages",
      "usage_sync_batches",
      "restore_points",
      "restore_point_operations",
      "admin_authorizations",
    ]) {
      assert.ok(tables.includes(table), `missing table ${table}`);
    }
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
      "idx_app_settings_app_id",
      "idx_app_settings_last_synced",
      "idx_app_versions_platform_channel",
      "idx_app_versions_unique",
      "idx_app_announcements_enabled",
      "idx_announcement_dismissals_unique",
      "idx_users_usages_sync",
      "idx_users_usages_firebase",
      "idx_users_usages_installation",
      "idx_usage_sync_batches_uid_sequence",
      "idx_usage_sync_batches_state_created",
      "idx_restore_points_created",
      "idx_restore_points_type_status",
      "idx_restore_points_user",
      "idx_restore_point_operations_rp",
      "idx_admin_authorizations_uid",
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
  db.exec("PRAGMA synchronous = OFF;"); // throwaway file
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

test("migration 0009 upgrades from 0008 preserving data and defaults", () => {
  const tmp = path.join(os.tmpdir(), `ajiya-mig-0009-${Date.now()}-${Math.random()}.db`);
  const db = new DatabaseSync(tmp);
  db.exec("PRAGMA synchronous = OFF;"); // throwaway file
  db.exec("PRAGMA foreign_keys = ON;");
  const now = Math.floor(Date.now() / 1000);
  const ins = (table: string, obj: Record<string, unknown>) => {
    const ks = Object.keys(obj);
    const vs = Object.values(obj);
    db.prepare(`INSERT INTO ${table}(${ks.join(",")}) VALUES(${ks.map(() => "?").join(",")})`).run(
      ...(vs as any[])
    );
  };
  try {
    applyMigrations(db, MIGRATIONS.slice(0, 9)); // 0000-0008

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
    });

    // Applying 0009 is additive and idempotent.
    applyMigrations(db, MIGRATIONS.slice(9));
    applyMigrations(db, MIGRATIONS.slice(9, 11));

    assert.equal((db.prepare("select count(*) as c from users").get() as any).c, 1);
    assert.equal((db.prepare("select count(*) as c from accounts").get() as any).c, 1);
    assert.equal(
      (db.prepare("select title from transactions where id='t1'").get() as any).title,
      "Lunch"
    );

    // Every new table accepts rows with its defaults.
    ins("app_settings", { id: "global", created_at: now, updated_at: now });
    const settings = db
      .prepare(
        "select app_id, maintenance_mode, maintenance_enabled, maintenance_allow_offline, maintenance_allow_admin, force_update, announcement_enabled, config_version from app_settings where id='global'"
      )
      .get() as any;
    assert.equal(settings.app_id, "ajiyata");
    assert.equal(settings.maintenance_mode, "full");
    assert.equal(settings.maintenance_enabled, 0);
    assert.equal(settings.maintenance_allow_offline, 1);
    assert.equal(settings.maintenance_allow_admin, 1);
    assert.equal(settings.force_update, 0);
    assert.equal(settings.announcement_enabled, 0);
    assert.equal(settings.config_version, 1);

    ins("app_versions", {
      id: "v1",
      version: "2.0.0",
      build_number: 1,
      platform: "android",
      title: "Release",
      is_published: 1,
      created_at: now,
      updated_at: now,
    });
    assert.throws(() =>
      ins("app_versions", {
        id: "v2",
        version: "2.0.0",
        build_number: 1,
        platform: "android",
        release_channel: "production",
        title: "Duplicate",
        created_at: now,
        updated_at: now,
      })
    );

    ins("app_announcements", {
      id: "ann1",
      title: "Hello",
      description: "World",
      created_at: now,
      updated_at: now,
    });
    ins("announcement_dismissals", {
      id: "d1",
      announcement_id: "ann1",
      revision: 1,
      device_id: "dev1",
      dismissed_at: now,
    });
    ins("users_usages", {
      id: "event1",
      installation_id: "install1",
      device_id: "dev1",
      platform: "android",
      app_version: "2.0.0",
      opened_at: now,
      created_at: now,
    });
    ins("restore_points", {
      id: "rp1",
      name: "Backup",
      created_at: now,
      updated_at: now,
      app_version: "2.0.0",
      schema_version: 9,
      format_version: 1,
    });
    ins("restore_point_operations", {
      id: "op1",
      operation: "create",
      created_at: now,
    });
    ins("admin_authorizations", {
      id: "auth1",
      uid: "uid-1",
      verified_at: now,
      expires_at: now + 3600,
      created_at: now,
      updated_at: now,
    });
    ins("usage_sync_batches", {
      id: "batch1",
      firebase_uid: "uid-1",
      sequence: 1,
      state: "pending",
      opens: 3,
      sessions: 3,
      last_open_at: now,
      last_active_at: now,
      installation_id: "install1",
      platform: "android",
      app_version: "2.0.0",
      created_at: now,
      updated_at: now,
    });

    const counts = db
      .prepare(
        "select (select count(*) from users_usages) as usages, (select count(*) from restore_points) as points, (select count(*) from admin_authorizations) as admins"
      )
      .get() as any;
    assert.deepEqual({ ...counts }, { usages: 1, points: 1, admins: 1 });
  } finally {
    db.close();
    try {
      fs.unlinkSync(tmp);
    } catch {}
  }
});

test("migration 0009 source is additive and registered in journal/migrations.js", () => {
  const sql = fs.readFileSync("drizzle/0009_admin_restore_usage.sql", "utf8");
  assert.equal(/\bDROP\s+TABLE\b/i.test(sql), false);
  assert.equal(/\bALTER\s+TABLE\b/i.test(sql), false);
  assert.equal(/\bDELETE\s+FROM\b/i.test(sql), false);
  const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"));
  assert.ok(journal.entries.some((e: any) => e.tag === "0009_admin_restore_usage"));
  const migrationsJs = fs.readFileSync("drizzle/migrations.js", "utf8");
  assert.match(migrationsJs, /import m0009 from '\.\/0009_admin_restore_usage\.sql'/);
  assert.match(migrationsJs, /m0009/);
});

test("migration 0010 source is additive and registered in journal/migrations.js", () => {
  const sql = fs.readFileSync("drizzle/0010_usage_sync_batches.sql", "utf8");
  assert.equal(/\bDROP\s+TABLE\b/i.test(sql), false);
  assert.equal(/\bALTER\s+TABLE\b/i.test(sql), false);
  assert.equal(/\bDELETE\s+FROM\b/i.test(sql), false);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS `usage_sync_batches`/);
  const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"));
  assert.ok(journal.entries.some((e: any) => e.tag === "0010_usage_sync_batches"));
  const migrationsJs = fs.readFileSync("drizzle/migrations.js", "utf8");
  assert.match(migrationsJs, /import m0010 from '\.\/0010_usage_sync_batches\.sql'/);
  assert.match(migrationsJs, /m0010/);
});
