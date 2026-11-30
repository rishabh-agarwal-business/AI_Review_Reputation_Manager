'use client';

import { useState } from 'react';

export const RANGES = [
  [7, '7 days'],
  [30, '30 days'],
  [90, '90 days'],
  [365, '12 months'],
] as const;

export type RangeDays = (typeof RANGES)[number][0];

export function useRange(initial: RangeDays = 30) {
  return useState<RangeDays>(initial);
}
