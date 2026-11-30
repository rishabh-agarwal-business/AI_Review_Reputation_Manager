/**
 * Fills one business with ~12 weeks of realistic sample data so every dashboard chart has something to show.
 * Local development only. All demo rows are tagged and can be removed again.
 *
 *   npm run demo:seed -w @rrm/api -- you@example.com           add demo data to your business
 *   npm run demo:seed -w @rrm/api -- you@example.com --remove  remove it
 */
import { databaseUrl } from '@platform/core';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';

const DEMO_PREFIX = 'demo/'; // reviews.google_name
const DEMO_PHONE = '9190000'; // review_requests.customer_phone prefix

const NAMES = ['Neha Rawat', 'Amit Joshi', 'Pooja Bisht', 'Rahul Negi', 'Kavita Sharma', 'Sanjay Pant', 'Priya Arora', 'Vikas Rana', 'Anjali Mehra', 'Deepak Bhatt', 'Ritu Saxena', 'Manoj Tiwari'];
const GOOD = [
  ['Very friendly staff and the doctor explained everything clearly.', ['staff', 'service']],
  ['Clean place, got my appointment on time. Recommended!', ['cleanliness', 'wait_time']],
  ['Bahut accha experience raha, staff ne achhe se guide kiya.', ['staff']],
  ['Reasonable charges and great quality of work.', ['price', 'quality']],
  ['Quick service and polite reception.', ['service', 'staff']],
] as const;
const BAD = [
  ['Waited almost an hour even with an appointment.', ['wait_time']],
  ['Reception staff was rude on the phone.', ['staff']],
  ['Too expensive for what they did.', ['price']],
] as const;
const MID = [['Okay experience, parking is a problem.', ['location']]] as const;

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!;
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000 - Math.random() * 8 * 3_600_000);

async function main() {
  const email = process.argv[2]?.toLowerCase();
  const remove = process.argv.includes('--remove');
  if (!email || email.startsWith('--')) throw new Error('Pass the email you signed up with');
  if (process.env.NODE_ENV === 'production') throw new Error('Demo data is for local development only');

  const pool = new Pool({ connectionString: databaseUrl(process.env) });
  try {
    const { rows } = await pool.query(
      `select m.tenant_id, (select id from locations l where l.tenant_id = m.tenant_id order by created_at limit 1) as location_id
         from memberships m join users u on u.id = m.user_id
        where u.email = $1 order by m.created_at limit 1`,
      [email],
    );
    const t = rows[0] as { tenant_id: string; location_id: string } | undefined;
    if (!t?.location_id) throw new Error(`No business found for ${email}. Sign up and finish step 1 first.`);

    // Always clear earlier demo rows first, so running it twice doesn't double the data.
    await pool.query(`delete from funnel_visits where tenant_id = $1 and request_id in (select id from review_requests where tenant_id = $1 and customer_phone like $2)`, [t.tenant_id, `${DEMO_PHONE}%`]);
    await pool.query(`delete from feedback where tenant_id = $1 and customer_phone like $2`, [t.tenant_id, `${DEMO_PHONE}%`]);
    await pool.query(`delete from review_requests where tenant_id = $1 and customer_phone like $2`, [t.tenant_id, `${DEMO_PHONE}%`]);
    await pool.query(`delete from reviews where tenant_id = $1 and google_name like $2`, [t.tenant_id, `${DEMO_PREFIX}%`]);
    if (remove) {
      console.log('Demo data removed.');
      return;
    }

    let reviews = 0;
    let requests = 0;
    // Ratings improve over time, as they would once the business starts asking happy customers.
    for (let day = 84; day >= 0; day--) {
      const progress = 1 - day / 84;
      const reqToday = Math.random() < 0.15 + progress * 0.6 ? 1 + Math.floor(Math.random() * (1 + progress * 3)) : 0;
      for (let r = 0; r < reqToday; r++) {
        const created = daysAgo(day);
        const phone = `${DEMO_PHONE}${String(requests).padStart(5, '0')}`;
        const roll = Math.random();
        const rating = roll < 0.12 ? 1 + Math.floor(Math.random() * 3) : 4 + Math.round(Math.random());
        const outcome = Math.random() < 0.25 ? null : rating >= 4 ? 'google' : 'feedback';
        const status = !outcome ? pick(['delivered', 'opened']) : outcome === 'google' ? 'reviewed' : 'feedback';
        const req = await pool.query(
          `insert into review_requests (tenant_id, location_id, customer_name, customer_phone, route, token, status, rating, scheduled_for, created_at)
           values ($1,$2,$3,$4,'whatsapp_then_sms',$5,$6,$7,$8,$8) returning id`,
          [t.tenant_id, t.location_id, pick(NAMES).split(' ')[0], phone, randomBytes(6).toString('base64url'), status, outcome ? rating : null, created],
        );
        requests++;
        if (status === 'delivered') continue;
        const visit = await pool.query(
          `insert into funnel_visits (tenant_id, location_id, request_id, source, rating, outcome, created_at) values ($1,$2,$3,'request',$4,$5,$6) returning id`,
          [t.tenant_id, t.location_id, req.rows[0].id, outcome ? rating : null, outcome, created],
        );
        if (outcome === 'feedback') {
          const [message] = pick(BAD);
          await pool.query(
            `insert into feedback (tenant_id, location_id, visit_id, request_id, rating, message, customer_name, customer_phone, status, created_at)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [t.tenant_id, t.location_id, visit.rows[0].id, req.rows[0].id, rating, message, pick(NAMES), phone, Math.random() < 0.5 ? 'resolved' : 'new', created],
          );
        }
      }

      // Google reviews: a trickle at first, more once requests start going out.
      const reviewsToday = Math.random() < 0.2 + progress * 0.45 ? 1 : 0;
      for (let r = 0; r < reviewsToday; r++) {
        const goodShare = 0.6 + progress * 0.3;
        const roll = Math.random();
        const [comment, topics] = roll < goodShare ? pick(GOOD) : roll < goodShare + 0.08 ? pick(MID) : pick(BAD);
        const rating = roll < goodShare ? 4 + Math.round(Math.random() * 0.8 + 0.2) : roll < goodShare + 0.08 ? 3 : 1 + Math.round(Math.random());
        const at = daysAgo(day);
        const replied = Math.random() < 0.6 + progress * 0.3 && day > 1;
        await pool.query(
          `insert into reviews (tenant_id, location_id, google_name, reviewer_name, rating, comment, reviewed_at, google_updated_at,
                                reply_comment, replied_at, reply_source, sentiment, topics)
           values ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11,$12)`,
          [
            t.tenant_id,
            t.location_id,
            `${DEMO_PREFIX}${randomBytes(8).toString('hex')}`,
            pick(NAMES),
            rating,
            comment,
            at,
            replied ? 'Thank you for your feedback! — Team' : null,
            replied ? new Date(at.getTime() + 6 * 3_600_000) : null,
            replied ? 'app' : null,
            rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative',
            JSON.stringify(topics),
          ],
        );
        reviews++;
      }
    }
    console.log(`Added ${requests} review requests and ${reviews} Google reviews of demo data. Refresh the dashboard.`);
    console.log('Remove it any time with: npm run demo:seed -w @rrm/api -- ' + email + ' --remove');
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
