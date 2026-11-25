export const ACCOUNT_TYPES = [
  "MOBILE_MONEY",
  "BANK",
  "CASH",
  "CREDIT_CARD",
  "SAVINGS",
  "INVESTMENT",
  "OVERDRAFT",
  "LOAN",
  "OTHER",
] as const;

export const ACCOUNT_PROVIDERS = [
  "MPESA",
  "MSHWARI",
  "ZIIDI",
  "FULIZA",
  "AIRTEL_MONEY",
  "EQUITY",
  "KCB",
  "COOPERATIVE",
  "NCBA",
  "ABSA",
  "STANBIC",
  "CASH",
  "OTHER",
] as const;

export const TRANSACTION_DIRECTIONS = ["CREDIT", "DEBIT"] as const;

export const TRANSACTION_TYPES = [
  "INCOME",
  "EXPENSE",
  "TRANSFER",
  "REFUND",
  "REVERSAL",
  "LOAN_DISBURSEMENT",
  "LOAN_REPAYMENT",
  "ADJUSTMENT",
  "UNKNOWN",
] as const;

export const CATEGORY_TYPES = ["INCOME", "EXPENSE"] as const;

export const TRANSACTION_SOURCES = [
  "SMS",
  "PASTED_MESSAGE",
  "SHARED_MESSAGE",
  "STATEMENT",
  "MANUAL",
] as const;

export const TRANSACTION_OPERATIONS = [
  "SEND_MONEY",
  "RECEIVE_MONEY",
  "BUY_GOODS",
  "PAY_BILL",
  "BUY_AIRTIME",
  "WITHDRAW_CASH",
  "DEPOSIT_CASH",
  "BANK_CREDIT",
  "BANK_DEBIT",
  "BANK_TRANSFER",
  "CARD_PAYMENT",
  "LOAN_DISBURSEMENT",
  "LOAN_REPAYMENT",
  "REVERSAL",
  "TRANSFER_FROM_ACCOUNT",
  "TRANSFER_TO_ACCOUNT",
  "OVERDRAFT_BORROWING",
  "OVERDRAFT_REPAYMENT",
  "UNKNOWN",
] as const;

export type TransactionOperation = (typeof TRANSACTION_OPERATIONS)[number];

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export type AccountProvider = (typeof ACCOUNT_PROVIDERS)[number];

export type TransactionDirection = (typeof TRANSACTION_DIRECTIONS)[number];

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export type CategoryType = (typeof CATEGORY_TYPES)[number];

export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];
