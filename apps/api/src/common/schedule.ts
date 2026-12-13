import type { Logger } from '@nestjs/common';

/**
 * Registers a repeating job at startup without letting a missing Redis hang the API.
 * BullMQ waits for Redis forever, which would stop the API from ever listening; this gives up after
 * `timeoutMs`, logs what's wrong, and lets the API start. The schedule is set the next time it starts.
 */
export async function scheduleOrWarn(logger: Logger, what: string, register: () => Promise<unknown>, timeoutMs = 5000) {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });
  try {
    const result = await Promise.race([register().then(() => 'ok' as const), timeout]);
    if (result === 'timeout') {
      logger.error(`Couldn't schedule ${what}: Redis isn't answering. Start Redis (npm run infra:up locally) and restart the API.`);
    }
  } catch (err) {
    logger.error(`Couldn't schedule ${what}: ${(err as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}
