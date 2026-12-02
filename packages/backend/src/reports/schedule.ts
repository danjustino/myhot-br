// The daily's schedule, set in the admin: the time the day's issue first comes out, and the times later
// that day it is written again so it also carries what was published since (compose.ts composeDueReports).
import { EDITION_TIMES } from "@aihot/site";
import { sql } from "../db.ts";
import { audit } from "../audit.ts";

export type DailySchedule = { first: string; refresh: string[] };

const KEY = "reports.daily_schedule";
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function dailySchedule(): Promise<DailySchedule> {
  const [row] = await sql<{ value: Partial<DailySchedule> }[]>`SELECT value FROM settings WHERE key = ${KEY}`;
  const first = row?.value.first && TIME.test(row.value.first) ? row.value.first : EDITION_TIMES.daily;
  const refresh = (row?.value.refresh ?? []).filter((t) => TIME.test(t) && t > first);
  return { first, refresh };
}

/** Refresh times are kept sorted and unique, and only later in the day than the first edition. */
export function normalizeSchedule(input: { first?: unknown; refresh?: unknown }): DailySchedule {
  const first = String(input.first ?? "").trim();
  if (!TIME.test(first)) throw new Error("Horário do primeiro resumo inválido; use HH:MM, por exemplo 07:00");
  const list = Array.isArray(input.refresh) ? input.refresh : [];
  const refresh = [...new Set(list.map((t) => String(t).trim()).filter(Boolean))].sort();
  const bad = refresh.find((t) => !TIME.test(t));
  if (bad) throw new Error(`Horário de atualização inválido: ${bad}`);
  const early = refresh.find((t) => t <= first);
  if (early) throw new Error(`A atualização das ${early} precisa ser depois do primeiro resumo (${first})`);
  return { first, refresh };
}

export async function setDailySchedule(input: { first?: unknown; refresh?: unknown }, actor: string): Promise<DailySchedule> {
  const next = normalizeSchedule(input);
  const before = await dailySchedule();
  await sql`INSERT INTO settings (key, value, updated_by) VALUES (${KEY}, ${sql.json(next)}, ${actor})
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(actor, "settings.daily_schedule", `settings:${KEY}`, null, before, next);
  return next;
}
