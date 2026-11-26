import { ThemeColors } from "./colors";
import type { layout, radius, spacing, typography } from "./tokens";

export type ThemeMode = "light" | "dark";

export interface AppTheme {
  mode: ThemeMode;
  isDark: boolean;

  colors: ThemeColors;

  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  layout: typeof layout;
}
