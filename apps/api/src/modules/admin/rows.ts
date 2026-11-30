const PG_TIMESTAMP = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d+)?([+-]\d\d(:\d\d)?)?$/;

/** Raw SQL rows return timestamps as Postgres text ("2026-11-30 18:00:04.85+00"); turn them into ISO strings. */
export function isoRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  for (const row of rows) {
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === 'string' && PG_TIMESTAMP.test(v)) {
        const s = v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00');
        const d = new Date(s);
        if (!Number.isNaN(d.getTime())) (row as Record<string, unknown>)[k] = d.toISOString();
      }
    }
  }
  return rows;
}
