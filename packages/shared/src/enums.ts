export const MEMBER_ROLES = ['owner', 'admin', 'manager'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const BUSINESS_CATEGORIES = [
  'clinic',
  'dentist',
  'restaurant',
  'salon',
  'gym',
  'coaching',
  'hotel',
  'showroom',
  'car_service',
  'other',
] as const;
export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export const REPLY_TONES = ['warm', 'professional', 'friendly', 'formal'] as const;
export type ReplyTone = (typeof REPLY_TONES)[number];

export const REPLY_LANGUAGES = ['en', 'hi', 'hinglish'] as const;
export type ReplyLanguage = (typeof REPLY_LANGUAGES)[number];
