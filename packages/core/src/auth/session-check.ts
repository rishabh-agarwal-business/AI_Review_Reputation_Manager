import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { Database, InjectDb, sessions, users } from '../database';

/** How long a "this session is still allowed" answer is reused, to spare the database on every request. */
const CACHE_MS = 10_000;

/**
 * Is the session behind an access token still allowed? Access tokens live 15 minutes, so without this
 * a signed-out device, a revoked session or a blocked user kept working until the token ran out.
 * Rotated sessions (replaced by a refresh) still count, so tabs refreshing at once don't sign out.
 */
@Injectable()
export class SessionCheck {
  private readonly cache = new Map<string, { ok: boolean; until: number }>();

  constructor(@InjectDb() private readonly db: Database) {}

  async allowed(sessionId: string): Promise<boolean> {
    const hit = this.cache.get(sessionId);
    if (hit && hit.until > Date.now()) return hit.ok;
    const [row] = await this.db
      .select({ revokedAt: sessions.revokedAt, reason: sessions.revokedReason, blockedAt: users.blockedAt })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.id, sessionId))
      .limit(1);
    const ok = !!row && !row.blockedAt && (!row.revokedAt || row.reason === 'rotated');
    if (this.cache.size > 5000) this.cache.clear();
    this.cache.set(sessionId, { ok, until: Date.now() + CACHE_MS });
    return ok;
  }

  /** Forget cached answers, after sign-outs or blocks, so they apply at once in this process. */
  forget() {
    this.cache.clear();
  }
}
