import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'node:crypto';
import { CryptoService } from './crypto.service';

describe('CryptoService', () => {
  const svc = new CryptoService(new ConfigService({ ENCRYPTION_KEY: randomBytes(32).toString('base64') }));

  it('round-trips encryption', () => {
    const enc = svc.encrypt('1//refresh-token');
    expect(enc).not.toContain('refresh');
    expect(svc.decrypt(enc)).toBe('1//refresh-token');
  });

  it('rejects tampered ciphertext', () => {
    const [iv, tag, body] = svc.encrypt('secret').split('.');
    const tampered = [iv, tag, Buffer.from('other').toString('base64url') + body].join('.');
    expect(() => svc.decrypt(tampered)).toThrow();
  });

  it('signs and verifies payloads, rejecting tampering and expiry', () => {
    const token = svc.sign({ tid: 't1' }, 60);
    expect(svc.verify<{ tid: string }>(token)?.tid).toBe('t1');
    const [body, sig] = token.split('.');
    expect(svc.verify(`${body}x.${sig}`)).toBeNull();
    expect(svc.verify(svc.sign({ tid: 't1' }, -1))).toBeNull();
  });

  it('checks Cashfree-style webhook signatures: base64 HMAC over timestamp + raw body', () => {
    const body = '{"type":"SUBSCRIPTION_PAYMENT_SUCCESS","data":{"subscription_id":"rb_1"}}';
    const ts = '1765612345678';
    const sig = createHmac('sha256', 'secret').update(ts + body).digest('base64');
    expect(svc.verifyHmacSha256(ts + body, 'secret', sig, 'base64')).toBe(true);
    expect(svc.verifyHmacSha256(ts + body.replace('rb_1', 'rb_2'), 'secret', sig, 'base64')).toBe(false);
    expect(svc.verifyHmacSha256(ts + body, 'other', sig, 'base64')).toBe(false);
  });

  it('still checks hex signatures (Meta)', () => {
    const sig = createHmac('sha256', 'secret').update('payload').digest('hex');
    expect(svc.verifyHmacSha256('payload', 'secret', sig)).toBe(true);
  });
});
