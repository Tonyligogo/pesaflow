import { and, desc, eq, lt, or } from "drizzle-orm";
import type { DatabaseReader } from "../client";
import { categories, creditFacilityObservations, transactions } from "../schema";
import { ledgerPeriodWhere, facilityPeriodWhere, type AccountBounds } from "./account-period";

export const ACCOUNT_HISTORY_PAGE_SIZE = 20;
/** at is milliseconds since epoch, not the database's encoded timestamp. */
export interface AccountHistoryCursor { at: number; id: string }
export interface AccountHistoryPage<Row> { rows: Row[]; nextCursor: AccountHistoryCursor | undefined }

function cursorDate(cursor: AccountHistoryCursor): Date {
  const at = new Date(cursor.at);
  if (!Number.isFinite(at.getTime()) || !cursor.id) throw new Error("Invalid account history cursor");
  return at;
}
function page<Row>(rows: Row[], identity: (row: Row) => { id: string; at: Date }): AccountHistoryPage<Row> {
  const visible = rows.slice(0, ACCOUNT_HISTORY_PAGE_SIZE);
  const last = visible[visible.length - 1];
  if (rows.length <= ACCOUNT_HISTORY_PAGE_SIZE || !last) return { rows: visible, nextCursor: undefined };
  const { id, at } = identity(last);
  return { rows: visible, nextCursor: { id, at: at.getTime() } };
}

export function getLedgerHistoryPage(db: DatabaseReader, accountId: string, bounds: AccountBounds, cursor: AccountHistoryCursor | null = null) {
  const t = transactions;
  const at = cursor ? cursorDate(cursor) : undefined;
  const rows = db.select({
    id: t.id, counterparty: t.counterparty, description: t.description, operation: t.operation,
    direction: t.direction, amount: t.amount, currency: t.currency, transactedAt: t.transactedAt,
    categoryName: categories.name,
  }).from(t).leftJoin(categories, eq(t.categoryId, categories.id))
    .where(and(ledgerPeriodWhere(accountId, bounds), cursor && at ? or(
      lt(t.transactedAt, at), and(eq(t.transactedAt, at), lt(t.id, cursor.id)),
    ) : undefined))
    .orderBy(desc(t.transactedAt), desc(t.id)).limit(ACCOUNT_HISTORY_PAGE_SIZE + 1).all();
  return page(rows, row => ({ id: row.id, at: row.transactedAt }));
}

export function getFacilityHistoryPage(db: DatabaseReader, accountId: string, bounds: AccountBounds, cursor: AccountHistoryCursor | null = null) {
  const o = creditFacilityObservations;
  const at = cursor ? cursorDate(cursor) : undefined;
  const rows = db.select({ id: o.id, operation: o.operation, amount: o.amount, observedAt: o.observedAt })
    .from(o).where(and(facilityPeriodWhere(accountId, bounds), cursor && at ? or(
      lt(o.observedAt, at), and(eq(o.observedAt, at), lt(o.id, cursor.id)),
    ) : undefined))
    .orderBy(desc(o.observedAt), desc(o.id)).limit(ACCOUNT_HISTORY_PAGE_SIZE + 1).all();
  return page(rows, row => ({ id: row.id, at: row.observedAt }));
}
export type LedgerHistoryRow = ReturnType<typeof getLedgerHistoryPage>["rows"][number];
export type FacilityHistoryRow = ReturnType<typeof getFacilityHistoryPage>["rows"][number];
