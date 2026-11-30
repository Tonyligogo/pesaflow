export const lightColors = {
  // Brand
  primary: "#344B12",
  primaryPressed: "#26380C",
  primarySoft: "#E7EBDD",
  onPrimary: "#FFFFFF",

  // Backgrounds and surfaces
  background: "#F8F9F3",
  surface: "#FFFFFF",
  surfaceSecondary: "#E7EBDD",
  surfaceElevated: "#FFFFFF",

  // Text
  text: "#20271A",
  textSecondary: "#49543D",
  textMuted: "#626B57",
  textInverse: "#FFFFFF",

  // Borders
  border: "#DCE3D0",
  borderStrong: "#B8C3A8",

  // Financial colors
  income: "#365B12",
  incomeSoft: "#E5EED5",

  expense: "#B93F3B",
  expenseSoft: "#FBE8E5",

  transfer: "#46648B",
  transferSoft: "#E7EDF5",

  liability: "#97601F",
  liabilitySoft: "#F7EBD9",

  // Feedback
  success: "#365B12",

  warning: "#8C601A",
  warningSoft: "#FAF0D9",

  danger: "#B93F3B",
  info: "#46648B",

  // Disabled states
  disabled: "#E2E6D9",
  disabledText: "#7A8370",

  // Modal overlays
  overlay: "rgba(13, 16, 11, 0.45)",

  // Balance cards
  balanceCard: "#344B12",
  balanceCardText: "#F7F8EE",
  balanceCardMuted: "#DCE8C2",
};

export const darkColors: ThemeColors = {
  // Brand
  primary: "#D6FA4B",
  primaryPressed: "#BBD83E",
  primarySoft: "#293519",
  onPrimary: "#19200A",

  // Backgrounds and surfaces
  background: "#0D100B",
  surface: "#1C2117",
  surfaceSecondary: "#30382A",
  surfaceElevated: "#252C20",

  // Text
  text: "#F7F8EE",
  textSecondary: "#C1C7BB",
  textMuted: "#A3A998",
  textInverse: "#19200A",

  // Borders
  border: "#30392A",
  borderStrong: "#4A5540",

  // Financial colors
  income: "#D6FA4B",
  incomeSoft: "#293519",

  expense: "#F3A6A0",
  expenseSoft: "#382321",

  transfer: "#A6BDDD",
  transferSoft: "#222E3D",

  liability: "#E8BF87",
  liabilitySoft: "#382D1F",

  // Feedback
  success: "#D6FA4B",

  warning: "#E9CD79",
  warningSoft: "#38321D",

  danger: "#F3A6A0",
  info: "#A6BDDD",

  // Disabled states
  disabled: "#292F24",
  disabledText: "#89917F",

  // Modal overlays
  overlay: "rgba(0, 0, 0, 0.65)",

  // Balance cards
  balanceCard: "#303A13",
  balanceCardText: "#F7F8EE",
  balanceCardMuted: "#C1C7BB",
};

export type ThemeColors = typeof lightColors;
