import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, count, eq, gte } from 'drizzle-orm';
import type { ZodType, ZodTypeDef } from 'zod';
import { aiGenerations, Database, InjectDb } from '../database';
import { DEFAULT_MODELS, ImageInput, PROVIDERS, ProviderName } from './providers';

export interface AiRequest {
  tenantId?: string;
  /** Short feature key for logs and limits, e.g. "review_reply". */
  feature: string;
  /** "write" for user-facing text, "fast" for cheap classification. */
  tier?: 'write' | 'fast';
  system: string;
  prompt: string;
  /** Pictures for the model to read, e.g. a bill photo. Not stored in the log. */
  images?: ImageInput[];
  maxTokens?: number;
  temperature?: number;
  refType?: string;
  refId?: string;
  /** Returns a reason when the output breaks a rule; the model gets one retry with that feedback. */
  validate?: (text: string) => string | null;
  /** Output used when no API key is configured (development). */
  simulate?: () => string;
}

export interface AiResult<T = string> {
  value: T;
  generationId: string;
  simulated: boolean;
}

export class AiError extends Error {}
/** The model's output broke a guardrail twice in a row. */
export class AiRejectedError extends AiError {}

/** One AI entry point for every product: provider-agnostic, logged, with guardrail retries. */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly provider: ProviderName;

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly config: ConfigService,
  ) {
    this.provider = config.get<ProviderName>('AI_PROVIDER') ?? 'anthropic';
  }

  get configured() {
    return !!this.config.get('AI_API_KEY');
  }

  async complete(req: AiRequest): Promise<AiResult> {
    const model =
      (req.tier === 'fast' ? this.config.get<string>('AI_MODEL_FAST') : this.config.get<string>('AI_MODEL_WRITE')) ||
      DEFAULT_MODELS[this.provider][req.tier === 'fast' ? 'fast' : 'write'];

    let prompt = req.prompt;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const started = Date.now();
      const base = {
        tenantId: req.tenantId,
        feature: req.feature,
        provider: this.configured ? this.provider : 'simulated',
        model,
        input: { system: req.system, prompt, ...(req.images?.length ? { images: `${req.images.length} image(s), not stored` } : {}) },
        refType: req.refType,
        refId: req.refId,
        simulated: !this.configured,
      };
      let text: string;
      let usage: { inputTokens?: number; outputTokens?: number } = {};
      try {
        if (!this.configured) {
          text = req.simulate?.() ?? '[AI is not configured: set AI_API_KEY]';
        } else {
          const r = await PROVIDERS[this.provider]({
            model,
            system: req.system,
            prompt,
            images: req.images,
            maxTokens: req.maxTokens ?? 600,
            temperature: req.temperature ?? 0.5,
            json: false,
            timeoutMs: this.config.get<number>('AI_TIMEOUT_MS') ?? 30_000,
            apiKey: this.config.getOrThrow('AI_API_KEY'),
          });
          text = r.text.trim();
          usage = { inputTokens: r.inputTokens, outputTokens: r.outputTokens };
        }
      } catch (err) {
        const message = (err as Error).message;
        await this.log({ ...base, status: 'error', error: message.slice(0, 1000), latencyMs: Date.now() - started });
        this.logger.error(`AI ${req.feature} failed: ${message}`);
        throw new AiError('The AI service is unavailable right now. Try again in a minute.');
      }

      const problem = req.validate?.(text) ?? null;
      const generationId = await this.log({
        ...base,
        status: problem ? 'rejected' : 'ok',
        output: text,
        error: problem,
        latencyMs: Date.now() - started,
        ...usage,
      });
      if (!problem) return { value: text, generationId, simulated: !this.configured };
      if (attempt === 2 || !this.configured) throw new AiRejectedError(problem);
      prompt = `${req.prompt}\n\nYour previous answer was rejected because: ${problem}. Write it again and fix that.`;
    }
    throw new AiRejectedError('Unreachable');
  }

  /** Asks for JSON and validates it with zod. Code fences and surrounding prose are tolerated. */
  async completeJson<T>(req: AiRequest, schema: ZodType<T, ZodTypeDef, unknown>): Promise<AiResult<T>> {
    let parsed: T | undefined;
    const res = await this.complete({
      ...req,
      system: `${req.system}\n\nRespond with a single JSON object only. No prose, no code fences.`,
      validate: (text) => {
        const json = extractJson(text);
        if (json === undefined) return 'the answer was not valid JSON';
        const r = schema.safeParse(json);
        if (!r.success) return `the JSON did not match the schema (${r.error.issues[0]?.message})`;
        parsed = r.data;
        return req.validate?.(text) ?? null;
      },
    });
    return { ...res, value: parsed as T };
  }

  /** Number of successful generations for a tenant since a date, for plan limits. */
  async usage(tenantId: string, since: Date, feature?: string) {
    const [row] = await this.db
      .select({ n: count() })
      .from(aiGenerations)
      .where(
        and(
          eq(aiGenerations.tenantId, tenantId),
          eq(aiGenerations.status, 'ok'),
          gte(aiGenerations.createdAt, since),
          feature ? eq(aiGenerations.feature, feature) : undefined,
        ),
      );
    return row?.n ?? 0;
  }

  private async log(values: typeof aiGenerations.$inferInsert): Promise<string> {
    const [row] = await this.db.insert(aiGenerations).values(values).returning({ id: aiGenerations.id });
    return row!.id;
  }
}

export function extractJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return undefined;
  }
}
