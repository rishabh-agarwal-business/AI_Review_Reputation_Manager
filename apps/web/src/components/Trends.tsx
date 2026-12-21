'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { ChartCard, FunnelBars, RatingTrend, StarBreakdown, TopicBars } from '@/components/DashboardCharts';
import { Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Overview {
  weekly: { week: string; requests: number; reviews: number; avgRating: number | null }[];
  distribution: { stars: number; count: number }[];
  topics: { topic: string; total: number; negative: number }[];
  funnel: { visits: number; rated: number; google: number; feedback: number; qr: number };
}

const PERIODS = [
  [30, '30 days'],
  [90, '90 days'],
  [365, '12 months'],
] as const;

/** The detailed charts, kept here so the home page stays about today's work. */
export function Trends() {
  const [days, setDays] = useState(90);
  const { data } = useSWR<Overview>(`/dashboard?days=${days}`, fetcher);
  return (
    <section aria-labelledby="trends-h" className="print:hidden">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="trends-h" className="text-2xl">
            Trends
          </h2>
          <p className="mt-1 text-slate">How your reviews and your review page are doing over time.</p>
        </div>
        <Segmented label="Period" value={days} onChange={setDays} options={PERIODS} />
      </div>
      {!data ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="skeleton h-64" />
          <div className="skeleton h-64" />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <ChartCard title="Rating over time" hint="Average stars of the reviews you got each week. Going up means customers are happier.">
            <RatingTrend data={data.weekly} />
          </ChartCard>
          <ChartCard title="Star breakdown" hint={`How many new reviews got each rating in this period.`}>
            <StarBreakdown data={data.distribution} />
          </ChartCard>
          <ChartCard title="Review page funnel" hint={`What customers did after opening your review page. ${data.funnel.qr} came from the QR or tap card.`}>
            <FunnelBars
              steps={[
                { label: 'Opened the page', value: data.funnel.visits },
                { label: 'Gave a rating', value: data.funnel.rated },
                { label: 'Went to Google', value: data.funnel.google },
              ]}
            />
            {data.funnel.feedback > 0 && (
              <p className="mt-4 text-sm text-slate">
                {data.funnel.feedback} customer{data.funnel.feedback === 1 ? '' : 's'} sent private feedback instead.{' '}
                <Link href="/dashboard/feedback" className="font-semibold text-ink underline underline-offset-4">
                  Read feedback
                </Link>
              </p>
            )}
          </ChartCard>
          <ChartCard title="What customers talk about" hint="Topics AI found in your reviews. Red shows how often a topic came up in a bad review.">
            <TopicBars data={data.topics} />
          </ChartCard>
        </div>
      )}
    </section>
  );
}
