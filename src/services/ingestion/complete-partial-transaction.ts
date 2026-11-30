import type {
  MissingRecoveryField,
  OptionalRecoveryField,
  ParsedTransaction,
  PartialTransaction,
} from "../../parsers/types";

export type RecoveryField = MissingRecoveryField | OptionalRecoveryField;
export interface CompletionInput {
  confirmedWallet: boolean;
  /** Monetary inputs are decimal KES strings, never floating-point minor units */
  amount?: string;
  fee?: string;
  balanceAfter?: string;
  transactionDate?: string;
  transactionTime?: string;
  counterparty?: string;
  paymentAccountReference?: string;
  useCaptureTime?: boolean;
}
export type CompletionResult =
  | {
      ok: true;
      transaction: ParsedTransaction;
      suppliedFields: RecoveryField[];
    }
  | { ok: false; message: string; field?: RecoveryField };

const EAT_OFFSET = 3 * 60 * 60 * 1000;
const OPERATIONS = new Set([
  "SEND_MONEY",
  "RECEIVE_MONEY",
  "BUY_GOODS",
  "PAY_BILL",
  "BUY_AIRTIME",
]);
const SPECIALIZED =
  /\b(?:fuliza|m[\s-]?shwari|ziidi|reversal|reversed|reverse|loan|overdraft|transferred|withdrawn|withdrawal)\b/i;
const FIELDS = [
  "amount",
  "fee",
  "balanceAfter",
  "transactionDate",
  "transactionTime",
  "counterparty",
  "paymentAccountReference",
] as const;
const DECIMAL = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
function failure(message: string, field?: RecoveryField): CompletionResult {
  return { ok: false, message, field };
}

/** Convert without floating-point multiplication or permissive parseFloat. */
export function parseRecoveryMoney(value: string): number | null {
  const raw = value.trim();
  if (!DECIMAL.test(raw)) return null;
  const [whole, cents = ""] = raw.replace(/,/g, "").split(".");
  const result = Number(whole + cents.padEnd(2, "0"));
  return Number.isSafeInteger(result) && result >= 0 ? result : null;
}
function dateTime(date: string, time: string): Date | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time) ||
    Number(date.slice(0, 4)) < 1900
  )
    return null;
  const fullTime = time.length === 5 ? `${time}:00` : time;
  const value = new Date(`${date}T${fullTime}+03:00`);
  if (!Number.isFinite(value.getTime())) return null;
  const local = new Date(value.getTime() + EAT_OFFSET).toISOString();
  return local.slice(0, 19) === `${date}T${fullTime}` ? value : null;
}
function cleanOptional(value: string): string | null {
  return value.trim().replace(/\s+/g, " ") || null;
}

/** Only complete fields that were actually missing. Never mutate the draft. */
export function completePartialTransaction(
  draft: PartialTransaction,
  input: CompletionInput,
  capturedAt: Date | null,
  now: Date = new Date(),
): CompletionResult {
  if (input.confirmedWallet !== true)
    return failure(
      "Confirm that this is an ordinary transaction on your tracked M-Pesa wallet.",
    );
  if (
    draft.provider !== "MPESA" ||
    draft.currency !== "KES" ||
    !/^[A-Z0-9]{10}$/.test(draft.reference) ||
    !OPERATIONS.has(draft.operation) ||
    draft.direction !==
      (draft.operation === "RECEIVE_MONEY" ? "CREDIT" : "DEBIT") ||
    !Number.isSafeInteger(draft.parserVersion) ||
    draft.parserVersion < 1 ||
    !Number.isFinite(now.getTime())
  )
    return failure("This message is not eligible for assisted recovery.");
  const suppliedFields: RecoveryField[] = [];
  for (const field of FIELDS) {
    const value = input[field];
    if (value !== undefined && typeof value !== "string")
      return failure("Invalid input.", field);
    if (value?.trim() && draft[field] !== null)
      return failure("Extracted information cannot be changed.", field);
    if (
      value?.trim() &&
      !draft.missingRequired.includes(field as MissingRecoveryField) &&
      !draft.missingOptional.includes(field as OptionalRecoveryField)
    )
      return failure("This field is not available for recovery.", field);
  }
  let amount = draft.amount;
  let fee = draft.fee;
  let balanceAfter = draft.balanceAfter;
  if (amount === null) {
    amount = parseRecoveryMoney(input.amount ?? "");
    if (amount !== null) suppliedFields.push("amount");
  }
  if (amount === null || !Number.isSafeInteger(amount) || amount <= 0)
    return failure("Enter a valid positive transaction amount.", "amount");
  if (fee === null && input.fee?.trim()) {
    fee = parseRecoveryMoney(input.fee);
    if (fee === null)
      return failure("Enter a valid fee or leave it blank.", "fee");
    suppliedFields.push("fee");
  }
  if (balanceAfter === null && input.balanceAfter?.trim()) {
    balanceAfter = parseRecoveryMoney(input.balanceAfter);
    if (balanceAfter === null)
      return failure(
        "Enter a valid balance or leave it blank.",
        "balanceAfter",
      );
    suppliedFields.push("balanceAfter");
  }
  if (
    fee !== null &&
    (!Number.isSafeInteger(fee) ||
      fee < 0 ||
      !Number.isSafeInteger(amount + fee))
  )
    return failure("Invalid transaction fee.", "fee");
  if (balanceAfter !== null && !Number.isSafeInteger(balanceAfter))
    return failure("Invalid reported balance.", "balanceAfter");
  const date = draft.transactionDate ?? input.transactionDate?.trim();
  if (!date || !dateTime(date, "00:00"))
    return failure(
      "Enter a valid transaction date (YYYY-MM-DD).",
      "transactionDate",
    );
  if (draft.transactionDate === null) suppliedFields.push("transactionDate");
  let time = draft.transactionTime ?? input.transactionTime?.trim();
  let estimated = false;
  if (input.useCaptureTime) {
    if (draft.transactionTime !== null || input.transactionTime?.trim())
      return failure(
        "Capture time cannot replace a known or entered time.",
        "transactionTime",
      );
    if (
      !capturedAt ||
      !Number.isFinite(capturedAt.getTime()) ||
      capturedAt.getTime() > now.getTime()
    )
      return failure("Message capture time is unavailable.", "transactionTime");
    const local = new Date(capturedAt.getTime() + EAT_OFFSET).toISOString();
    if (local.slice(0, 10) !== date)
      return failure(
        "Capture time is on a different date. Enter the transaction time.",
        "transactionTime",
      );
    time = local.slice(11, 19);
    estimated = true;
  }
  if (!time)
    return failure("Enter the transaction time (HH:mm).", "transactionTime");
  const transactedAt = dateTime(date, time);
  if (!transactedAt || transactedAt.getTime() > now.getTime())
    return failure(
      "Enter a valid transaction date and time that is not in the future.",
      "transactionTime",
    );
  if (draft.transactionTime === null) suppliedFields.push("transactionTime");
  let counterparty = draft.counterparty;
  let paymentAccountReference = draft.paymentAccountReference;
  if (counterparty === null && input.counterparty?.trim()) {
    counterparty = cleanOptional(input.counterparty);
    if (
      !counterparty ||
      counterparty.length > 160 ||
      SPECIALIZED.test(counterparty)
    )
      return failure(
        "Enter the ordinary payment counterparty shown in the original message.",
        "counterparty",
      );
    suppliedFields.push("counterparty");
  }
  if (counterparty && SPECIALIZED.test(counterparty))
    return failure(
      "This transaction needs a specialized accounting handler.",
      "counterparty",
    );
  if (
    paymentAccountReference === null &&
    input.paymentAccountReference?.trim()
  ) {
    if (draft.operation !== "PAY_BILL")
      return failure(
        "Only Pay Bill transactions have an account reference.",
        "paymentAccountReference",
      );
    paymentAccountReference = cleanOptional(input.paymentAccountReference);
    if (
      !paymentAccountReference ||
      paymentAccountReference.length > 120 ||
      SPECIALIZED.test(paymentAccountReference)
    )
      return failure(
        "Enter a valid payment account reference.",
        "paymentAccountReference",
      );
    suppliedFields.push("paymentAccountReference");
  }
  const warnings = [
    ...new Set([
      ...draft.warnings,
      "User-assisted recovery",
      ...(suppliedFields.length
        ? [`Recovered fields: ${suppliedFields.join(", ")}`]
        : []),
      ...(estimated
        ? ["Transaction timestamp estimated from message capture time"]
        : []),
      ...(fee === null ? ["Transaction fee unknown"] : []),
      ...(balanceAfter === null ? ["Reported balance unknown"] : []),
    ]),
  ];
  return {
    ok: true,
    suppliedFields,
    transaction: {
      provider: "MPESA",
      reference: draft.reference,
      operation: draft.operation,
      direction: draft.direction,
      suggestedType:
        draft.operation === "BUY_GOODS" || draft.operation === "BUY_AIRTIME"
          ? "EXPENSE"
          : "UNKNOWN",
      amount,
      fee,
      currency: "KES",
      counterparty,
      counterpartyIdentifier: draft.counterpartyIdentifier,
      accountIdentifier: draft.accountIdentifier,
      paymentAccountReference,
      balanceAfter,
      transactedAt,
      assistedRecoveryFields: [...suppliedFields],
      isTimestampEstimated: estimated,
      description: draft.description,
      needsReview: true,
      warnings,
      parserVersion: draft.parserVersion,
    },
  };
}
