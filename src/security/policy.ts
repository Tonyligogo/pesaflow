export const LOCK_DELAYS = [0, 60, 300] as const;
export type LockDelay = (typeof LOCK_DELAYS)[number];
export type SecurityPreferences = { enabled: boolean; delay: LockDelay };
export const DEFAULT_SECURITY: SecurityPreferences = { enabled: false, delay: 0 };

export function parseSecurity(raw: string | null): SecurityPreferences {
  if (raw === null) return { ...DEFAULT_SECURITY };
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || !('enabled' in value) || !('delay' in value) ||
      typeof value.enabled !== 'boolean' || !LOCK_DELAYS.some(delay => delay === value.delay)) {
    throw new Error('Invalid security preferences');
  }
  return { enabled: value.enabled, delay: value.delay as LockDelay };
}

export function shouldRelock(delay: LockDelay, leftAt: number | null, now: number): boolean {
  return leftAt === null || !Number.isFinite(now) || !Number.isFinite(leftAt) ||
    now < leftAt || now - leftAt >= delay * 1000;
}
