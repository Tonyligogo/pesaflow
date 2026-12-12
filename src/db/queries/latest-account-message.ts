import { and, desc, eq, inArray } from "drizzle-orm";
import type { DatabaseReader } from "../client";
import { transactions } from "../schema";

/** Query on demand when recovery opens; independent of history filters/pages.
 * Matches the existing source set and timestamp/id ordering. */
export function getLatestAccountMessage(db: DatabaseReader, accountId: string) {
  const t = transactions;
  return db.select({
    counterparty: t.counterparty, description: t.description, direction: t.direction,
    amount: t.amount, currency: t.currency, transactedAt: t.transactedAt, reference: t.reference,
  }).from(t).where(and(eq(t.accountId, accountId), inArray(t.source, ["SMS", "PASTED_MESSAGE", "SHARED_MESSAGE"])))
    .orderBy(desc(t.transactedAt), desc(t.id)).limit(1).get() ?? null;
}
export type LatestAccountMessage = NonNullable<ReturnType<typeof getLatestAccountMessage>>;
