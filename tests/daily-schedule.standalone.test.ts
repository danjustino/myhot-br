import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSchedule } from "@aihot/backend/reports/schedule";

test("the daily schedule keeps refresh times sorted, unique and after the first edition", () => {
  assert.deepEqual(normalizeSchedule({ first: "07:00", refresh: ["18:00", "12:00", "12:00", " "] }), { first: "07:00", refresh: ["12:00", "18:00"] });
  assert.deepEqual(normalizeSchedule({ first: "07:00" }), { first: "07:00", refresh: [] });
  assert.throws(() => normalizeSchedule({ first: "7h" }), /HH:MM/);
  assert.throws(() => normalizeSchedule({ first: "07:00", refresh: ["25:00"] }), /inválido/);
  assert.throws(() => normalizeSchedule({ first: "07:00", refresh: ["06:30"] }), /depois do primeiro/);
});
