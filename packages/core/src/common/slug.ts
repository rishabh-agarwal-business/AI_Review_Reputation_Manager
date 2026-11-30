import { randomBytes } from 'node:crypto';

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/** Readable slug with a short random suffix, e.g. "sharma-dental-k3x9". */
export function uniqueSlug(input: string): string {
  const base = slugify(input) || 'biz';
  const suffix = randomBytes(3).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, 'x');
  return `${base}-${suffix}`;
}
