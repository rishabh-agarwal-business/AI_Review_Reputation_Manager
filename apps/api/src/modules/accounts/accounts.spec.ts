import { billPhotoSchema, command, daysBetween, isStop, prettyDate } from './bill-reader';
import { PartyBalance, summarize } from './ledger.service';
import { dueForReminder } from './reminders';

const at = (date: string) => new Date(`${date}T10:00:00Z`);

describe('summarize', () => {
  it('settles the oldest bills first', () => {
    const s = summarize([
      { kind: 'bill', amountPaise: 1000_00, date: '2026-11-01', createdAt: at('2026-11-01') },
      { kind: 'bill', amountPaise: 500_00, date: '2026-11-20', createdAt: at('2026-11-20') },
      { kind: 'payment', amountPaise: 1200_00, date: '2026-12-01', createdAt: at('2026-12-01') },
    ]);
    expect(s).toMatchObject({ billed: 1500_00, paid: 1200_00, balance: 300_00, oldestUnpaid: '2026-11-20' });
  });

  it('has no unpaid bill when everything is paid', () => {
    const s = summarize([
      { kind: 'bill', amountPaise: 1000_00, date: '2026-11-01', createdAt: at('2026-11-01') },
      { kind: 'payment', amountPaise: 1000_00, date: '2026-11-05', createdAt: at('2026-11-05') },
    ]);
    expect(s).toMatchObject({ balance: 0, oldestUnpaid: null });
  });
});

describe('dueForReminder', () => {
  const rules = { firstAfterDays: 7, everyDays: 7, maxReminders: 3 };
  const party = (over: Partial<PartyBalance> = {}): PartyBalance =>
    ({
      id: 'p',
      tenantId: 't',
      name: 'Ramesh',
      phone: '919876543210',
      remindersPaused: false,
      pausedReason: null,
      lastRemindedAt: null,
      remindersSent: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      billed: 2500_00,
      paid: 0,
      balance: 2500_00,
      oldestUnpaid: '2026-12-01',
      lastEntryAt: null,
      ...over,
    }) as PartyBalance;
  const now = new Date('2026-12-20T05:30:00Z');

  it('reminds once the oldest unpaid bill is old enough', () => {
    expect(dueForReminder(party(), rules, '2026-12-20', now)).toBe(true);
    expect(dueForReminder(party({ oldestUnpaid: '2026-12-15' }), rules, '2026-12-20', now)).toBe(false);
  });

  it('waits between reminders, with an hour of slack', () => {
    expect(dueForReminder(party({ lastRemindedAt: new Date('2026-12-15T05:30:00Z') }), rules, '2026-12-20', now)).toBe(false);
    expect(dueForReminder(party({ lastRemindedAt: new Date('2026-12-13T05:45:00Z') }), rules, '2026-12-20', now)).toBe(true);
  });

  it('never reminds without a number, when paused, after the limit, or when nothing is due', () => {
    expect(dueForReminder(party({ phone: null }), rules, '2026-12-20', now)).toBe(false);
    expect(dueForReminder(party({ remindersPaused: true }), rules, '2026-12-20', now)).toBe(false);
    expect(dueForReminder(party({ remindersSent: 3 }), rules, '2026-12-20', now)).toBe(false);
    expect(dueForReminder(party({ balance: 0, oldestUnpaid: null }), rules, '2026-12-20', now)).toBe(false);
  });
});

describe('WhatsApp commands', () => {
  it('knows the quick commands and STOP', () => {
    expect(command('Hisaab')).toBe('balance');
    expect(command(' undo ')).toBe('undo');
    expect(command('Ramesh 2500 udhaar')).toBeNull();
    expect(isStop('STOP')).toBe(true);
    expect(isStop('stop sending this')).toBe(false);
  });
});

describe('billPhotoSchema', () => {
  it('cleans what the model reads off a bill', () => {
    const r = billPhotoSchema.parse({ isBill: true, direction: 'theirs_to_pay', party: 'Sharma Traders', partyPhone: null, amount: '₹12,450', date: '12/03/2026', billNumber: 'A-17', paid: false, summary: 'cement' });
    expect(r).toMatchObject({ amount: 12450, date: null, party: 'Sharma Traders' });
    expect(billPhotoSchema.parse({ isBill: false, direction: 'whatever' }).direction).toBe('unclear');
  });
});

describe('dates', () => {
  it('counts days and prints Indian dates', () => {
    expect(daysBetween('2026-11-30', '2026-12-20')).toBe(20);
    expect(prettyDate('2026-12-05')).toBe('5 Dec 2026');
  });
});
