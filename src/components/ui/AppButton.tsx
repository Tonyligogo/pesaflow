import type { ReactNode } from "react";

import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    type PressableProps,
    type StyleProp,
    type ViewStyle,
} from "react-native";

import { useAppTheme } from "../../theme";

import { AppText } from "./AppText";

export interface AppButtonProps extends Omit<
  PressableProps,
  "children" | "style"
> {
  title: string;

  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";

  size?: "sm" | "md" | "lg";

  loading?: boolean;
  fullWidth?: boolean;

  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;

  style?: StyleProp<ViewStyle>;
}

export function AppButton({
  title,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  fullWidth = true,
  leadingIcon,
  trailingIcon,
  accessibilityState,
  style,
  ...props
}: AppButtonProps) {
  const { colors, spacing, radius, layout } = useAppTheme();

  const inactive = disabled || loading;

  const variants = {
    primary: {
      background: colors.primary,
      foreground: colors.onPrimary,
      pressed: colors.primaryPressed,
      border: "transparent",
    },

    secondary: {
      background: colors.primarySoft,
      foreground: colors.primary,
      pressed: colors.surfaceSecondary,
      border: "transparent",
    },

    outline: {
      background: "transparent",
      foreground: colors.primary,
      pressed: colors.surfaceSecondary,
      border: colors.borderStrong,
    },

    ghost: {
      background: "transparent",
      foreground: colors.textSecondary,
      pressed: colors.surfaceSecondary,
      border: "transparent",
    },

    danger: {
      background: colors.expenseSoft,
      foreground: colors.danger,
      pressed: colors.surfaceSecondary,
      border: "transparent",
    },
  };

  const appearance = variants[variant];

  const sizes = {
    sm: 48,
    md: 52,
    lg: 56,
  };

  const foreground = disabled ? colors.disabledText : appearance.foreground;

  return (
    <Pressable
      {...props}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? title}
      accessibilityState={{
        ...accessibilityState,
        disabled: inactive,
        busy: loading,
      }}
      disabled={inactive}
      style={({ pressed }) => [
        styles.base,

        {
          minHeight: Math.max(sizes[size], layout.minimumTouchTarget),

          paddingHorizontal: spacing.xl,
          paddingVertical: spacing.md,

          gap: spacing.sm,

          borderRadius: radius.md,

          backgroundColor: disabled
            ? colors.disabled
            : pressed && !inactive
              ? appearance.pressed
              : appearance.background,

          borderWidth: 1,
          borderColor: disabled ? colors.disabled : appearance.border,

          alignSelf: fullWidth ? "stretch" : "flex-start",
        },

        style,
      ]}
    >
      {loading ? <ActivityIndicator color={foreground} /> : leadingIcon}

      <AppText
        variant="label"
        style={{
          color: foreground,
          flexShrink: 1,
          textAlign: "center",
        }}
      >
        {title}
      </AppText>

      {!loading && trailingIcon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
});
