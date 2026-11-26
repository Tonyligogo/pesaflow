import { Tabs } from "expo-router";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        tabBarActiveTintColor: "#087F5B",
      }}
    >
      <Tabs.Screen name="home" options={{ title: "Home" }} />

      <Tabs.Screen name="accounts" options={{ title: "Accounts" }} />

      <Tabs.Screen name="activity" options={{ title: "Activity" }} />

      <Tabs.Screen name="insights" options={{ title: "Insights" }} />
    </Tabs>
  );
}
