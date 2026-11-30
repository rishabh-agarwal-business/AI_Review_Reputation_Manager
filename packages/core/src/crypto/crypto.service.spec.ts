import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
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
});
