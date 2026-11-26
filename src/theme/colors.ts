export const lightColors = {
  // Brand
  primary: "#087F5B",
  primaryPressed: "#066649",
  primarySoft: "#DDF5EA",
  onPrimary: "#FFFFFF",

  // Backgrounds
  background: "#F5F7F6",
  surface: "#FFFFFF",
  surfaceSecondary: "#EDF1EF",
  surfaceElevated: "#FFFFFF",

  // Typography
  text: "#14221B",
  textSecondary: "#506158",
  textMuted: "#64746B",
  textInverse: "#FFFFFF",

  // Borders
  border: "#DDE5E0",
  borderStrong: "#A8B8AF",

  // Financial semantics
  income: "#15803D",
  incomeSoft: "#DCFCE7",

  expense: "#B91C1C",
  expenseSoft: "#FEE2E2",

  transfer: "#2563EB",
  transferSoft: "#DBEAFE",

  liability: "#C2410C",
  liabilitySoft: "#FFEDD5",

  // Feedback
  success: "#15803D",
  warning: "#B45309",
  warningSoft: "#FEF3C7",
  danger: "#B91C1C",
  info: "#2563EB",

  // Other
  disabled: "#DDE5E0",
  disabledText: "#64746B",
  overlay: "rgba(0, 0, 0, 0.45)",

  // Financial overview card
  balanceCard: "#075B45",
  balanceCardText: "#FFFFFF",
  balanceCardMuted: "#C9EADD",
};

export type ThemeColors = typeof lightColors;

export const darkColors: ThemeColors = {
  primary: "#53D8AB",
  primaryPressed: "#37BE91",
  primarySoft: "#193B2F",
  onPrimary: "#082A1E",

  background: "#101714",
  surface: "#19221D",
  surfaceSecondary: "#222D26",
  surfaceElevated: "#28342C",

  text: "#F1F5F2",
  textSecondary: "#BCCAC1",
  textMuted: "#9EAEA4",
  textInverse: "#101714",

  border: "#344239",
  borderStrong: "#667B6D",

  income: "#4ADE80",
  incomeSoft: "#163A25",

  expense: "#FCA5A5",
  expenseSoft: "#402323",

  transfer: "#93C5FD",
  transferSoft: "#1E314B",

  liability: "#FDBA74",
  liabilitySoft: "#402D1D",

  success: "#4ADE80",
  warning: "#FCD34D",
  warningSoft: "#413719",
  danger: "#FCA5A5",
  info: "#93C5FD",

  disabled: "#303D34",
  disabledText: "#93A59A",
  overlay: "rgba(0, 0, 0, 0.65)",

  balanceCard: "#075B45",
  balanceCardText: "#FFFFFF",
  balanceCardMuted: "#C9EADD",
};
