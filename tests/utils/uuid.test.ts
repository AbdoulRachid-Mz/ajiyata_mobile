import test from "node:test";
import assert from "node:assert/strict";

import { generateUUID, getCurrentTimestamp } from "../../src/utils/uuid.ts";

test("generateUUID returns a valid UUID v4-shaped string", () => {
  const id = generateUUID();
  assert.match(
    id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    "UUID v4 pattern expected"
  );
});

test("generateUUID produces unique ids", () => {
  const ids = new Set(Array.from({ length: 100 }, () => generateUUID()));
  assert.equal(ids.size, 100);
});

test("getCurrentTimestamp returns a Date instance", () => {
  const now = getCurrentTimestamp();
  assert.ok(now instanceof Date);
  assert.ok(!Number.isNaN(now.getTime()));
});
