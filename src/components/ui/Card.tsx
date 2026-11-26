import { View, type ViewProps } from "react-native";

import { useAppTheme, type ThemeColors } from "../../theme";

export interface CardProps extends ViewProps {
  variant?: "default" | "outlined" | "soft";
  padding?: number;
  background?: keyof ThemeColors;
}

export function Card({
  variant = "default",
  padding,
  background,
  style,
  ...props
}: CardProps) {
  const { colors, spacing, radius } = useAppTheme();

  const backgroundColor = background
    ? colors[background]
    : variant === "soft"
      ? colors.surfaceSecondary
      : colors.surface;

  return (
    <View
      {...props}
      style={[
        {
          backgroundColor,

          borderRadius: radius.lg,

          padding: padding ?? spacing.lg,

          borderWidth: variant === "outlined" ? 1 : 0,

          borderColor: colors.border,
        },

        style,
      ]}
    />
  );
}
