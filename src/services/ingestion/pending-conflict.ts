import { and, eq } from "drizzle-orm";
import type { DatabaseReader } from "../../db/client";
import { accounts, transactions } from "../../db/schema";
import { normalizeReceipt } from "./pending-recovery-policy";

export function getConflictCandidates(db: DatabaseReader, reference: string) {
  const normalized = normalizeReceipt(reference);
  if (!normalized) return [];
  return db
    .select({ transaction: transactions, accountName: accounts.name })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        eq(accounts.provider, "MPESA"),
        eq(transactions.reference, normalized),
      ),
    )
    .all();
}
