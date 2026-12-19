import { parseInbound } from '@platform/core';
import { parseCatalogText } from './agent-config.service';
import { AgentContext, amountsIn, buildAgentPrompt, checkReply, matchLines, orderNoticeLine, orderTotal } from './agent-prompt';

const ctx = (over: Partial<AgentContext> = {}): AgentContext => ({
  businessName: 'Pumping Power Gym',
  category: 'gym',
  city: 'Rudrapur',
  about: 'Open 6am–10pm, Sunday closed. Near Gandhi Park.',
  language: 'hinglish',
  takes: 'both',
  paymentInfo: null,
  customerName: 'Amit',
  catalog: [
    { id: 'a', name: 'Monthly membership', description: null, category: 'Plans', pricePaise: 1_500_00, unit: 'per month', available: true },
    { id: 'b', name: 'Personal training', description: null, category: 'Plans', pricePaise: 4_000_00, unit: 'per month', available: true },
    { id: 'c', name: 'Protein shake', description: null, category: 'Cafe', pricePaise: 120_00, unit: null, available: true },
    { id: 'd', name: 'Diet plan', description: null, category: 'Plans', pricePaise: null, unit: null, available: true },
  ],
  history: [{ author: 'customer', text: 'membership kitne ki hai?' }],
  ...over,
});

describe('amountsIn', () => {
  it('reads rupee amounts written in different ways', () => {
    expect(amountsIn('Fees ₹1,500 per month, PT Rs. 4000 and shake 120 rupaye')).toEqual([150000, 400000, 12000]);
    expect(amountsIn('No price here, call 9876543210')).toEqual([]);
  });
});

describe('checkReply', () => {
  it('accepts catalogue prices, quantities and basket totals', () => {
    expect(checkReply({ reply: 'Monthly membership ₹1,500 hai ji', action: 'none' }, ctx())).toBeNull();
    expect(checkReply({ reply: '3 shakes = ₹360', action: 'none' }, ctx())).toBeNull();
    expect(checkReply({ reply: 'Monthly membership + Personal training = ₹5,500', action: 'none' }, ctx())).toBeNull();
  });

  it('rejects prices the catalogue does not have', () => {
    expect(checkReply({ reply: 'Aaj offer hai, sirf ₹999!', action: 'none' }, ctx())).toMatch(/₹999/);
  });

  it('allows an amount the customer wrote', () => {
    const c = ctx({ history: [{ author: 'customer', text: 'mera budget ₹2,000 hai' }] });
    expect(checkReply({ reply: '₹2,000 mein Monthly membership aa jayegi', action: 'none' }, c)).toBeNull();
  });

  it('needs items for an order and respects what the business takes', () => {
    expect(checkReply({ reply: 'Done', action: 'order', order: { items: [] } }, ctx())).toMatch(/needs order.items/);
    const items = [{ name: 'Protein shake', qty: 2 }];
    expect(checkReply({ reply: 'Done', action: 'order', order: { items } }, ctx({ takes: 'bookings' }))).toMatch(/does not take orders/);
    expect(checkReply({ reply: 'Done', action: 'order', order: { items } }, ctx())).toBeNull();
  });
});

describe('matchLines and orderTotal', () => {
  it('matches loosely written names to the catalogue and totals known prices', () => {
    const lines = matchLines([{ name: 'protein shakes', qty: 2 }, { name: 'diet plan', qty: 1 }, { name: 'Yoga mat', qty: 1 }], ctx().catalog);
    expect(lines.map((l) => l.catalogItemId)).toEqual(['c', 'd', null]);
    expect(orderTotal(lines)).toBe(240_00);
  });
});

describe('buildAgentPrompt', () => {
  it('includes the facts and rules the assistant must follow', () => {
    const { system, prompt } = buildAgentPrompt(ctx());
    expect(system).toContain('Pumping Power Gym');
    expect(system).toMatch(/Never invent prices/);
    expect(prompt).toContain('Monthly membership | ₹1,500 per month');
    expect(prompt).toContain('Diet plan | price on request');
    expect(prompt).toContain('Customer: membership kitne ki hai?');
  });
});

describe('orderNoticeLine', () => {
  it('follows the customer’s language', () => {
    expect(orderNoticeLine('order', 7, 'hinglish', 'haan confirm kar do')).toContain('Aapka order #7');
    expect(orderNoticeLine('booking', 3, 'hinglish', 'Yes please confirm')).toContain('Your booking #3');
    expect(orderNoticeLine('order', 9, 'hinglish', 'हाँ कर दीजिए')).toContain('#9');
  });
});

describe('parseCatalogText', () => {
  it('reads a pasted price list', () => {
    const { items } = parseCatalogText('Monthly membership - 1500 per month\n• Protein shake ₹120\nPT | 4,000 | per month\nDiet plan\n\n');
    expect(items).toEqual([
      { name: 'Monthly membership', pricePaise: 150000, unit: 'per month', available: true },
      { name: 'Protein shake', pricePaise: 12000, unit: null, available: true },
      { name: 'PT', pricePaise: 400000, unit: 'per month', available: true },
      { name: 'Diet plan', pricePaise: null, unit: null, available: true },
    ]);
  });
});

describe('parseInbound', () => {
  it('flattens Meta message shapes', () => {
    expect(parseInbound({ from: '91', id: 'w1', type: 'text', text: { body: 'hi' } })).toMatchObject({ type: 'text', text: 'hi', providerMessageId: 'w1' });
    expect(parseInbound({ from: '91', id: 'w2', type: 'image', image: { id: 'm1', mime_type: 'image/jpeg', caption: 'bill' } })).toMatchObject({
      type: 'image',
      text: 'bill',
      mediaId: 'm1',
      mediaMime: 'image/jpeg',
    });
    expect(parseInbound({ from: '91', id: 'w3', type: 'interactive', interactive: { button_reply: { id: 'yes', title: 'Confirm' } } })).toMatchObject({ type: 'interactive', text: 'Confirm' });
    expect(parseInbound({ from: '91', id: 'w4', type: 'sticker' })).toMatchObject({ type: 'unsupported' });
  });
});
