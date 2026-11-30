import { createContext, useContext, type ReactNode } from "react";


import { darkColors, lightColors } from "./colors";

import { layout, radius, spacing, typography } from "./tokens";

import { useAppearancePreference } from "./appearance";
import type { AppTheme } from "./types";

const sharedTokens = {
  spacing,
  radius,
  typography,
  layout,
};

const lightTheme: AppTheme = {
  ...sharedTokens,

  mode: "light",
  isDark: false,
  colors: lightColors,
};

const darkTheme: AppTheme = {
  ...sharedTokens,

  mode: "dark",
  isDark: true,
  colors: darkColors,
};

const ThemeContext = createContext<AppTheme | null>(null);

interface AppThemeProviderProps {
  children: ReactNode;
}

export function AppThemeProvider({ children }: AppThemeProviderProps) {
  const { mode: colorScheme } = useAppearancePreference();

  const theme = colorScheme === "dark" ? darkTheme : lightTheme;

  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
}

export function useAppTheme(): AppTheme {
  const theme = useContext(ThemeContext);

  if (!theme) {
    throw new Error("useAppTheme must be used within AppThemeProvider");
  }

  return theme;
}
