import { Controller, Get, Inject } from '@nestjs/common';
import { PG_POOL, Public } from '@platform/core';
import type { Pool } from 'pg';

@Controller('health')
export class HealthController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  /** Used by the ALB target group health check. */
  @Public()
  @Get()
  async check() {
    await this.pool.query('select 1');
    return { status: 'ok', time: new Date().toISOString() };
  }
}
