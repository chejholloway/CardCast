import { log } from '../log';

const TIMEOUT_MS = 1500;
const RETRY_AFTER_MS = 60_000;

let downUntil = 0;

/**
 * Runs a database call. If the database is gone or slow, uses the fallback and
 * leaves the database alone for a minute, so an outage can't stop previews.
 */
export const withDatabase = async <T>(
  call: () => Promise<T>,
  fallback: () => T
): Promise<T> => {
  if (Date.now() < downUntil) return fallback();

  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      call(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Database timed out')),
          TIMEOUT_MS
        );
      }),
    ]);
  } catch (error) {
    downUntil = Date.now() + RETRY_AFTER_MS;
    log.warn('Database unavailable, using the fallback', {
      error: error instanceof Error ? error.message : String(error),
    });
    return fallback();
  } finally {
    clearTimeout(timer);
  }
};
