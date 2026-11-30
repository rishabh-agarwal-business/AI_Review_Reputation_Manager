/**
 * Normalises a phone number to E.164 digits without "+", defaulting to India (91).
 * "98765 43210" -> "919876543210", "+1 415 555 0100" -> "14155550100". Returns null if invalid.
 */
export function normalizePhone(input: string, defaultCountry = '91'): string | null {
  const trimmed = input.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (!trimmed.startsWith('+')) {
    digits = digits.replace(/^0+/, '');
    if (digits.length === 10) digits = defaultCountry + digits;
  }
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}

export function maskPhone(e164: string): string {
  return e164.length > 6 ? `+${e164.slice(0, e164.length - 10)} •••••${e164.slice(-5)}` : e164;
}
