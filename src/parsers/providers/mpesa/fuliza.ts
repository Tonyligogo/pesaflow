import type { MessageInput, ParseResult, ParsedTransaction } from "../../types";

import { toMinorUnits } from "../../../utils/money";
import { parseKenyanDate } from "../../utils/dates";
import { normalizeMessage } from "../../utils/text";
import { MPESA_PATTERNS } from "./patterns";

const PARSER_VERSION = 3;

const MONEY = String.raw`(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)(?![\d,]|\.\d)`;

const FULIZA_PATTERNS = {
  borrowing: new RegExp(
    String.raw`^Fuliza\s+M-PESA\s+amount\s+is\s+${MONEY}`,
    "i",
  ),

  repayment: new RegExp(
    String.raw`^${MONEY}\s+from\s+your\s+M-PESA\s+has\s+been\s+used\s+to\s+(?:partially\s+)?pay\s+your\s+outstanding\s+Fuliza\s+M-PESA`,
    "i",
  ),

  accessFee: new RegExp(String.raw`Access\s+Fee\s+charged\s+${MONEY}`, "i"),

  outstanding: new RegExp(
    String.raw`Total\s+Fuliza\s+M-PESA\s+outstanding\s+amount\s+is\s+${MONEY}`,
    "i",
  ),

  availableLimit: new RegExp(
    String.raw`Your\s+available\s+Fuliza\s+M-PESA\s+limit\s+is\s+${MONEY}`,
    "i",
  ),

  dueDate: /\bdue\s+on\s+(\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2}))\b/i,

  mpesaBalance:
    /\b(?:Your\s+)?M-PESA\s+balance\s+is\s+(?:(?:Ksh|KES)\.?\s*)?([\d,]+(?:\.\d{1,2})?)(?![\d,]|\.\d)/i,
};

function extractBody(content: string): string {
  return content.replace(/^[A-Z0-9]{10}\s+Confirmed\.?\s*/i, "");
}

function extractMoney(content: string, pattern: RegExp): number | null {
  const match = content.match(pattern);

  return match ? toMinorUnits(match[1]) : null;
}

export function isFulizaMessage(content: string): boolean {
  const body = extractBody(normalizeMessage(content));

  return (
    FULIZA_PATTERNS.borrowing.test(body) || FULIZA_PATTERNS.repayment.test(body)
  );
}

export function parseFulizaMessage(input: MessageInput): ParseResult {
  const content = normalizeMessage(input.content);

  const body = extractBody(content);

  // Extract transaction reference.
  const referenceMatch = content.match(MPESA_PATTERNS.reference);

  if (!referenceMatch) {
    return {
      success: false,
      code: "MISSING_REQUIRED_FIELD",
      message: "Fuliza reference not found",
    };
  }

  // Determine the Fuliza operation.
  const borrowingMatch = body.match(FULIZA_PATTERNS.borrowing);

  const repaymentMatch = body.match(FULIZA_PATTERNS.repayment);

  const operationMatch = borrowingMatch ?? repaymentMatch;

  if (!operationMatch) {
    return {
      success: false,
      code: "UNSUPPORTED_MESSAGE",
      message: "Unsupported Fuliza message",
    };
  }

  const isBorrowing = Boolean(borrowingMatch);

  // Extract financial information.
  let amount: number;
  let accessFee: number | null;
  let outstandingAmount: number | null;
  let availableLimit: number | null;
  let balanceAfter: number | null;

  try {
    amount = toMinorUnits(operationMatch[1]);

    accessFee = extractMoney(content, FULIZA_PATTERNS.accessFee);

    outstandingAmount = extractMoney(content, FULIZA_PATTERNS.outstanding);

    availableLimit = extractMoney(content, FULIZA_PATTERNS.availableLimit);

    balanceAfter = extractMoney(content, FULIZA_PATTERNS.mpesaBalance);

    if (amount <= 0) {
      throw new Error("Invalid Fuliza amount");
    }
  } catch {
    return {
      success: false,
      code: "INVALID_AMOUNT",
      message: "Invalid Fuliza monetary value",
    };
  }

  // Extract the repayment due date.
  const dueDateMatch = content.match(FULIZA_PATTERNS.dueDate);

  const dueDate = dueDateMatch ? parseKenyanDate(dueDateMatch[1]) : null;

  // Use SMS metadata or the current time.
  const transactedAt =
    input.receivedAt && Number.isFinite(input.receivedAt.getTime())
      ? input.receivedAt
      : new Date();

  const warnings: string[] = [];

  if (dueDateMatch && !dueDate) {
    warnings.push("Invalid Fuliza due date");
  }

  if (isBorrowing && accessFee === null) {
    warnings.push("Fuliza access fee not specified");
  }

  const transaction: ParsedTransaction = {
    provider: "MPESA",

    reference: referenceMatch[1].toUpperCase(),

    operation: isBorrowing ? "OVERDRAFT_BORROWING" : "OVERDRAFT_REPAYMENT",

    direction: isBorrowing ? "CREDIT" : "DEBIT",

    suggestedType: isBorrowing ? "LOAN_DISBURSEMENT" : "LOAN_REPAYMENT",

    amount,

    // Access fees are captured separately because
    // their effect on the wallet is not confirmed.
    fee: null,

    currency: "KES",

    counterparty: "Fuliza",
    counterpartyIdentifier: null,
    accountIdentifier: null,
    paymentAccountReference: null,

    balanceAfter,

    transactedAt,
    isTimestampEstimated: true,

    description: isBorrowing
      ? "Fuliza overdraft borrowing"
      : "Fuliza overdraft repayment",

    creditFacility: {
      provider: "FULIZA",
      outstandingAmount,
      availableLimit,
      accessFee,
      dueDate,
    },

    needsReview: warnings.length > 0,

    warnings,

    parserVersion: PARSER_VERSION,
  };

  return {
    success: true,
    transaction,
  };
}
