import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ZodPipe } from '@platform/core';
import { z } from 'zod';
import { PlacesClient } from './places.client';

const searchQuery = z.object({ q: z.string().trim().min(3).max(150) });

/** Lets a signed-in owner find their own business on Google Maps while setting up. */
@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesClient) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('search')
  async search(@Query(new ZodPipe(searchQuery)) query: z.infer<typeof searchQuery>) {
    if (!this.places.configured) return { configured: false, results: [] };
    return { configured: true, results: await this.places.search(query.q) };
  }
}
