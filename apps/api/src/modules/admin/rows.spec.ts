import { isoRows } from './rows';

describe('isoRows', () => {
  it('converts Postgres timestamps to ISO and leaves other text alone', () => {
    const [r] = isoRows([{ a: '2026-11-30 18:00:04.854814+00', b: '2026-11-30 23:30:00+05:30', c: 'hello', d: 3 }]);
    expect(r).toEqual({ a: '2026-11-30T18:00:04.854Z', b: '2026-11-30T18:00:00.000Z', c: 'hello', d: 3 });
  });
});
