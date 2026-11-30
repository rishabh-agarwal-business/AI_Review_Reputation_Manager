/** Read before Nest boots, to decide which modules to load (e.g. queue workers). */
export function workersEnabled(): boolean {
  const v = process.env.WORKERS_ENABLED;
  return v === undefined || v === 'true' || v === '1';
}
