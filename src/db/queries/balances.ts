import type { DrizzleDatabase } from "../client";

import { creditFacilityObservations, transactions } from "../schema";

import { getAccounts } from "./accounts";

import {
  projectAccountBalance,
  summarizeAccountBalances,
} from "../../services/ingestion/balance-sync";

import type {
  BalanceObservation,
  BalanceTransaction,
} from "../../services/ingestion/balance-sync";

import type { AccountBalance, BalanceSummary } from "../../types/analytics";

/**
 * Group records by their associated account.
 */
function addToGroup<T>(
  groups: Map<string, T[]>,
  accountId: string,
  item: T,
): void {
  const existing = groups.get(accountId);

  if (existing) {
    existing.push(item);
  } else {
    groups.set(accountId, [item]);
  }
}

/**
 * Retrieve and project all financial account balances.
 */
export async function getAccountBalances(
  db: DrizzleDatabase,
  includeArchived = false,
  asOf = new Date(),
): Promise<AccountBalance[]> {
  const accounts = await getAccounts(db, includeArchived);

  if (accounts.length === 0) {
    return [];
  }

  // 1. Retrieve the financial ledger fields
  // required for balance projection.
  const transactionRows = db
    .select({
      accountId: transactions.accountId,

      direction: transactions.direction,
      amount: transactions.amount,
      fee: transactions.fee,
      isFeeKnown: transactions.isFeeKnown,

      balanceAfter: transactions.balanceAfter,

      transactedAt: transactions.transactedAt,
      isTimestampEstimated: transactions.isTimestampEstimated,
    })
    .from(transactions)
    .all();

  // 2. Retrieve credit facility observations.
  const observationRows = db
    .select({
      accountId: creditFacilityObservations.accountId,

      walletAccountId: creditFacilityObservations.walletAccountId,

      outstandingAmount: creditFacilityObservations.outstandingAmount,

      availableLimit: creditFacilityObservations.availableLimit,

      walletBalanceAfter: creditFacilityObservations.walletBalanceAfter,

      dueDate: creditFacilityObservations.dueDate,

      observedAt: creditFacilityObservations.observedAt,

      createdAt: creditFacilityObservations.createdAt,

      isTimestampEstimated: creditFacilityObservations.isTimestampEstimated,
    })
    .from(creditFacilityObservations)
    .all();

  // 3. Group transactions by financial account.
  const transactionsByAccount = new Map<string, BalanceTransaction[]>();

  for (const row of transactionRows) {
    const { accountId, ...transaction } = row;

    addToGroup(transactionsByAccount, accountId, transaction);
  }

  // 4. Group observations by liability account
  // and the associated M-Pesa wallet.
  const observationsByAccount = new Map<string, BalanceObservation[]>();

  for (const observation of observationRows) {
    addToGroup(observationsByAccount, observation.accountId, observation);

    if (
      observation.walletAccountId &&
      observation.walletAccountId !== observation.accountId
    ) {
      addToGroup(
        observationsByAccount,
        observation.walletAccountId,
        observation,
      );
    }
  }

  // 5. Calculate each account's financial position.
  return accounts.map((account) =>
    projectAccountBalance({
      account,

      transactions: transactionsByAccount.get(account.id) ?? [],

      observations: observationsByAccount.get(account.id) ?? [],

      asOf,
    }),
  );
}

/**
 * Return the aggregate financial position
 * of the selected collection of accounts.
 */
export async function getBalanceSummary(
  db: DrizzleDatabase,
  includeArchived = false,
  asOf = new Date(),
): Promise<BalanceSummary> {
  const accounts = await getAccountBalances(db, includeArchived, asOf);

  return summarizeAccountBalances(accounts);
}
