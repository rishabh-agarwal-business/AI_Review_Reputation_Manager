import { Injectable, NotFoundException } from '@nestjs/common';
import { Database, InjectDb } from '@platform/core';
import { and, desc, eq, sql } from 'drizzle-orm';
import { OrderLine, orders } from '../../db';

export type Order = typeof orders.$inferSelect;
export type OrderStatus = Order['status'];

export interface NewOrder {
  kind: 'order' | 'booking';
  conversationId: string | null;
  customerPhone: string;
  customerName: string | null;
  lines: OrderLine[];
  totalPaise: number | null;
  address?: string | null;
  preferredTime?: string | null;
  notes?: string | null;
  source: 'ai' | 'staff';
  channel?: 'whatsapp' | 'call';
  test: boolean;
}

@Injectable()
export class OrdersService {
  constructor(@InjectDb() private readonly db: Database) {}

  /** Numbers orders 1, 2, 3… per business. Retries if two orders race for the same number. */
  async create(tenantId: string, input: NewOrder): Promise<Order> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const [row] = await this.db
        .insert(orders)
        .values({
          tenantId,
          ...input,
          number: sql`(select coalesce(max(${orders.number}), 0) + 1 from ${orders} where ${orders.tenantId} = ${tenantId})`,
        })
        .onConflictDoNothing()
        .returning();
      if (row) return row;
    }
    throw new Error('Could not number the order');
  }

  async list(tenantId: string, q: { status?: OrderStatus; page: number; pageSize: number; includeTest?: boolean }) {
    const conds = [eq(orders.tenantId, tenantId)];
    if (q.status) conds.push(eq(orders.status, q.status));
    if (!q.includeTest) conds.push(eq(orders.test, false));
    const where = and(...conds);
    const [items, [count]] = await Promise.all([
      this.db
        .select()
        .from(orders)
        .where(where)
        .orderBy(desc(orders.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ total: sql<number>`count(*)::int` }).from(orders).where(where),
    ]);
    return { items, total: count?.total ?? 0, page: q.page, pageSize: q.pageSize };
  }

  async setStatus(tenantId: string, id: string, status: OrderStatus) {
    const [row] = await this.db
      .update(orders)
      .set({ status })
      .where(and(eq(orders.tenantId, tenantId), eq(orders.id, id)))
      .returning();
    if (!row) throw new NotFoundException('Order not found');
    return row;
  }

  async byId(tenantId: string, id: string) {
    const [row] = await this.db.select().from(orders).where(and(eq(orders.tenantId, tenantId), eq(orders.id, id))).limit(1);
    return row ?? null;
  }

  async newCount(tenantId: string) {
    const [r] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.status, 'new'), eq(orders.test, false)));
    return r?.n ?? 0;
  }
}
