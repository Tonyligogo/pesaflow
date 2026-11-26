import { StyleSheet, Text, type TextProps } from "react-native";

import {
    useAppTheme,
    type ThemeColors,
    type TypographyVariant,
} from "../../theme";

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  tone?: keyof ThemeColors;
  tabular?: boolean;
}

export function AppText({
  variant = "body",
  tone = "text",
  tabular = false,
  style,
  ...props
}: AppTextProps) {
  const { colors, typography } = useAppTheme();

  return (
    <Text
      {...props}
      style={[
        typography[variant],

        {
          color: colors[tone],
        },

        tabular && styles.tabular,

        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  tabular: {
    fontVariant: ["tabular-nums"],
  },
});
