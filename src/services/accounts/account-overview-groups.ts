import type { AccountOverview } from "../../db/queries/accounts-overview";

const GROUPS = ["Mobile wallets", "Bank accounts", "Savings & investments", "Borrowing", "Other accounts"] as const;
export type AccountGroup = (typeof GROUPS)[number];
const order: Record<string, number> = { MPESA: 0, MSHWARI: 0, ZIIDI: 1, FULIZA: 0 };

// Future bank imports should use a bank account type. Unrecognized types
// remain visible rather than being silently omitted or misclassified.
export function accountGroup(account: AccountOverview): AccountGroup {
  const type = account.type.toUpperCase();
  if (account.kind === "FACILITY" || ["OVERDRAFT", "LOAN", "CREDIT_CARD", "CREDIT"].includes(type)) return "Borrowing";
  if (account.provider === "MPESA" || ["MOBILE_WALLET", "MOBILE_MONEY", "WALLET"].includes(type)) return "Mobile wallets";
  if (["BANK", "BANK_ACCOUNT", "CURRENT_ACCOUNT", "CHECKING", "CHECKING_ACCOUNT"].includes(type)) return "Bank accounts";
  if (["MSHWARI", "ZIIDI"].includes(account.provider) || ["SAVINGS", "SAVINGS_ACCOUNT", "INVESTMENT", "INVESTMENT_ACCOUNT"].includes(type)) return "Savings & investments";
  return "Other accounts";
}

export function groupAccounts(rows: readonly AccountOverview[]) {
  const groups = new Map<AccountGroup, AccountOverview[]>();
  for (const row of rows) {
    const group = accountGroup(row);
    const list = groups.get(group);
    if (list) list.push(row);
    else groups.set(group, [row]);
  }
  return GROUPS.flatMap(title => {
    const accounts = groups.get(title);
    if (!accounts?.length) return [];
    accounts.sort((a,b) => (order[a.provider] ?? 99) - (order[b.provider] ?? 99) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return [{ title, accounts }];
  });
}
