import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite";

import * as schema from "../schema";
import { categories, type NewCategory } from "../schema";

type CategorySeed = Pick<
  NewCategory,
  "name" | "slug" | "type" | "icon" | "color"
>;

const defaultCategories: CategorySeed[] = [
  {
    name: "Food & Dining",
    slug: "food-dining",
    type: "EXPENSE",
    icon: "utensils",
    color: "#E28A43",
  },
  {
    name: "Groceries",
    slug: "groceries",
    type: "EXPENSE",
    icon: "shopping-cart",
    color: "#43A477",
  },
  {
    name: "Transport",
    slug: "transport",
    type: "EXPENSE",
    icon: "car",
    color: "#568BD8",
  },
  {
    name: "Housing",
    slug: "housing",
    type: "EXPENSE",
    icon: "house",
    color: "#9272C7",
  },
  {
    name: "Utilities",
    slug: "utilities",
    type: "EXPENSE",
    icon: "zap",
    color: "#D4A634",
  },
  {
    name: "Healthcare",
    slug: "healthcare",
    type: "EXPENSE",
    icon: "heart-pulse",
    color: "#D86672",
  },
  {
    name: "Education",
    slug: "education",
    type: "EXPENSE",
    icon: "graduation-cap",
    color: "#6084BB",
  },
  {
    name: "Shopping",
    slug: "shopping",
    type: "EXPENSE",
    icon: "shopping-bag",
    color: "#C06C9D",
  },
  {
    name: "Entertainment",
    slug: "entertainment",
    type: "EXPENSE",
    icon: "gamepad-2",
    color: "#8370CB",
  },
  {
    name: "Airtime & Data",
    slug: "airtime-data",
    type: "EXPENSE",
    icon: "smartphone",
    color: "#3E9C9F",
  },
  {
    name: "Fees & Charges",
    slug: "fees-charges",
    type: "EXPENSE",
    icon: "receipt",
    color: "#88929F",
  },
  {
    name: "Gifts & Support",
    slug: "gifts-support",
    type: "EXPENSE",
    icon: "gift",
    color: "#D88B78",
  },
  {
    name: "Other Expenses",
    slug: "other-expenses",
    type: "EXPENSE",
    icon: "ellipsis",
    color: "#88929F",
  },
  {
    name: "Salary",
    slug: "salary",
    type: "INCOME",
    icon: "wallet",
    color: "#259B79",
  },
  {
    name: "Business",
    slug: "business",
    type: "INCOME",
    icon: "briefcase",
    color: "#259B79",
  },
  {
    name: "Freelance",
    slug: "freelance",
    type: "INCOME",
    icon: "laptop",
    color: "#259B79",
  },
  {
    name: "Gifts Received",
    slug: "gifts-received",
    type: "INCOME",
    icon: "gift",
    color: "#259B79",
  },
  {
    name: "Investments",
    slug: "investments",
    type: "INCOME",
    icon: "trending-up",
    color: "#259B79",
  },
  {
    name: "Other Income",
    slug: "other-income",
    type: "INCOME",
    icon: "circle-dollar-sign",
    color: "#259B79",
  },
];

export async function seedCategories(db: ExpoSQLiteDatabase<typeof schema>) {
  await db
    .insert(categories)
    .values(
      defaultCategories.map((category, index) => ({
        ...category,
        id: `system-${category.type.toLowerCase()}-${category.slug}`,
        isSystem: true,
        sortOrder: index,
      })),
    )
    .onConflictDoNothing();
}
