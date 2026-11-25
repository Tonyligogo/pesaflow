import type { DrizzleDatabase } from "@/db/client";

import {
    createAccountSchema,
    type CreateAccountInput,
} from "@/validators/accounts";

import { insertAccount } from "@/db/queries/accounts";
import { generateId } from "@/utils/id";

export async function createAccount(
  db: DrizzleDatabase,
  input: CreateAccountInput,
) {
  const data = createAccountSchema.parse(input);

  return insertAccount(db, {
    ...data,
    id: generateId(),
    openingBalanceAt: data.openingBalanceAt ?? new Date(),
  });
}
