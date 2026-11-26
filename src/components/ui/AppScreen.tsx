import type { ReactNode } from "react";

import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { SafeAreaView, type Edge } from "react-native-safe-area-context";

import { useAppTheme } from "../../theme";

export interface AppScreenProps {
  children: ReactNode;

  padded?: boolean;

  edges?: readonly Edge[];

  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

export function AppScreen({
  children,
  padded = true,

  edges = ["top", "left", "right", "bottom"],

  style,
  contentStyle,
}: AppScreenProps) {
  const { colors, layout } = useAppTheme();

  return (
    <SafeAreaView
      edges={edges}
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.container,

          padded && {
            paddingHorizontal: layout.screenPadding,
          },

          contentStyle,
        ]}
      >
        {children}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
