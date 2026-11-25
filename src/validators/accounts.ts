import { z } from "zod";

import { ACCOUNT_PROVIDERS, ACCOUNT_TYPES } from "@/types/finance";

export const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(100),

  type: z.enum(ACCOUNT_TYPES),

  provider: z.enum(ACCOUNT_PROVIDERS),

  currency: z.literal("KES").default("KES"),

  accountIdentifier: z.string().trim().max(100).optional(),

  openingBalance: z.number().int().refine(Number.isSafeInteger).default(0),

  openingBalanceAt: z.date().optional(),

  color: z.string().optional(),

  icon: z.string().optional(),
});

export type CreateAccountInput = z.input<typeof createAccountSchema>;
