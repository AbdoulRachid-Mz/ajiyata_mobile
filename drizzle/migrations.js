// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_broken_dragon_man.sql';
import m0001 from './0001_overconfident_galactus.sql';
import m0002 from './0002_soft_the_stranger.sql';
import m0003 from './0003_identity_link.sql';
import m0004 from './0004_sync_outbox.sql';
import m0005 from './0005_categories_hybrid.sql';
import m0006 from './0006_saving_goal_entries.sql';
import m0007 from './0007_perf_indexes.sql';
import m0008 from './0008_account_transfers.sql';
import m0009 from './0009_admin_restore_usage.sql';
import m0010 from './0010_usage_sync_batches.sql';
import m0011 from './0011_outbox_owner.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006,
m0007,
m0008,
m0009,
m0010,
m0011
    }
  }
  