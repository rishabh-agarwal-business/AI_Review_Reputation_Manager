import { normalizePhone } from '@platform/shared';
import { z } from 'zod';

/** Today in India as YYYY-MM-DD. */
export function todayIST(now = new Date()) {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

const amount = z.preprocess((v) => (typeof v === 'string' ? Number(v.replace(/[₹,\s]|rs\.?/gi, '')) : v), z.number().positive().max(10_000_000).nullable());
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .catch(null);

export const billPhotoSchema = z.object({
  /** Is this a bill, invoice, challan or receipt at all? */
  isBill: z.boolean(),
  /** theirs_to_pay: the business issued it, the other side owes; ours_to_pay: a supplier's bill to the business. */
  direction: z.enum(['theirs_to_pay', 'ours_to_pay', 'unclear']).catch('unclear'),
  party: z.string().trim().max(120).nullable().catch(null),
  partyPhone: z.string().trim().max(20).nullable().catch(null),
  amount: amount.catch(null),
  date: isoDate,
  billNumber: z.string().trim().max(40).nullable().catch(null),
  /** Already paid on the bill (cash memo, "PAID" stamp). */
  paid: z.boolean().catch(false),
  /** One short line about what was sold. */
  summary: z.string().trim().max(160).nullable().catch(null),
});
export type BillPhoto = z.infer<typeof billPhotoSchema>;

export const ledgerTextSchema = z.object({
  intent: z.enum(['bill', 'payment', 'balance', 'other']),
  party: z.string().trim().max(120).nullable().catch(null),
  partyPhone: z.string().trim().max(20).nullable().catch(null),
  amount: amount.catch(null),
  date: isoDate,
  note: z.string().trim().max(160).nullable().catch(null),
});
export type LedgerText = z.infer<typeof ledgerTextSchema>;

export function billPhotoPrompt(businessName: string, today: string) {
  return {
    system: `You read photos of Indian bills, invoices, challans and kachcha (handwritten) bills for "${businessName}". Extract what is written; never guess. Amounts are in rupees. Dates are written day-first in India (12/03/26 is 12 March 2026).`,
    prompt: `Today is ${today}. Read this photo and return JSON with:
"isBill": true if it is a bill, invoice, challan, estimate or receipt;
"direction": "theirs_to_pay" if ${businessName} issued it to a customer (the business's name is the seller/from), "ours_to_pay" if another business issued it to ${businessName} (a supplier's bill), else "unclear";
"party": the OTHER side's name (the customer for theirs_to_pay, the supplier for ours_to_pay), as written; null if not written;
"partyPhone": the other side's phone number if printed, else null;
"amount": the final total to pay (grand total / net amount), a number; null if unreadable;
"date": the bill date as YYYY-MM-DD, else null;
"billNumber": the bill or invoice number, else null;
"paid": true only if it clearly says paid / cash / received in full;
"summary": a few words on what was sold, e.g. "cement 50 bags".`,
  };
}

export function ledgerTextPrompt(businessName: string, today: string, message: string) {
  return {
    system: `You turn short WhatsApp notes from the owner of "${businessName}" into account entries. The owner writes in Hindi, Hinglish or English. "udhaar", "baaki", "diya maal", "bill" mean the customer owes money (bill). "diye", "mile", "jama", "payment aaya", "received" mean money was received (payment). "hisaab", "kitna baaki", "balance", "list" ask for dues (balance).`,
    prompt: `Today is ${today}. Owner's message: """${message.slice(0, 500)}"""
Return JSON: "intent" ("bill" | "payment" | "balance" | "other"), "party" (the customer's name as written, or null), "partyPhone" (a phone number in the message, or null), "amount" (rupees, number, or null), "date" (YYYY-MM-DD if a date is given, else null), "note" (anything else useful, short, or null).`,
  };
}

/** Quick commands that need no AI. */
export function command(text: string): 'undo' | 'help' | 'balance' | null {
  const t = text.trim().toLowerCase();
  if (/^(undo|galat|cancel|delete last|hatao)$/.test(t)) return 'undo';
  if (/^(help|madad|\?|hi|hello|namaste)$/.test(t)) return 'help';
  if (/^(hisaab|hisab|balance|baaki|baki|list|dues|kitna baaki( hai)?)$/.test(t)) return 'balance';
  return null;
}

export function isStop(text: string | null | undefined) {
  return !!text && /^\s*(stop|unsubscribe|band karo|band|mat bhejo)\s*[.!]*\s*$/i.test(text);
}

export function cleanPhone(raw: string | null | undefined) {
  if (!raw) return null;
  return normalizePhone(raw);
}

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function prettyDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Whole days between two YYYY-MM-DD dates. */
export function daysBetween(fromIso: string, toIso: string) {
  return Math.floor((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

export const HELP_TEXT = `Rating Badhao accounts 📒
• Send a *photo of a bill* you gave a customer — I'll note who owes you.
• Or type: *Ramesh 2500 udhaar* (a bill) or *Ramesh ne 1000 diye* (a payment).
• Add a number to send reminders: *Ramesh 9876543210*
• *hisaab* — who owes you what
• *undo* — remove the last entry`;
