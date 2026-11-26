import { View } from "react-native";

import { useAppTheme } from "../../theme";
import { formatMoney } from "../../utils/money";

import { AppText, type AppTextProps } from "./AppText";

export interface MoneyTextProps extends Omit<AppTextProps, "children"> {
  amount: number | null;

  isProvisional?: boolean;

  showProvisionalLabel?: boolean;

  unknownLabel?: string;
}

export function MoneyText({
  amount,
  variant = "h2",
  tone = "text",

  isProvisional = false,
  showProvisionalLabel = true,

  unknownLabel = "Unknown",

  ...props
}: MoneyTextProps) {
  const { spacing } = useAppTheme();

  const isKnown = amount !== null && Number.isSafeInteger(amount);

  const formattedAmount = isKnown ? formatMoney(amount) : unknownLabel;

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText
        {...props}
        variant={variant}
        tabular
        tone={isKnown ? tone : "textMuted"}
      >
        {formattedAmount}
      </AppText>

      {isKnown && isProvisional && showProvisionalLabel && (
        <AppText variant="caption" tone="warning">
          Provisional balance
        </AppText>
      )}
    </View>
  );
}
