import type { Merchant, Transaction } from "../../db/schema";

export type MerchantPreferenceTransaction = Pick<
  Transaction,
  | "merchantId"
  | "type"
  | "direction"
  | "operation"
  | "transferGroupId"
  | "reversalOfId"
  | "categoryId"
>;

export interface MerchantCategoryPreferenceOptions {
  rememberForFuture?: boolean;
  applyToUncategorized?: boolean;
}

export function canRememberMerchantCategory(
  transaction: MerchantPreferenceTransaction,
): boolean {
  return (
    Boolean(transaction.merchantId) &&
    transaction.type === "EXPENSE" &&
    transaction.direction === "DEBIT" &&
    transaction.transferGroupId === null &&
    transaction.reversalOfId === null &&
    (transaction.operation === "BUY_GOODS" ||
      transaction.operation === "PAY_BILL")
  );
}

export function canApplyMerchantCategoryToHistory(
  transaction: MerchantPreferenceTransaction,
  merchantId: string,
): boolean {
  return (
    canRememberMerchantCategory(transaction) &&
    transaction.merchantId === merchantId &&
    transaction.categoryId === null
  );
}

export function getValidMerchantDefaultCategoryId(
  merchant: Pick<Merchant, "defaultCategoryId">,
  category:
    | { id: string; type: string; isArchived: boolean }
    | null
    | undefined,
  type: Transaction["type"],
): string | null {
  if (
    type !== "EXPENSE" ||
    !merchant.defaultCategoryId ||
    !category ||
    category.id !== merchant.defaultCategoryId ||
    category.isArchived ||
    category.type !== "EXPENSE"
  ) {
    return null;
  }
  return category.id;
}
