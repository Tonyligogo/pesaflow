import { useRouter } from "expo-router";

import { PremiumHome } from "@/components/home/PremiumHome";
import AntDesign from "@react-native-vector-icons/ant-design";

const icons = {
  left: "left",
  right: "right",
  credit: "arrow-down",
  debit: "arrow-up",
  wallet: "wallet",
  settings: "setting",
} as const;

export default function HomeScreen() {
  const router = useRouter();

  return (
    <PremiumHome
      onOpenSettings={() => router.push("/onboarding")}
      renderIcon={(name, size, color) => (
        <AntDesign name={icons[name]} size={size} color={color} />
      )}
    />
  );
}
