import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { CurrentTenant, Database, InjectDb, RequireTenant, TenantRequestContext, ZodPipe } from '@platform/core';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { feedback, locations } from '../../db';

const listQuery = z.object({
  status: z.enum(['new', 'resolved']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const updateSchema = z.object({ status: z.enum(['new', 'resolved']), resolvedNote: z.string().trim().max(500).optional() });

@RequireTenant()
@Controller('feedback')
export class FeedbackController {
  constructor(@InjectDb() private readonly db: Database) {}

  @Get()
  async list(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    const where = and(eq(feedback.tenantId, t.tenantId), q.status ? eq(feedback.status, q.status) : undefined);
    const [items, [count]] = await Promise.all([
      this.db
        .select({
          id: feedback.id,
          rating: feedback.rating,
          message: feedback.message,
          customerName: feedback.customerName,
          customerPhone: feedback.customerPhone,
          status: feedback.status,
          resolvedNote: feedback.resolvedNote,
          createdAt: feedback.createdAt,
          locationName: locations.name,
        })
        .from(feedback)
        .innerJoin(locations, eq(locations.id, feedback.locationId))
        .where(where)
        .orderBy(desc(feedback.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ total: sql<number>`count(*)::int` }).from(feedback).where(where),
    ]);
    return { items, total: count?.total ?? 0, page: q.page, pageSize: q.pageSize };
  }

  @Patch(':id')
  async update(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>,
  ) {
    const [row] = await this.db
      .update(feedback)
      .set(body)
      .where(and(eq(feedback.tenantId, t.tenantId), eq(feedback.id, id)))
      .returning();
    if (!row) throw new NotFoundException('Feedback not found');
    return row;
  }
}
