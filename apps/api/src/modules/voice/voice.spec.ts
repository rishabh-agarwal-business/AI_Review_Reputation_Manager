import { CHUNK_BYTES, FRAME_BYTES, FrameChunker, msOf } from './audio';
import { defaultGreeting, voiceInstructions, voiceTools } from './voice-prompt';
import { streamAuthorized } from './voice.gateway';

describe('FrameChunker', () => {
  it('hands out 100 ms chunks and pads the tail to whole 20 ms frames', () => {
    const c = new FrameChunker();
    expect(c.push(Buffer.alloc(3000))).toHaveLength(0);
    const out = c.push(Buffer.alloc(3000));
    expect(out.map((b) => b.length)).toEqual([CHUNK_BYTES]);
    const tail = c.flush()!;
    expect(tail.length).toBe(FRAME_BYTES * 2); // 1,200 bytes left → two frames
    expect(tail.subarray(1200).every((b) => b === 0)).toBe(true);
    expect(c.flush()).toBeNull();
    expect(msOf(CHUNK_BYTES)).toBe(100);
  });
});

describe('streamAuthorized', () => {
  const header = (s: string) => `Basic ${Buffer.from(s).toString('base64')}`;
  it('accepts only the configured credentials', () => {
    expect(streamAuthorized(header('exotel:pw'), 'exotel', 'pw')).toBe(true);
    expect(streamAuthorized(header('exotel:nope'), 'exotel', 'pw')).toBe(false);
    expect(streamAuthorized(undefined, 'exotel', 'pw')).toBe(false);
    expect(streamAuthorized(header(':'), undefined, undefined)).toBe(false);
  });
});

describe('voice prompt', () => {
  const ctx = {
    businessName: 'Glow Salon',
    category: 'salon',
    city: 'Rudrapur',
    about: 'Open 10–8',
    greeting: null,
    catalog: [
      { name: 'Haircut', pricePaise: 30000, unit: null, available: true },
      { name: 'Old offer', pricePaise: 100, unit: null, available: false },
    ],
    takes: 'both' as const,
    transfer: false,
    nowText: 'Sunday, 20 December, 11:00 am',
  };
  it('lists only available items and leaves out transfer when it is off', () => {
    const text = voiceInstructions(ctx);
    expect(text).toContain('Haircut: ₹300');
    expect(text).not.toContain('Old offer');
    expect(voiceTools(ctx).map((t) => t.name)).toEqual(['book_appointment', 'take_message', 'end_call']);
    expect(voiceTools({ transfer: true, takes: 'none' }).map((t) => t.name)).toEqual(['take_message', 'end_call', 'transfer_to_person']);
    expect(defaultGreeting('Glow Salon')).toContain('Glow Salon');
  });
});
