import type { BusinessCategory } from '@platform/shared';

export const CATEGORY_LABELS: Record<BusinessCategory, string> = {
  clinic: 'Clinic',
  dentist: 'Dental clinic',
  restaurant: 'Restaurant or café',
  salon: 'Salon or spa',
  gym: 'Gym or fitness studio',
  coaching: 'Coaching centre',
  hotel: 'Hotel',
  showroom: 'Showroom',
  car_service: 'Car service centre',
  other: 'Something else',
};

export const REQUEST_STATUS: Record<string, { label: string; tone: 'muted' | 'info' | 'good' | 'bad' }> = {
  scheduled: { label: 'Scheduled', tone: 'muted' },
  sent: { label: 'Sent', tone: 'muted' },
  delivered: { label: 'Delivered', tone: 'info' },
  opened: { label: 'Opened', tone: 'info' },
  rated: { label: 'Rated', tone: 'info' },
  reviewed: { label: 'Went to Google', tone: 'good' },
  feedback: { label: 'Private feedback', tone: 'bad' },
  failed: { label: 'Not delivered', tone: 'bad' },
};

export function formatPhone(e164: string) {
  return e164.startsWith('91') && e164.length === 12 ? `+91 ${e164.slice(2, 7)} ${e164.slice(7)}` : `+${e164}`;
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
