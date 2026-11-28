// Scheduled jobs (wrangler.toml [triggers]):
//   "17 3 * * *"  daily: delete search-log rows older than 180 days
//   "0 6 1 * *"   monthly: write last month's CSV to R2 exports/YYYY-MM.csv

import { exportRows, monthOf, monthRange, purgeOlderThan, shiftMonth } from "./admin-queries";
import { toCsv } from "./csv";
import type { Env, ScheduledControllerLike } from "./env";

export const RETENTION_DAYS = 180;
export const CRON_RETENTION = "17 3 * * *";
export const CRON_MONTHLY_EXPORT = "0 6 1 * *";

export const exportKey = (month: string) => `exports/${month}.csv`;

export async function writeMonthlyExport(env: Env, month: string): Promise<{ key: string; rows: number }> {
  const range = monthRange(month)!;
  const rows = await exportRows(env.DB, range);
  const key = exportKey(month);
  await env.INDEX.put(key, toCsv(rows), { httpMetadata: { contentType: "text/csv; charset=utf-8" } });
  return { key, rows: rows.length };
}

export async function runScheduled(controller: ScheduledControllerLike, env: Env): Promise<void> {
  if (controller.cron === CRON_RETENTION) {
    await purgeOlderThan(env.DB, RETENTION_DAYS, controller.scheduledTime);
  } else if (controller.cron === CRON_MONTHLY_EXPORT) {
    const last = shiftMonth(monthOf(controller.scheduledTime), -1);
    const { key, rows } = await writeMonthlyExport(env, last);
    console.log(`monthly export: ${rows} searches → ${key}`);
  }
}
