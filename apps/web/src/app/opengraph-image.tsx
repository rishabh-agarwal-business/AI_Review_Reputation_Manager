import { ImageResponse } from 'next/og';

export const alt = 'Rating Badhao: more Google reviews, every one answered';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const STAR = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z';

/** Share card for WhatsApp, LinkedIn and X: built at build time from the brand colours. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: 'linear-gradient(135deg, #312e81 0%, #1e1b4b 60%)', color: '#f5f6fb', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <svg width="72" height="72" viewBox="0 0 40 40">
            <rect width="40" height="40" rx="11" fill="#4f46e5" />
            <path d={STAR} transform="translate(3.6 4.2) scale(1.18)" fill="#f59e0b" />
            <circle cx="30.5" cy="30.5" r="7.5" fill="#ffffff" stroke="#4f46e5" strokeWidth="2.5" />
            <path d="M27.4 33.6l6-6M29 27.4h4.4v4.4" fill="none" stroke="#4338ca" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 700 }}>Rating Badhao</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', gap: 10, marginBottom: 28 }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <svg key={i} width="52" height="52" viewBox="0 0 24 24">
                <path d={STAR} fill="#f59e0b" />
              </svg>
            ))}
          </div>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, maxWidth: 950 }}>More Google reviews. Every one answered.</div>
          <div style={{ fontSize: 32, marginTop: 24, color: '#c7c9e8' }}>WhatsApp review requests, AI replies in Hindi and Hinglish, instant bad-review alerts.</div>
        </div>
      </div>
    ),
    size,
  );
}
