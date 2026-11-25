import * as Crypto from "expo-crypto";

import type { DrizzleDatabase } from "../../db/client";

import { parseTransactionMessage } from "../../parsers";

import { createMessageFingerprint } from "./fingerprint";

import { persistParsedImport } from "./persistence";

import type { ImportMessageInput, ImportResult } from "./types";

/**
 * Import a supported financial transaction message.
 *
 * The entire operation runs locally on the device.
 */
export async function importTransactionMessage(
  db: DrizzleDatabase,
  input: ImportMessageInput,
): Promise<ImportResult> {
  try {
    // 1. Parse the incoming message.
    const parsed = parseTransactionMessage(
      input.message,
      input.options?.provider,
    );

    if (!parsed.success) {
      return {
        status: "FAILED",
        code: parsed.code,
        message: parsed.message,
      };
    }

    // 2. Calculate the stable message fingerprint.
    const fingerprint = await createMessageFingerprint(
      input.message.content,
      (value) =>
        Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value, {
          encoding: Crypto.CryptoEncoding.HEX,
        }),
    );

    // 3. Perform all database operations atomically.
    try {
      return persistParsedImport(db, {
        input,
        parsed: parsed.transaction,
        fingerprint,
      });
    } catch {
      // Do not log raw messages, financial records
      // or SQL parameters.
      if (__DEV__) {
        console.warn("[Ingestion] Database import failed");
      }

      return {
        status: "FAILED",
        code: "DATABASE_ERROR",
        message: "The transaction could not be saved. Please retry the import.",
      };
    }
  } catch {
    return {
      status: "FAILED",
      code: "IMPORT_FAILED",
      message: "The transaction message could not be processed.",
    };
  }
}
