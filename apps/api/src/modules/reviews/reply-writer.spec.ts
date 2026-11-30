import type { AiService } from '@platform/core';
import { ReplyWriter } from './reply-writer';

describe('ReplyWriter guardrails', () => {
  const writer = new ReplyWriter({} as AiService);

  it('accepts a normal reply', () => {
    expect(writer.check('Thank you Neha ji! See you at your next check-up.\n— Team Sharma Dental', 'great', true)).toBeNull();
  });

  it('rejects links, emails and phone numbers', () => {
    expect(writer.check('Visit https://x.com', '', false)).toMatch(/link/);
    expect(writer.check('Mail us at a@b.com', '', false)).toMatch(/email/);
    expect(writer.check('Call us on 98765 43210', '', false)).toMatch(/phone/);
  });

  it('rejects offers the customer never mentioned', () => {
    expect(writer.check('Get 20% off on your next visit!', 'nice place', false)).toMatch(/offer/);
    expect(writer.check('Glad you liked the free parking.', 'free parking was great', false)).toBeNull();
  });

  it('rejects medical claims only for healthcare businesses', () => {
    expect(writer.check('Our treatment is painless and guaranteed.', '', true)).toMatch(/medical/);
    expect(writer.check('Our massage is painless and guaranteed to relax you.', '', false)).toBeNull();
  });
});
