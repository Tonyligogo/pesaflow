import { requireOptionalNativeModule } from "expo-modules-core";

import { z } from "zod";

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

interface NativeShortcutsModule {
  getPendingMessages(): Promise<string>;

  removePendingMessage(id: string): Promise<void>;
}

const nativeModule =
  requireOptionalNativeModule<NativeShortcutsModule>("PesaFlowShortcuts");

export function isShortcutsAvailable(): boolean {
  return nativeModule != null;
}

export async function getPendingMessages(): Promise<PendingMessageReport> {
  if (!nativeModule) {
    throw new Error("PesaFlow Shortcuts module is unavailable.");
  }

  const result = await nativeModule.getPendingMessages();

  return pendingMessageReportSchema.parse(JSON.parse(result));
}

export async function removePendingMessage(id: string): Promise<void> {
  if (!nativeModule) {
    throw new Error("PesaFlow Shortcuts module is unavailable.");
  }

  await nativeModule.removePendingMessage(id);
}
