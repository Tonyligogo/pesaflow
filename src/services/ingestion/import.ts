import * as Crypto from "expo-crypto";
import type { DrizzleDatabase } from "../../db/client";
import { parseTransactionMessage } from "../../parsers";
import {
  getStatementImportWindow,
  isWithinStatementImportWindow,
} from "../../parsers/statements/import-window";
import { createMessageFingerprint } from "./fingerprint";
import { persistParsedImport, type PersistenceInput } from "./persistence";
import { createStatementFingerprint } from "./statement-fingerprint";
import type {
  ImportMessageInput,
  ImportResult,
  ImportStatementInput,
} from "./types";

function sha256(value: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value, {
    encoding: Crypto.CryptoEncoding.HEX,
  });
}

function persistImportSafely(
  db: DrizzleDatabase,
  preparation: PersistenceInput,
): ImportResult {
  try {
    return persistParsedImport(db, preparation);
  } catch {
    if (__DEV__) console.warn("[Ingestion] Database import failed");
    return {
      status: "FAILED",
      code: "DATABASE_ERROR",
      message: "The transaction could not be saved. Please retry the import.",
    };
  }
}

export async function importTransactionMessage(
  db: DrizzleDatabase,
  input: ImportMessageInput,
): Promise<ImportResult> {
  try {
    const parsed = parseTransactionMessage(
      input.message,
      input.options?.provider,
    );
    if (!parsed.success) {
      return {
        status: "FAILED",
        code: parsed.code,
        message: parsed.message,

        ...(parsed.partialTransaction
          ? {
              partialTransaction: parsed.partialTransaction,
            }
          : {}),
      };
    }
    const fingerprint = await createMessageFingerprint(
      input.message.content,
      sha256,
    );
    return persistImportSafely(db, {
      input,
      parsed: parsed.transaction,
      fingerprint,
    });
  } catch {
    return {
      status: "FAILED",
      code: "IMPORT_FAILED",
      message: "The transaction message could not be processed.",
    };
  }
}

/** Import one already mapped statement transaction; never synthesize an SMS */
export async function importStatementTransaction(
  db: DrizzleDatabase,
  input: ImportStatementInput,
  now: Date = new Date(),
): Promise<ImportResult> {
  try {
    const { transaction: parsed, options } = input;
    if (!options.accountId.trim())
      return {
        status: "FAILED",
        code: "INVALID_ACCOUNT",
        message: "Select the M-Pesa wallet for this statement.",
      };
    if (parsed.creditFacility)
      return {
        status: "REVIEW_REQUIRED",
        reason: "UNSUPPORTED_ACCOUNTING_OPERATION",
        parsedTransaction: parsed,
        message: "Credit facility statement imports are deferred.",
      };
    if (parsed.relatedAccount && !options.relatedAccountId?.trim())
      return {
        status: "REVIEW_REQUIRED",
        reason: "RELATED_ACCOUNT_NOT_FOUND",
        parsedTransaction: parsed,
        message: "Select the related savings or investment account.",
      };
    if (
      !isWithinStatementImportWindow(
        parsed.transactedAt,
        getStatementImportWindow(now),
      )
    )
      return {
        status: "FAILED",
        code: "IMPORT_FAILED",
        message: "This transaction is outside the statement import window.",
      };
    const fingerprint = await createStatementFingerprint(input, sha256);
    return persistImportSafely(db, {
      input: { source: "STATEMENT", options },
      parsed,
      fingerprint,
    });
  } catch {
    return {
      status: "FAILED",
      code: "IMPORT_FAILED",
      message: "The statement transaction could not be processed.",
    };
  }
}
