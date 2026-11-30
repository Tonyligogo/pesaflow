import { OnboardingGate } from "@/onboarding/OnboardingGate";
import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { Tabs } from "expo-router";
import { StyleSheet } from "react-native";

export default function TabsLayout() {
  const { colors } = useAppTheme();
  return (
    <OnboardingGate>
      <Tabs
        screenOptions={{
          headerShown: false,

          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,

          tabBarShowLabel: true,
          tabBarLabelPosition: "below-icon",

          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            borderTopWidth: StyleSheet.hairlineWidth,

            elevation: 0,
            shadowOpacity: 0,
            paddingTop: 8,
          },

          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "500",
          },

          tabBarItemStyle: {
            paddingVertical: 4,
          },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: "Home",
            tabBarIcon: ({ color }) => (
              <AntDesign name="home" size={20} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="accounts"
          options={{
            title: "Accounts",
            tabBarIcon: ({ color }) => (
              <AntDesign name="credit-card" size={20} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="activity"
          options={{
            title: "Activity",
            tabBarIcon: ({ color }) => (
              <AntDesign name="swap" size={20} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="insights"
          options={{
            title: "Insights",
            tabBarIcon: ({ color }) => (
              <AntDesign name="pie-chart" size={20} color={color} />
            ),
          }}
        />
      </Tabs>
    </OnboardingGate>
  );
}
