import type { Account } from "@/db/schema";
import type { LiabilitySummary } from "../services/ingestion/liability-summary";

export interface DateRange {
  startDate: Date;
  endDate: Date;
}

export type BalanceSource = "REPORTED" | "CALCULATED" | "UNKNOWN";

export type BalanceIssue =
  | "OPENING_BALANCE_UNKNOWN"
  | "UNKNOWN_TRANSACTION_FEE"
  | "ESTIMATED_TRANSACTION_TIMESTAMP"
  | "AMBIGUOUS_TRANSACTION_ORDER"
  | "CONFLICTING_REPORTED_BALANCES"
  | "BALANCE_DISCREPANCY"
  | "UNRECONCILED_FULIZA_EVENT"
  | "PROVISIONAL_LIABILITY"
  | "UNSUPPORTED_LIABILITY"
  | "INVALID_FINANCIAL_DATA";

export interface AccountBalance {
  account: Account;

  /**
   * Balance derived from the opening balance
   * and available transaction history.
   */
  calculatedBalance: number | null;

  /**
   * Latest reliable provider-reported snapshot.
   */
  reportedBalance: number | null;
  reportedBalanceAt: Date | null;

  /**
   * Reported balance adjusted using subsequent
   * recorded financial movements.
   */
  reconciledBalance: number | null;

  /**
   * Reconciled balance minus calculated balance.
   */
  balanceDifference: number | null;

  /**
   * Preferred balance for display and aggregation.
   * Liabilities use a negative value.
   */
  effectiveBalance: number | null;

  balanceSource: BalanceSource;

  /**
   * An inferred opening balance is derived from
   * a reliable transaction, not confirmed by the user.
   */
  inferredOpeningBalance: number | null;
  inferredOpeningBalanceAt: Date | null;

  isLiability: boolean;
  isProvisional: boolean;

  liability: LiabilitySummary | null;

  issues: BalanceIssue[];
}

export interface BalanceSummary {
  currency: "KES";

  /**
   * Compatibility field representing net worth.
   */
  totalBalance: number | null;

  totalAssets: number | null;
  totalLiabilities: number | null;
  netWorth: number | null;

  /**
   * Subtotals from accounts with available balances.
   * These may contain provisional estimates.
   */
  knownAssets: number;
  knownLiabilities: number;

  unknownAccountCount: number;
  provisionalAccountCount: number;

  isProvisional: boolean;

  accounts: AccountBalance[];
}

export interface FinancialSummary {
  income: number;
  grossExpenses: number;
  refunds: number;
  fees: number;
  expenses: number;
  netIncome: number;
  totalCredits: number;
  totalDebits: number;
  netCashFlow: number;
  transfersIn: number;
  transfersOut: number;
  loanDisbursements: number;
  loanRepayments: number;
  transactionCount: number;
  reviewCount: number;
}

export interface CategorySpending {
  categoryId: string | null;
  name: string;
  icon: string;
  color: string;
  amount: number;
  transactionCount: number;
  percentage: number;
}

export interface AnalyticsFilters extends DateRange {
  accountId?: string;
}
