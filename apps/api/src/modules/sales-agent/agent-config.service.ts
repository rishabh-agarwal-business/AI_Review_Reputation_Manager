import { Injectable, NotFoundException } from '@nestjs/common';
import { Database, InjectDb } from '@platform/core';
import { and, asc, eq } from 'drizzle-orm';
import { catalogItems, salesAgentSettings } from '../../db';

export type AgentSettings = typeof salesAgentSettings.$inferSelect;
export type CatalogItem = typeof catalogItems.$inferSelect;
export type CatalogInput = Pick<typeof catalogItems.$inferInsert, 'name' | 'description' | 'category' | 'pricePaise' | 'unit' | 'available'>;

export const MAX_CATALOG_ITEMS = 500;

/** The assistant's settings and the business's catalogue. */
@Injectable()
export class AgentConfigService {
  constructor(@InjectDb() private readonly db: Database) {}

  async settings(tenantId: string): Promise<AgentSettings> {
    const [s] = await this.db.select().from(salesAgentSettings).where(eq(salesAgentSettings.tenantId, tenantId)).limit(1);
    if (s) return s;
    const [created] = await this.db.insert(salesAgentSettings).values({ tenantId }).onConflictDoNothing().returning();
    return created ?? (await this.settings(tenantId));
  }

  async saveSettings(tenantId: string, patch: Partial<Pick<AgentSettings, 'enabled' | 'about' | 'language' | 'takes' | 'paymentInfo'>>) {
    await this.settings(tenantId);
    const [s] = await this.db.update(salesAgentSettings).set(patch).where(eq(salesAgentSettings.tenantId, tenantId)).returning();
    return s!;
  }

  catalog(tenantId: string) {
    return this.db.select().from(catalogItems).where(eq(catalogItems.tenantId, tenantId)).orderBy(asc(catalogItems.category), asc(catalogItems.name));
  }

  async addItems(tenantId: string, items: CatalogInput[]) {
    if (!items.length) return [];
    return this.db
      .insert(catalogItems)
      .values(items.map((i) => ({ ...i, tenantId })))
      .returning();
  }

  async updateItem(tenantId: string, id: string, patch: Partial<CatalogInput>) {
    const [row] = await this.db
      .update(catalogItems)
      .set(patch)
      .where(and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.id, id)))
      .returning();
    if (!row) throw new NotFoundException('Item not found');
    return row;
  }

  async removeItem(tenantId: string, id: string) {
    const rows = await this.db
      .delete(catalogItems)
      .where(and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.id, id)))
      .returning({ id: catalogItems.id });
    if (!rows.length) throw new NotFoundException('Item not found');
  }
}

/**
 * Reads a pasted list, one item per line: "Name - 499", "Name, ₹1,499 per month", "Name | 250 | per kg".
 * Lines without a price become "price on request". Returns the items and the lines it couldn't read.
 */
export function parseCatalogText(text: string): { items: CatalogInput[]; skipped: string[] } {
  const items: CatalogInput[] = [];
  const skipped: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*•\d.)\s]+(?=\D)/, '');
    if (!line) continue;
    const m = line.match(/^(.*?)[\s]*(?:[-–—|,:]|\s)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:\/-)?\s*(?:[|,]\s*)?(.*)$/i);
    if (m && m[1]!.trim().length >= 2) {
      const price = Number(m[2]!.replace(/,/g, ''));
      if (Number.isFinite(price)) {
        const unit = m[3]!.trim().replace(/^[|,]\s*/, '') || null;
        items.push({ name: m[1]!.trim().replace(/[-–—|,:]\s*$/, '').slice(0, 120), pricePaise: Math.round(price * 100), unit: unit?.slice(0, 40) ?? null, available: true });
        continue;
      }
    }
    if (line.length >= 2 && line.length <= 120) items.push({ name: line, pricePaise: null, unit: null, available: true });
    else skipped.push(raw);
  }
  return { items, skipped };
}
