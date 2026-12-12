import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import { z } from "zod";

interface NativeSmsModule {
  getPendingMessages(): Promise<string>;
  removePendingMessage(id: string): Promise<boolean>;
  runStorageSelfTest(): Promise<string>;
  getCaptureStatus(): Promise<string>;
  setCaptureEnabled(enabled: boolean): Promise<string>;
}

const native = Platform.OS === "android"
  ? requireOptionalNativeModule<NativeSmsModule>("PesaFlowSms")
  : null;

const selfTestSchema = z.object({
  ok: z.literal(true),
  checks: z.array(z.string()),
});

/** Diagnostics only. Real queue access uses Phase A2's pending-message-source. */
export async function runSmsStorageSelfTest() {
  if (!__DEV__ || !native || typeof native.runStorageSelfTest !== "function") {
    throw new Error("Android storage self-test unavailable. Install a new Android development build.");
  }
  return selfTestSchema.parse(JSON.parse(await native.runStorageSelfTest()));
}

const captureStatusSchema = z.object({
  developmentBuild: z.boolean(),
  permissionGranted: z.boolean(),
  captureEnabled: z.boolean(),
  active: z.boolean(),
});

export type SmsCaptureStatus = z.infer<typeof captureStatusSchema>;

export async function getSmsCaptureStatus(): Promise<SmsCaptureStatus> {
  if (!native || typeof native.getCaptureStatus !== "function") {
    throw new Error("Install the Phase A4 Android development build.");
  }
  return captureStatusSchema.parse(JSON.parse(await native.getCaptureStatus()));
}

export async function setSmsCaptureEnabled(enabled: boolean): Promise<SmsCaptureStatus> {
  if (!native || typeof native.setCaptureEnabled !== "function") {
    throw new Error("Install the Phase A4 Android development build.");
  }
  return captureStatusSchema.parse(JSON.parse(await native.setCaptureEnabled(enabled)));
}
