import type { TextStyle } from "react-native";

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
  "3xl": 48,
  "4xl": 64,
} as const;

export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  "2xl": 24,
  full: 9999,
} as const;

export const typography = {
  display: {
    fontSize: 36,
    lineHeight: 44,
    fontWeight: "700",
  },

  h1: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: "700",
  },

  h2: {
    fontSize: 22,
    lineHeight: 30,
    fontWeight: "600",
  },

  h3: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "600",
  },

  body: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "400",
  },

  bodyMedium: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
  },

  bodySmall: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "400",
  },

  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },

  caption: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
  },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

export const layout = {
  screenPadding: 20,
  minimumTouchTarget: 48,
  iconSmall: 16,
  iconMedium: 20,
  iconLarge: 24,
  tabBarHeight: 64,
} as const;
