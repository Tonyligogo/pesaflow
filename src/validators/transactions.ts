import { z } from "zod";

import { TRANSACTION_DIRECTIONS, TRANSACTION_TYPES } from "@/types/finance";

export const createTransactionSchema = z.object({
  accountId: z.string().min(1),

  categoryId: z.string().min(1).optional(),

  merchantId: z.string().min(1).optional(),

  reference: z.string().trim().min(1).optional(),

  amount: z.number().int().positive().refine(Number.isSafeInteger),

  fee: z.number().int().nonnegative().refine(Number.isSafeInteger).default(0),

  direction: z.enum(TRANSACTION_DIRECTIONS),

  type: z.enum(TRANSACTION_TYPES),

  counterparty: z.string().trim().optional(),

  description: z.string().trim().optional(),

  notes: z.string().trim().optional(),

  transactedAt: z.date(),
});

export type CreateTransactionInput = z.input<typeof createTransactionSchema>;
