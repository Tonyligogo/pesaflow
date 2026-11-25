import { asc, eq } from "drizzle-orm";

import type { DrizzleDatabase } from "../client";
import { accounts, type NewAccount } from "../schema";

export async function getAccounts(
  db: DrizzleDatabase,
  includeArchived = false,
) {
  return db
    .select()
    .from(accounts)
    .where(includeArchived ? undefined : eq(accounts.isArchived, false))
    .orderBy(asc(accounts.createdAt));
}

export async function getAccountById(db: DrizzleDatabase, id: string) {
  const [account] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, id))
    .limit(1);

  return account ?? null;
}

export async function insertAccount(db: DrizzleDatabase, data: NewAccount) {
  const [account] = await db.insert(accounts).values(data).returning();

  return account;
}

export type AccountUpdate = Partial<
  Pick<
    NewAccount,
    "name" | "color" | "icon" | "accountIdentifier" | "isArchived"
  >
>;

export async function updateAccount(
  db: DrizzleDatabase,
  id: string,
  data: AccountUpdate,
) {
  const [account] = await db
    .update(accounts)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(accounts.id, id))
    .returning();

  return account ?? null;
}

export async function archiveAccount(db: DrizzleDatabase, id: string) {
  return updateAccount(db, id, {
    isArchived: true,
  });
}

export async function restoreAccount(db: DrizzleDatabase, id: string) {
  return updateAccount(db, id, {
    isArchived: false,
  });
}
