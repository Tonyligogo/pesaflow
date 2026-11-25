import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

const DATABASE_KEY = "pesaflow_database_key";

async function loadOrCreateKey(): Promise<string> {
  const existingKey = await SecureStore.getItemAsync(DATABASE_KEY);

  if (existingKey) {
    return existingKey;
  }

  const randomBytes = await Crypto.getRandomBytesAsync(32);

  const key = Array.from(randomBytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  await SecureStore.setItemAsync(DATABASE_KEY, key, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });

  return key;
}

let keyPromise: Promise<string> | undefined;

export function getDatabaseEncryptionKey(): Promise<string> {
  if (!keyPromise) {
    keyPromise = loadOrCreateKey().catch((error) => {
      keyPromise = undefined;
      throw error;
    });
  }

  return keyPromise;
}
