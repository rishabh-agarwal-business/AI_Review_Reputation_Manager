import { Database, waConversations, waMessages, whatsappNumbers } from '@platform/core';
import { randomInt } from 'node:crypto';
import { calls, CallTurn, catalogItems, ledgerEntries, OrderLine, orders, parties, recoverySettings, salesAgentSettings, voiceSettings } from '../../db';

/**
 * Test content for the three add-ons on the smoke-test business (Sharma Dental Care): the WhatsApp sales agent
 * with chats and orders, accounts with dues and reminders, and the voice receptionist with a call log.
 * Nothing here reaches real customers: the WhatsApp number is a placeholder whose replies are simulated.
 */
export async function seedAddons(db: Database, tenantId: string, slug: string, encrypt: (s: string) => string) {
  const now = Date.now();
  const ago = (days: number, hours = 0, minutes = 0) => new Date(now - days * 86_400_000 - hours * 3_600_000 - minutes * 60_000);
  const isoDaysAgo = (days: number) => new Date(now + 330 * 60_000 - days * 86_400_000).toISOString().slice(0, 10);

  // ---- Sales agent: settings and catalogue -------------------------------------------------------
  await db.insert(salesAgentSettings).values({
    tenantId,
    enabled: true,
    language: 'hinglish',
    takes: 'both',
    paymentInfo: 'UPI: sharmadental@okicici (or cash / card at the clinic)',
    about: `Sharma Dental Care — 3 clinics:
• Civil Lines, Rudrapur (main clinic, near Gandhi Park)
• Kashipur Road, Rudrapur (opposite Metropolis Mall)
• Nainital Road, Haldwani
Timings: Mon–Sat 10 am to 8 pm, Sunday 10 am to 1 pm (Civil Lines only). Lunch 2–3 pm.
Doctors: Dr. Rakesh Sharma (BDS, MDS – root canal specialist), Dr. Anjali Sharma (orthodontist – braces and aligners), Dr. Vivek Negi (oral surgeon, Tue/Thu/Sat).
First consultation includes an X-ray if needed. Consultation fee is adjusted in the treatment cost if treatment starts the same week.
Braces and aligners on easy monthly instalments (no interest, 12 or 18 months).
Emergencies (severe pain, swelling, broken tooth): we see you the same day — call 05944 250 123.
Cashless with Star Health and Niva Bupa for eligible treatments. Bring the insurance card.
Parking available at Civil Lines and Kashipur Road.
Products (toothbrushes, mouthwash, toothpaste) can be picked up from any clinic or delivered free within Rudrapur on orders above ₹500.`,
  });

  const catalog: { name: string; price: number | null; unit?: string; category: string; description?: string; available?: boolean }[] = [
    { name: 'Consultation', price: 300, category: 'Treatments', description: 'Check-up with the dentist, X-ray if needed' },
    { name: 'Kids dental check-up', price: 200, category: 'Treatments', description: 'Up to 12 years, includes fluoride advice' },
    { name: 'Scaling and polishing', price: 1200, category: 'Treatments', description: 'Professional cleaning, about 40 minutes' },
    { name: 'Tooth filling (composite)', price: 1500, unit: 'per tooth', category: 'Treatments', description: 'Tooth-coloured filling' },
    { name: 'Root canal treatment (RCT)', price: 4500, unit: 'per tooth', category: 'Treatments', description: 'Usually 2 sittings, crown extra' },
    { name: 'Ceramic crown', price: 6000, unit: 'per tooth', category: 'Treatments' },
    { name: 'Zirconia crown', price: 12000, unit: 'per tooth', category: 'Treatments', description: 'Metal-free, most natural look' },
    { name: 'Tooth extraction', price: 800, unit: 'per tooth', category: 'Treatments' },
    { name: 'Wisdom tooth surgery', price: 5000, unit: 'per tooth', category: 'Treatments', description: 'By Dr. Vivek Negi, Tue/Thu/Sat' },
    { name: 'Teeth whitening', price: 8000, category: 'Treatments', description: 'In-clinic, one sitting of about an hour' },
    { name: 'Metal braces', price: 35000, unit: 'full treatment', category: 'Orthodontics', description: 'EMI available' },
    { name: 'Ceramic braces', price: 50000, unit: 'full treatment', category: 'Orthodontics', description: 'EMI available' },
    { name: 'Clear aligners', price: null, category: 'Orthodontics', description: 'Price after a 3D scan; EMI available' },
    { name: 'Dental implant', price: null, category: 'Treatments', description: 'Price after consultation and CBCT scan' },
    { name: 'Electric toothbrush (Oral-B Vitality)', price: 2499, category: 'Products' },
    { name: 'Sensitivity toothpaste', price: 210, category: 'Products' },
    { name: 'Antiseptic mouthwash 250 ml', price: 180, category: 'Products' },
    { name: 'Interdental brush pack', price: 350, category: 'Products', available: false },
  ];
  const items = await db
    .insert(catalogItems)
    .values(
      catalog.map((c) => ({
        tenantId,
        name: c.name,
        pricePaise: c.price == null ? null : c.price * 100,
        unit: c.unit ?? null,
        category: c.category,
        description: c.description ?? null,
        available: c.available ?? true,
      })),
    )
    .returning();
  const item = (name: string) => items.find((i) => i.name === name)!;
  const line = (name: string, qty = 1): OrderLine => ({ name, qty, pricePaise: item(name).pricePaise, catalogItemId: item(name).id });

  // A placeholder number: "smoke-" ids are never sent to Meta, so replies from Chats are simulated.
  const [number] = await db
    .insert(whatsappNumbers)
    .values({ tenantId, phoneNumberId: `smoke-${slug}`, displayPhone: '+91 90000 12345', accessTokenEnc: encrypt('smoke-test'), active: true })
    .returning();

  // ---- Chats -------------------------------------------------------------------------------------
  type Msg = [author: 'customer' | 'ai' | 'staff', text: string, minutesAfterStart: number];
  interface Chat {
    phone: string;
    name: string;
    startedDaysAgo: number;
    startHour: number;
    mode?: 'ai' | 'human';
    handoverReason?: string;
    unread?: number;
    messages: Msg[];
  }
  const chats: Chat[] = [
    {
      phone: '919876543101',
      name: 'Neha Rawat',
      startedDaysAgo: 0,
      startHour: 3,
      unread: 0,
      messages: [
        ['customer', 'Hello, scaling kitne ki hai?', 0],
        ['ai', 'Namaste Neha ji! Scaling and polishing ₹1,200 hai, lagbhag 40 minute lagte hain. Kya main aapke liye appointment book kar doon? 🙂', 0],
        ['customer', 'Haan kal shaam 5 baje Civil Lines wale clinic me', 4],
        ['ai', 'Zaroor ji. Confirm kar doon: Scaling and polishing, kal shaam 5 baje, Civil Lines clinic, naam Neha Rawat. Theek hai?', 4],
        ['customer', 'Haan confirm', 6],
        ['ai', 'Ho gaya ji! Team aapko time confirm karegi.\n\n✅ Aapka booking #14 note ho gaya hai. Team jaldi confirm karegi.', 6],
      ],
    },
    {
      phone: '919876543102',
      name: 'Amit Joshi',
      startedDaysAgo: 0,
      startHour: 1,
      mode: 'human',
      handoverReason: 'Severe pain and swelling',
      unread: 2,
      messages: [
        ['customer', 'Sir raat se daant me bahut dard hai, gaal bhi sooj gaya hai', 0],
        ['ai', 'Oh, sunke bura laga Amit ji. Dard aur sujan ke liye doctor ko aaj hi dikhana zaroori hai. Main hamari team ko bata rahi hoon, woh aapko turant reply karenge 🙏', 0],
        ['customer', 'Aaj kab aa sakta hoon?', 2],
        ['customer', 'Please jaldi batao', 5],
      ],
    },
    {
      phone: '919876543103',
      name: 'Pooja Bisht',
      startedDaysAgo: 1,
      startHour: 6,
      messages: [
        ['customer', 'Hi, do you have braces on EMI?', 0],
        ['ai', 'Hi Pooja! Yes, braces and aligners are available on easy monthly instalments with no interest, for 12 or 18 months. Metal braces are ₹35,000 and ceramic braces ₹50,000 for the full treatment.', 0],
        ['customer', 'And clear aligners?', 3],
        ['ai', 'Clear aligners are priced after a 3D scan, since every case is different. Dr. Anjali Sharma, our orthodontist, can see you for a consultation (₹300). Shall I book one?', 3],
        ['customer', 'Saturday morning possible?', 10],
        ['ai', 'Sure. Consultation with Dr. Anjali Sharma on Saturday morning, Civil Lines clinic — may I have your full name to book it?', 10],
        ['customer', 'Pooja Bisht. 11 am please', 12],
        ['ai', 'Thank you! Consultation on Saturday at 11 am for Pooja Bisht. Shall I confirm?', 12],
        ['customer', 'Yes', 13],
        ['ai', 'Done! The team will confirm your slot shortly.\n\n✅ Your booking #13 is noted. The team will confirm shortly.', 13],
      ],
    },
    {
      phone: '919876543104',
      name: 'Rahul Negi',
      startedDaysAgo: 1,
      startHour: 9,
      messages: [
        ['customer', 'Oral-B electric brush hai kya? Home delivery?', 0],
        ['ai', 'Ji haan, Electric toothbrush (Oral-B Vitality) ₹2,499 hai. Rudrapur mein ₹500 se upar ke order par free delivery hai 🙂 Kitne chahiye?', 0],
        ['customer', '1 brush aur 2 mouthwash', 3],
        ['ai', '1 Electric toothbrush (₹2,499) + 2 Antiseptic mouthwash 250 ml (₹360) = ₹2,859. Delivery ka address bata dijiye?', 3],
        ['customer', 'H.No 45, Awas Vikas, Rudrapur. Naam Rahul Negi', 6],
        ['ai', 'Dhanyavaad Rahul ji! Order: 1 Electric toothbrush, 2 mouthwash, total ₹2,859, Awas Vikas delivery. Confirm kar doon?', 6],
        ['customer', 'ok kar do', 8],
        ['ai', 'Ho gaya! Payment delivery par cash ya UPI (sharmadental@okicici) se kar sakte hain.\n\n✅ Aapka order #12 note ho gaya hai. Team jaldi confirm karegi.', 8],
        ['staff', 'Rahul ji, aapka order aaj shaam 6 baje tak pahunch jayega. — Sharma Dental Care', 95],
      ],
    },
    {
      phone: '919876543105',
      name: 'Kavita Sharma',
      startedDaysAgo: 2,
      startHour: 4,
      mode: 'human',
      handoverReason: 'Asked about a refund',
      messages: [
        ['customer', 'Pichle hafte filling karwayi thi, wo toot gayi. Paise wapas milenge?', 0],
        ['ai', 'Maaf kijiye Kavita ji, aapko pareshani hui. Is baare mein hamari team aapse baat karegi, woh jaldi reply karenge 🙏', 0],
        ['staff', 'Kavita ji, filling ki warranty 6 mahine ki hai. Kal 12 baje aa jaiye, Dr. Sharma free mein theek kar denge.', 40],
        ['customer', 'Thank you, aa jaungi', 52],
      ],
    },
    {
      phone: '919876543106',
      name: 'Sanjay Pant',
      startedDaysAgo: 3,
      startHour: 7,
      messages: [
        ['customer', 'Root canal ka kharcha kitna hai? Aur cap?', 0],
        ['ai', 'Namaste Sanjay ji! Root canal treatment ₹4,500 per tooth hai (aam taur par 2 sitting). Cap ke liye Ceramic crown ₹6,000 ya Zirconia crown ₹12,000 per tooth hai.', 0],
        ['customer', 'Star Health hai mere paas, cashless hoga?', 4],
        ['ai', 'Ji, Star Health aur Niva Bupa ke saath eligible treatments cashless hain. Insurance card saath le aaiye, team check kar degi.', 4],
        ['customer', 'Ok thanks', 6],
      ],
    },
    {
      phone: '919876543107',
      name: 'Gurpreet Kaur',
      startedDaysAgo: 4,
      startHour: 2,
      messages: [
        ['customer', 'Sunday ko clinic khula hai?', 0],
        ['ai', 'Ji, Sunday ko sirf Civil Lines clinic 10 am se 1 pm tak khula rehta hai. Baaki din Mon–Sat 10 am se 8 pm.', 0],
        ['customer', 'Beti ka check up karwana hai, 8 saal ki hai', 2],
        ['ai', 'Zaroor! Kids dental check-up ₹200 hai. Sunday 11 baje Civil Lines book kar doon? Beti ka naam bata dijiye.', 2],
        ['customer', 'Simran. Haan book kar do', 5],
        ['ai', 'Booking: Kids dental check-up, Sunday 11 am, Civil Lines, Simran. Theek hai?', 5],
        ['customer', 'Yes', 6],
        ['ai', 'Ho gaya ji!\n\n✅ Aapka booking #11 note ho gaya hai. Team jaldi confirm karegi.', 6],
      ],
    },
    {
      phone: '919876543108',
      name: 'Farhan Khan',
      startedDaysAgo: 6,
      startHour: 5,
      messages: [
        ['customer', 'Teeth whitening ka koi offer chal raha hai?', 0],
        ['ai', 'Farhan ji, Teeth whitening ₹8,000 hai, ek sitting mein lagbhag 1 ghanta. Abhi koi alag offer ki jaankari mere paas nahi hai — chahein toh main team se pooch kar batati hoon.', 0],
        ['customer', 'Nahi theek hai, sochta hoon', 30],
      ],
    },
  ];

  for (const c of chats) {
    const start = ago(c.startedDaysAgo, c.startHour);
    // Replies land ~20 s after the message they answer, so the thread sorts the way it happened.
    const times = c.messages.map(([author, , m], i) => new Date(Math.min(now - 60_000 + i * 1000, start.getTime() + m * 60_000 + (author === 'customer' ? 0 : 20_000))));
    const lastIn = [...c.messages.keys()].filter((i) => c.messages[i]![0] === 'customer').pop()!;
    const last = c.messages.at(-1)!;
    const [conv] = await db
      .insert(waConversations)
      .values({
        tenantId,
        numberId: number!.id,
        customerPhone: c.phone,
        customerName: c.name,
        mode: c.mode ?? 'ai',
        handoverReason: c.handoverReason ?? null,
        unread: c.unread ?? 0,
        lastInboundAt: times[lastIn]!,
        lastMessageAt: times.at(-1)!,
        lastMessagePreview: last[1].slice(0, 120),
        createdAt: start,
      })
      .returning();
    await db.insert(waMessages).values(
      c.messages.map(([author, text], i) => ({
        tenantId,
        conversationId: conv!.id,
        direction: author === 'customer' ? ('in' as const) : ('out' as const),
        author,
        type: 'text',
        text,
        status: author === 'customer' ? ('received' as const) : i === c.messages.length - 1 && c.startedDaysAgo === 0 ? ('delivered' as const) : ('read' as const),
        createdAt: times[i]!,
      })),
    );
    (c as Chat & { id?: string }).id = conv!.id;
  }
  const chatId = (phone: string) => (chats.find((c) => c.phone === phone) as Chat & { id?: string }).id ?? null;

  // ---- Orders and bookings (WhatsApp and phone) ------------------------------------------------------
  type O = Omit<typeof orders.$inferInsert, 'tenantId'>;
  const o = (number: number, x: Omit<O, 'number' | 'totalPaise'>): O => ({
    number,
    totalPaise: (() => {
      const priced = x.lines.filter((l) => l.pricePaise != null);
      return priced.length ? priced.reduce((s, l) => s + l.pricePaise! * l.qty, 0) : null;
    })(),
    ...x,
  });
  const orderRows: O[] = [
    o(1, { kind: 'booking', channel: 'whatsapp', customerPhone: '919812300001', customerName: 'Ritu Saxena', lines: [line('Scaling and polishing')], preferredTime: 'Monday 6 pm', status: 'completed', createdAt: ago(20, 5), conversationId: null }),
    o(2, { kind: 'order', channel: 'whatsapp', customerPhone: '919812300002', customerName: 'Manoj Tiwari', lines: [line('Sensitivity toothpaste', 3)], address: 'Transit Camp, Rudrapur', status: 'completed', createdAt: ago(18, 3), conversationId: null }),
    o(3, { kind: 'booking', channel: 'call', customerPhone: '919812300003', customerName: 'Sunita Verma', lines: [line('Root canal treatment (RCT)')], preferredTime: 'kal subah 11 baje', status: 'completed', createdAt: ago(15, 6), conversationId: null }),
    o(4, { kind: 'booking', channel: 'whatsapp', customerPhone: '919812300004', customerName: 'Arjun Mehra', lines: [line('Wisdom tooth surgery')], preferredTime: 'Thursday afternoon', notes: 'Lower left, has X-ray from another clinic', status: 'completed', createdAt: ago(12, 2), conversationId: null }),
    o(5, { kind: 'booking', channel: 'call', customerPhone: '919812300005', customerName: 'Meera Pant', lines: [line('Consultation')], preferredTime: 'Saturday 10 am', status: 'cancelled', notes: 'Called back to cancel, travelling', createdAt: ago(10, 4), conversationId: null }),
    o(6, { kind: 'booking', channel: 'whatsapp', customerPhone: '919812300006', customerName: 'Karan Singh', lines: [line('Teeth whitening')], preferredTime: 'next Friday 4 pm', status: 'confirmed', createdAt: ago(8, 7), conversationId: null }),
    o(7, { kind: 'order', channel: 'whatsapp', customerPhone: '919812300007', customerName: 'Shalini Gupta', lines: [line('Electric toothbrush (Oral-B Vitality)', 2)], address: 'Pickup from Kashipur Road clinic', status: 'completed', createdAt: ago(7, 1), conversationId: null }),
    o(8, { kind: 'booking', channel: 'call', customerPhone: '919812300008', customerName: 'Rohit Arora', lines: [line('Tooth filling (composite)', 2)], preferredTime: 'parso shaam 5 baje', status: 'confirmed', createdAt: ago(5, 3), conversationId: null }),
    o(9, { kind: 'booking', channel: 'whatsapp', customerPhone: '919812300009', customerName: 'Ayesha Khan', lines: [line('Clear aligners')], preferredTime: 'any weekday evening', notes: 'Wants 3D scan and EMI details', status: 'confirmed', createdAt: ago(4, 6), conversationId: null }),
    o(10, { kind: 'booking', channel: 'call', customerPhone: '919812300010', customerName: 'Naveen Rana', lines: [line('Consultation')], preferredTime: 'aaj shaam 7 baje', notes: 'Toothache since 2 days', status: 'new', createdAt: ago(0, 5), conversationId: null }),
    o(11, { kind: 'booking', channel: 'whatsapp', customerPhone: '919876543107', customerName: 'Simran (Gurpreet Kaur’s daughter)', lines: [line('Kids dental check-up')], preferredTime: 'Sunday 11 am', status: 'confirmed', createdAt: ago(4, 2, -6), conversationId: chatId('919876543107') }),
    o(12, { kind: 'order', channel: 'whatsapp', customerPhone: '919876543104', customerName: 'Rahul Negi', lines: [line('Electric toothbrush (Oral-B Vitality)'), line('Antiseptic mouthwash 250 ml', 2)], address: 'H.No 45, Awas Vikas, Rudrapur', status: 'confirmed', createdAt: ago(1, 9, -8), conversationId: chatId('919876543104') }),
    o(13, { kind: 'booking', channel: 'whatsapp', customerPhone: '919876543103', customerName: 'Pooja Bisht', lines: [line('Consultation')], preferredTime: 'Saturday 11 am', notes: 'Clear aligners consultation with Dr. Anjali', status: 'new', createdAt: ago(1, 6, -13), conversationId: chatId('919876543103') }),
    o(14, { kind: 'booking', channel: 'whatsapp', customerPhone: '919876543101', customerName: 'Neha Rawat', lines: [line('Scaling and polishing')], preferredTime: 'kal shaam 5 baje, Civil Lines', status: 'new', createdAt: ago(0, 3, -6), conversationId: chatId('919876543101') }),
  ];
  const savedOrders = await db
    .insert(orders)
    .values(orderRows.map((r) => ({ ...r, tenantId, source: 'ai' as const, updatedAt: r.createdAt })))
    .returning();
  const orderNo = (n: number) => savedOrders.find((x) => x.number === n)!;

  // ---- Accounts: who owes the clinic ------------------------------------------------------------------
  await db.insert(recoverySettings).values({ tenantId, remindersEnabled: true, firstAfterDays: 10, everyDays: 7, maxReminders: 4, paymentInfo: 'UPI: sharmadental@okicici' });
  type E = [kind: 'bill' | 'payment', rupees: number, daysAgo: number, billNumber: string | null, note: string | null, source: 'whatsapp_photo' | 'whatsapp_text' | 'dashboard'];
  const ledger: { name: string; phone: string | null; paused?: string; remindedDaysAgo?: number; sent?: number; entries: E[] }[] = [
    {
      name: 'Star Health (cashless claims)',
      phone: null,
      entries: [
        ['bill', 18500, 52, 'SDC/2026/311', 'RCT + crown, claim for S. Verma', 'whatsapp_photo'],
        ['bill', 9000, 34, 'SDC/2026/348', 'Wisdom tooth surgery, claim for A. Mehra', 'whatsapp_photo'],
        ['payment', 18500, 20, null, 'NEFT settlement', 'dashboard'],
      ],
    },
    {
      name: 'Pooja Bisht (braces EMI)',
      phone: '919876543103',
      remindedDaysAgo: 3,
      sent: 1,
      entries: [
        ['bill', 35000, 120, 'SDC/2026/201', 'Metal braces, 12-month plan', 'dashboard'],
        ['payment', 2917, 118, null, 'EMI 1', 'whatsapp_text'],
        ['payment', 2917, 88, null, 'EMI 2', 'whatsapp_text'],
        ['payment', 2917, 58, null, 'EMI 3', 'whatsapp_text'],
        ['payment', 2917, 27, null, 'EMI 4', 'whatsapp_text'],
      ],
    },
    {
      name: 'Kendriya Vidyalaya Rudrapur (dental camp)',
      phone: '919412300021',
      remindedDaysAgo: 6,
      sent: 2,
      entries: [['bill', 24000, 40, 'SDC/2026/339', 'School dental camp, 160 students', 'whatsapp_photo']],
    },
    {
      name: 'Ramesh Kumar',
      phone: '919412300022',
      remindedDaysAgo: 9,
      sent: 1,
      entries: [
        ['bill', 12000, 25, 'SDC/2026/361', 'Zirconia crown', 'whatsapp_photo'],
        ['payment', 5000, 25, null, 'Advance', 'whatsapp_text'],
      ],
    },
    {
      name: 'Dabur India – Pantnagar unit',
      phone: '919412300023',
      entries: [
        ['bill', 15600, 8, 'SDC/2026/402', 'Staff dental check-ups, 52 employees', 'whatsapp_photo'],
      ],
    },
    {
      name: 'Vikas Rana',
      phone: '919412300024',
      paused: 'Replied STOP',
      remindedDaysAgo: 14,
      sent: 1,
      entries: [['bill', 4500, 30, 'SDC/2026/352', 'Root canal, 2nd sitting pending', 'dashboard']],
    },
    {
      name: 'Lata Bhatt',
      phone: null,
      entries: [['bill', 1500, 2, null, 'Filling, will pay next visit', 'whatsapp_text']],
    },
    {
      name: 'Deepak Bhatt',
      phone: '919412300026',
      paused: 'Paused by the business',
      entries: [
        ['bill', 6000, 45, 'SDC/2026/330', 'Ceramic crown', 'dashboard'],
        ['payment', 3000, 15, null, 'Part payment, rest after crown fitting', 'whatsapp_text'],
      ],
    },
    {
      name: 'Divya Arora',
      phone: '919412300027',
      sent: 0,
      entries: [
        ['bill', 8000, 60, 'SDC/2026/301', 'Teeth whitening', 'whatsapp_photo'],
        ['payment', 8000, 41, null, 'UPI', 'whatsapp_text'],
      ],
    },
  ];
  let entryCount = 0;
  for (const p of ledger) {
    const firstDay = Math.max(...p.entries.map((e) => e[2]));
    const [party] = await db
      .insert(parties)
      .values({
        tenantId,
        name: p.name,
        phone: p.phone,
        remindersPaused: !!p.paused,
        pausedReason: p.paused ?? null,
        lastRemindedAt: p.remindedDaysAgo != null ? ago(p.remindedDaysAgo, 0, 0) : null,
        remindersSent: p.sent ?? 0,
        createdAt: ago(firstDay),
      })
      .returning();
    await db.insert(ledgerEntries).values(
      p.entries.map(([kind, rupees, daysAgo, billNumber, note, source]) => ({
        tenantId,
        partyId: party!.id,
        kind,
        amountPaise: rupees * 100,
        date: isoDaysAgo(daysAgo),
        billNumber,
        note,
        source,
        createdAt: ago(daysAgo, 2),
      })),
    );
    entryCount += p.entries.length;
  }

  // ---- Voice receptionist ---------------------------------------------------------------------------
  // A placeholder ExoPhone (not a real Exotel number) so the page shows a working setup.
  await db.insert(voiceSettings).values({
    tenantId,
    enabled: true,
    exophone: `9100000${String(randomInt(100000)).padStart(5, '0')}`,
    greeting: 'Namaste! Sharma Dental Care mein aapka swagat hai. Main aapki kya madad kar sakti hoon?',
    voice: 'marin',
    followUp: true,
    transfer: true,
  });
  const greeting: CallTurn = { role: 'assistant', text: 'Namaste! Sharma Dental Care mein aapka swagat hai. Main aapki kya madad kar sakti hoon?' };
  const callRows: (typeof calls.$inferInsert)[] = [
    {
      tenantId,
      callSid: `smoke-${slug}-c1`,
      fromPhone: '919812300010',
      startedAt: ago(0, 5, 2),
      durationSec: 104,
      outcome: 'booking',
      callerName: 'Naveen Rana',
      orderId: orderNo(10).id,
      followUpSentAt: ago(0, 5),
      summary: 'Naveen Rana has had a toothache for two days and booked a consultation for today at 7 pm.',
      transcript: [
        greeting,
        { role: 'caller', text: 'Haan ji, do din se daant mein dard hai, aaj dikha sakte hain?' },
        { role: 'assistant', text: 'Ji bilkul. Aaj shaam kis samay aana theek rahega?' },
        { role: 'caller', text: 'Saat baje ke aas paas' },
        { role: 'assistant', text: 'Theek hai. Aapka naam bata dijiye?' },
        { role: 'caller', text: 'Naveen Rana' },
        { role: 'assistant', text: 'Naveen ji, aaj shaam 7 baje consultation note kar liya hai. Team WhatsApp par confirm karegi. Aur kuch?' },
        { role: 'caller', text: 'Nahi bas, thank you' },
        { role: 'assistant', text: 'Dhanyavaad, jaldi theek ho jaiye!' },
      ],
    },
    {
      tenantId,
      callSid: `smoke-${slug}-c2`,
      fromPhone: '919811122233',
      startedAt: ago(0, 2, 15),
      durationSec: 71,
      outcome: 'message',
      callerName: 'Mrs. Saxena',
      message: 'Wants a quote for dental implants for her father (two lower teeth). Please call back after 4 pm.',
      summary: 'Mrs. Saxena asked about implants for her father; the price needs a consultation, so she left a message for a call back after 4 pm.',
      transcript: [
        greeting,
        { role: 'caller', text: 'Mere papa ke neeche ke do daant nahi hain, implant kitne ka padega?' },
        { role: 'assistant', text: 'Implant ka kharcha consultation aur CBCT scan ke baad hi pata chalta hai. Kya main doctor ke liye aapka message le loon?' },
        { role: 'caller', text: 'Haan, bol dijiye mujhe 4 baje ke baad call kar lein. Main Mrs. Saxena.' },
        { role: 'assistant', text: 'Ji, note kar liya. Doctor aapko 4 baje ke baad call karenge. Dhanyavaad!' },
      ],
    },
    {
      tenantId,
      callSid: `smoke-${slug}-c3`,
      fromPhone: '919812300008',
      startedAt: ago(5, 3, 3),
      durationSec: 128,
      outcome: 'booking',
      callerName: 'Rohit Arora',
      orderId: orderNo(8).id,
      followUpSentAt: ago(5, 3),
      summary: 'Rohit Arora booked two composite fillings for the day after tomorrow at 5 pm.',
      transcript: [
        greeting,
        { role: 'caller', text: 'Do daant mein cavity hai, filling karwani hai' },
        { role: 'assistant', text: 'Tooth filling composite pandrah sau rupaye per tooth hai. Kab aana chahenge?' },
        { role: 'caller', text: 'Parso shaam paanch baje' },
        { role: 'assistant', text: 'Aur aapka naam?' },
        { role: 'caller', text: 'Rohit Arora' },
        { role: 'assistant', text: 'Rohit ji, parso shaam 5 baje do fillings ke liye booking note kar li hai. Team confirm karegi.' },
      ],
    },
    {
      tenantId,
      callSid: `smoke-${slug}-c4`,
      fromPhone: '919898989898',
      startedAt: ago(3, 6, 1),
      durationSec: 46,
      outcome: 'transferred',
      transferRequested: true,
      summary: 'A caller asked to speak to Dr. Sharma about his ongoing root canal; the call was put through to the clinic.',
      transcript: [
        greeting,
        { role: 'caller', text: 'Dr. Sharma se baat karni hai, mera root canal chal raha hai' },
        { role: 'assistant', text: 'Ji zaroor, main aapko connect kar rahi hoon. Kripya line par rahiye.' },
      ],
    },
    {
      tenantId,
      callSid: `smoke-${slug}-c5`,
      fromPhone: '919777766655',
      startedAt: ago(2, 8, 4),
      durationSec: 58,
      outcome: 'answered',
      summary: 'Caller asked about Sunday timings and parking at Civil Lines; no booking.',
      transcript: [
        greeting,
        { role: 'caller', text: 'Sunday ko khulta hai clinic?' },
        { role: 'assistant', text: 'Ji, Sunday ko Civil Lines clinic subah 10 se dopahar 1 baje tak khula hai.' },
        { role: 'caller', text: 'Parking hai wahan?' },
        { role: 'assistant', text: 'Ji haan, Civil Lines aur Kashipur Road dono jagah parking hai.' },
        { role: 'caller', text: 'Ok thank you' },
      ],
    },
    {
      tenantId,
      callSid: `smoke-${slug}-c6`,
      fromPhone: '919812300003',
      startedAt: ago(15, 6, 3),
      durationSec: 142,
      outcome: 'booking',
      callerName: 'Sunita Verma',
      orderId: orderNo(3).id,
      followUpSentAt: ago(15, 6),
      summary: 'Sunita Verma booked a root canal for the next morning at 11 and asked about Star Health cashless.',
      transcript: [
        greeting,
        { role: 'caller', text: 'Doctor ne root canal bola hai, kal subah ho sakta hai? Star Health hai mera.' },
        { role: 'assistant', text: 'Ji, Star Health ke saath eligible treatment cashless hai, card saath laiye. Kal subah kitne baje?' },
        { role: 'caller', text: 'Gyarah baje. Sunita Verma.' },
        { role: 'assistant', text: 'Sunita ji, kal subah 11 baje root canal ke liye booking note kar li hai. Team WhatsApp par confirm karegi.' },
      ],
    },
    {
      tenantId,
      callSid: `smoke-${slug}-c7`,
      fromPhone: '919812300005',
      startedAt: ago(10, 4, 2),
      durationSec: 64,
      outcome: 'booking',
      callerName: 'Meera Pant',
      orderId: orderNo(5).id,
      summary: 'Meera Pant booked a consultation for Saturday 10 am (later cancelled).',
      transcript: [greeting, { role: 'caller', text: 'Saturday subah das baje check-up ka time milega? Meera Pant.' }, { role: 'assistant', text: 'Ji Meera ji, Saturday 10 baje consultation note kar liya hai. Team confirm karegi.' }],
    },
    {
      tenantId,
      callSid: `smoke-${slug}-c8`,
      fromPhone: '919654321098',
      startedAt: ago(7, 2, 2),
      durationSec: 39,
      outcome: 'message',
      callerName: 'Imran (Bisht Dental Lab)',
      message: 'Lab calling: Ramesh Kumar’s zirconia crown is ready for pickup.',
      summary: 'Bisht Dental Lab called to say a zirconia crown is ready for pickup.',
      transcript: [
        greeting,
        { role: 'caller', text: 'Main Bisht Dental Lab se Imran bol raha hoon, Ramesh Kumar ka zirconia crown ready hai.' },
        { role: 'assistant', text: 'Dhanyavaad Imran ji, main doctor ko message de deti hoon.' },
      ],
    },
  ];
  for (const c of callRows) c.endedAt = new Date(c.startedAt!.getTime() + (c.durationSec ?? 0) * 1000);
  await db.insert(calls).values(callRows);

  return { catalog: items.length, chats: chats.length, orders: savedOrders.length, parties: ledger.length, ledgerEntries: entryCount, calls: callRows.length };
}
