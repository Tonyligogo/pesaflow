import type { AccountProvider, AccountType } from "../../types/finance";

export interface AccountDefaults {
  name: string;
  type: AccountType;
  currency: "KES";
  icon: string;
  color: string;
}

export const ACCOUNT_DEFAULTS: Partial<
  Record<AccountProvider, AccountDefaults>
> = {
  MPESA: {
    name: "M-Pesa",
    type: "MOBILE_MONEY",
    currency: "KES",
    icon: "smartphone",
    color: "#16A34A",
  },

  MSHWARI: {
    name: "M-Shwari",
    type: "SAVINGS",
    currency: "KES",
    icon: "piggy-bank",
    color: "#2563EB",
  },

  ZIIDI: {
    name: "Ziidi",
    type: "INVESTMENT",
    currency: "KES",
    icon: "chart-no-axes-combined",
    color: "#9333EA",
  },

  FULIZA: {
    name: "Fuliza",
    type: "OVERDRAFT",
    currency: "KES",
    icon: "wallet",
    color: "#EA580C",
  },
};

export function getAccountDefaults(
  provider: AccountProvider,
): AccountDefaults | undefined {
  return ACCOUNT_DEFAULTS[provider];
}
