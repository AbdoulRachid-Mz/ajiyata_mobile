import test from "node:test";
import assert from "node:assert/strict";
import { NO_LIMIT, resolvePage } from "@/lib/pagination";

test("everything is returned unless a page size is asked for", () => {
  assert.deepEqual(resolvePage(), { page: 1, limit: NO_LIMIT });
  assert.deepEqual(resolvePage({ page: 3, limit: 50 }), { page: 3, limit: 50 });
  assert.deepEqual(resolvePage({ page: -1, limit: -5 }), { page: 1, limit: 1 });
});
