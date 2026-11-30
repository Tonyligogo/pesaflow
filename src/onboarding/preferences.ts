import * as SecureStore from "expo-secure-store";

const COMPLETE_KEY = "pesaflow.onboarding.completed.v1";
const DISMISS_KEY = "pesaflow.statement-prompt.dismissed.v1";

export async function readOnboardingComplete() {
  return (await SecureStore.getItemAsync(COMPLETE_KEY)) === "1";
}
export async function saveOnboardingComplete() {
  await SecureStore.setItemAsync(COMPLETE_KEY, "1");
}
export async function readStatementPromptDismissed() {
  return (await SecureStore.getItemAsync(DISMISS_KEY)) === "1";
}
export async function saveStatementPromptDismissed() {
  await SecureStore.setItemAsync(DISMISS_KEY, "1");
}
