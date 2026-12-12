import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import { z } from "zod";

// Both native queues must implement this existing iOS wire contract
const pendingMessageSchema = z.object({
  id: z.string().uuid(),
  content: z.string().min(1),
  capturedAt: z.string(),
});
const pendingMessageReportSchema = z.object({
  messages: z.array(pendingMessageSchema),
  unreadableIds: z.array(z.string()),
});
export type PendingMessage = z.infer<typeof pendingMessageSchema>;
export type PendingMessageReport = z.infer<typeof pendingMessageReportSchema>;

interface NativePendingMessageModule {
  getPendingMessages(): Promise<string>;
  removePendingMessage(id: string): Promise<void | boolean>;
  supportsPendingMessagesChangedEvents?(): boolean;
  addListener?(
    event: "onPendingMessagesChanged",
    listener: () => void,
  ): { remove(): void };
}

// Android and iOS implement the same queue contract.
// An older development build (or web) has no queue; do not attempt a scan.
const nativeModuleName =
  Platform.OS === "ios"
    ? "PesaFlowShortcuts"
    : Platform.OS === "android"
      ? "PesaFlowSms"
      : null;
const nativeModule = nativeModuleName
  ? requireOptionalNativeModule<NativePendingMessageModule>(nativeModuleName)
  : null;

/** Queue availability, not SMS permission or capture consent. */
export function isPendingMessageSourceAvailable(): boolean {
  return (
    typeof nativeModule?.getPendingMessages === "function" &&
    typeof nativeModule?.removePendingMessage === "function"
  );
}

function requireQueue(): NativePendingMessageModule {
  if (!nativeModule || !isPendingMessageSourceAvailable()) {
    throw new Error("The native pending message queue is unavailable.");
  }
  return nativeModule;
}

export async function getPendingMessages(): Promise<PendingMessageReport> {
  const result = await requireQueue().getPendingMessages();
  return pendingMessageReportSchema.parse(JSON.parse(result));
}

export async function removePendingMessage(id: string): Promise<void> {
  const result = await requireQueue().removePendingMessage(id);
  // A negative acknowledgement must never be treated as a successful removal.
  if (result === false) throw new Error("Queue removal failed.");
}

/** A wake-up hint only. Always read actual messages from the persistent queue. */
export function subscribeToPendingMessagesChanged(
  listener: () => void,
): () => void {
  if (Platform.OS !== "android" || !isPendingMessageSourceAvailable()) {
    return () => {};
  }
  let active = true;
  try {
    if (
      !nativeModule?.supportsPendingMessagesChangedEvents?.() ||
      typeof nativeModule.addListener !== "function"
    ) {
      return () => {};
    }
    const subscription = nativeModule.addListener(
      "onPendingMessagesChanged",
      () => {
        if (active) listener();
      },
    );
    return () => {
      if (!active) return;
      active = false;
      subscription.remove();
    };
  } catch {
    // Older native binaries and failed subscriptions still use foreground scans.
    active = false;
    if (__DEV__) console.warn("[SMS queue] Live notifications unavailable.");
    return () => {};
  }
}
