export interface Business {
  id: string;
  name: string;
  category: string;
  city: string;
  ownerWhatsapp: string;
  gstin: string | null;
  logoUrl: string | null;
  replyTone: string;
  replyLanguage: string;
  replySignature: string | null;
  autoReplyPositive: boolean;
  onboardingCompletedAt: string | null;
  verifiedAt: string | null;
  verifiedBy: 'google' | 'admin' | 'existing' | null;
  verificationRequestedAt: string | null;
  verificationRequestNote: string | null;
  google: { connected: boolean; email?: string | null; status?: string };
  counts: { locations: number; staff: number };
}

export interface Location {
  id: string;
  name: string;
  address: string | null;
  slug: string;
  googleLocationName: string | null;
  googlePlaceId?: string | null;
  googleReviewUrl: string | null;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string | null;
  locationId: string | null;
  active: boolean;
  mobileLink: string;
}

export interface GoogleLocation {
  googleAccountName: string;
  googleLocationName: string;
  title: string;
  address: string;
  reviewUrl: string | null;
  linkedLocationId: string | null;
}
