'use client';

import { useState } from 'react';
import { CompetitorsTable } from '@/components/Competitors';

export default function CompetitorsPage() {
  const [location, setLocation] = useState<string>();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">Competitors</h1>
        <p className="mt-1 max-w-2xl text-slate">
          Similar businesses near you on Google Maps, ranked by number of Google reviews. More reviews and a higher rating help you show up first when
          someone nearby searches.
        </p>
      </div>
      <CompetitorsTable location={location} onLocation={setLocation} />
    </div>
  );
}
