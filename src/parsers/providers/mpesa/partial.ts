import { toMinorUnits } from "../../../utils/money";
import type {
  PartialTransaction,
  RecoverableOperation,
  TransactionParser,
} from "../../types";
import { parseKenyanDateTime } from "../../utils/dates";
import {
  cleanCounterparty,
  normalizeMessage,
  normalizePhoneNumber,
} from "../../utils/text";
import { MPESA_PATTERNS } from "./patterns";

// Conservative exclusions: a missed recovery opportunity is preferable to
// turning a transfer, credit facility, or reversal into an ordinary payment
const SPECIALIZED =
  /\b(?:fuliza|m[\s-]?shwari|ziidi|reversal|reversed|reverse|loan|overdraft|transferred|withdrawn|withdrawal)\b/i;
const MONEY = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

function money(raw: string | undefined, positive = false): number | null {
  if (!raw || !MONEY.test(raw)) return null;
  try {
    const amount = toMinorUnits(raw);
    return Number.isSafeInteger(amount) && amount >= (positive ? 1 : 0)
      ? amount
      : null;
  } catch {
    return null;
  }
}

function optionalMoney(content: string, pattern: RegExp): number | null {
  // Do not take the first of multiple balance/fee claims or accept a partial number.
  const matches = [
    ...content.matchAll(
      new RegExp(pattern.source, pattern.flags.replace(/g/g, "") + "g"),
    ),
  ];
  if (matches.length !== 1) return null;
  const match = matches[0];
  const suffix = content.slice((match.index ?? 0) + match[0].length);
  if (/^(?:[\d]|[.,]\d)/.test(suffix)) return null;
  return money(match[1]);
}

function datePart(raw: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(raw);
  if (!match) return null;
  try {
    // Reuse the existing parser's two-digit-year interpretation.
    const parsed = parseKenyanDateTime(raw, "12:00 PM");
    if (!parsed || !Number.isFinite(parsed.getTime())) return null;
    const eat = new Date(parsed.getTime() + 3 * 60 * 60 * 1000);
    const year = eat.getUTCFullYear();
    if (
      eat.getUTCDate() !== Number(match[1]) ||
      eat.getUTCMonth() + 1 !== Number(match[2]) ||
      (match[3].length === 4 ? year : year % 100) !== Number(match[3])
    )
      return null;
    return `${String(year).padStart(4, "0")}-${String(eat.getUTCMonth() + 1).padStart(2, "0")}-${String(eat.getUTCDate()).padStart(2, "0")}`;
  } catch {
    return null;
  }
}

function timePart(raw: string): string | null {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(raw);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] === undefined ? null : Number(match[3]);
  const meridiem = match[4]?.toUpperCase();
  if (minute > 59 || (second !== null && second > 59)) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem === "PM" ? 12 : 0);
  } else if (hour > 23) return null;
  // A time without AM/PM in the 1–12 range is ambiguous. Leave unknown.
  else if (hour >= 1 && hour <= 12) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}${second === null ? "" : `:${String(second).padStart(2, "0")}`}`;
}

// Match only the operation at the beginning of a confirmed receipt, never a
// subsequent balance or fee. A missing/malformed principal can remain null.
const HEADS: readonly { operation: RecoverableOperation; pattern: RegExp }[] = [
  {
    operation: "RECEIVE_MONEY",
    pattern: /^You\s+have\s+received\s+(?:Ksh|KES)\.?\s*([^\s]*?)\s+from\b/i,
  },
  {
    operation: "BUY_AIRTIME",
    pattern:
      /^(?:You\s+)?bought\s+(?:Ksh|KES)\.?\s*([^\s]*?)\s+(?:of\s+)?airtime\b/i,
  },
  {
    operation: "BUY_GOODS",
    pattern: /^(?:Ksh|KES)\.?\s*([^\s]*?)\s+paid\s+to\b/i,
  },
  {
    operation: "SEND_MONEY",
    pattern: /^(?:Ksh|KES)\.?\s*([^\s]*?)\s+sent\s+to\b/i,
  },
];

function splitTail(tail: string) {
  // Require a recognizable delimiter before locking a counterparty. The end
  // of a captured string may be truncation, not the end of the name.
  const marker =
    /(?:^|\s+)on\s+(?=\d|at\s+\d|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b)|(?:^|\s+)at\s+(?=\d{1,2}:)|(?:[.!]\s*|\s+)(?=(?:New\s+)?(?:M-PESA\s+)?balance\s+is\b|Transaction\s+cost\b)/i.exec(
      tail,
    );
  if (!marker) return { party: null, dateText: "" };
  const party =
    tail.slice(0, marker.index).trim().replace(/[.!]$/, "").trim() || null;
  const dateText = /\b(?:on|at)\s/i.test(marker[0])
    ? tail.slice(marker.index).trim()
    : "";
  return { party, dateText };
}

function extractDateTime(
  text: string,
): Pick<PartialTransaction, "transactionDate" | "transactionTime"> {
  // Inspect only the date clause following the operation, not other dates
  // in marketing text, account references, or balance notices.
  const clause = text.split(
    /(?:[.!]\s*|\s+)(?=(?:New\s+)?(?:M-PESA\s+)?balance\s+is\b|Transaction\s+cost\b)/i,
  )[0];
  const date = /^on\s+(\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2}))(?=\s|[.!]|$)/i.exec(
    clause,
  );
  const time = date
    ? /^\s+(?:at\s+)?(\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)(?=\s|[.!]|$)/i.exec(
        clause.slice(date[0].length),
      )
    : /\bat\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)(?=\s|[.!]|$)/i.exec(
        clause,
      );
  return {
    transactionDate: date ? datePart(date[1]) : null,
    transactionTime: time ? timePart(time[1]) : null,
  };
}

export function extractPartialMPesaTransaction(
  raw: string,
  parserVersion: number,
): PartialTransaction | null {
  const content = normalizeMessage(raw);
  if (SPECIALIZED.test(content)) return null;
  const receipt = MPESA_PATTERNS.reference.exec(content);
  if (!receipt) return null;
  const body = content.slice(receipt[0].length).replace(/^[\s.!:]+/, "");
  const match = HEADS.map((head) => ({
    head,
    match: head.pattern.exec(body),
  })).find((item) => item.match);
  if (!match?.match) return null;
  let operation = match.head.operation;
  const tail = body.slice(match.match[0].length).trim();
  const { party, dateText } = splitTail(tail);
  let counterparty: string | null = null;
  let counterpartyIdentifier: string | null = null;
  let paymentAccountReference: string | null = null;
  if (operation === "SEND_MONEY" && /\bfor\s+account\b/i.test(tail)) {
    operation = "PAY_BILL";
    // A paybill without a clear end delimiter cannot safely identify the account reference.
    const parts = party?.split(/\s+for\s+account(?:\s+|$)/i);
    if (parts?.length === 2) {
      counterparty = cleanCounterparty(parts[0]) || null;
      paymentAccountReference = parts[1].trim() || null;
    }
  } else if (party && operation !== "BUY_AIRTIME") {
    counterparty = cleanCounterparty(party) || null;
    if (
      counterparty &&
      (operation === "SEND_MONEY" || operation === "RECEIVE_MONEY")
    ) {
      const phone = counterparty.match(MPESA_PATTERNS.trailingPhone);
      if (phone) {
        counterpartyIdentifier = normalizePhoneNumber(phone[1]);
        counterparty = counterparty.slice(0, phone.index).trim() || null;
      }
    }
  }
  const amount = money(match.match[1], true);
  const fee = optionalMoney(content, MPESA_PATTERNS.fee);
  const balanceAfter = optionalMoney(content, MPESA_PATTERNS.balance);
  const { transactionDate, transactionTime } = extractDateTime(dateText);
  const draft: PartialTransaction = {
    provider: "MPESA",
    reference: receipt[1].toUpperCase(),
    operation,
    direction: operation === "RECEIVE_MONEY" ? "CREDIT" : "DEBIT",
    suggestedType:
      operation === "BUY_GOODS" || operation === "BUY_AIRTIME"
        ? "EXPENSE"
        : "UNKNOWN",
    currency: "KES",
    amount,
    fee,
    balanceAfter,
    counterparty,
    counterpartyIdentifier,
    paymentAccountReference,
    accountIdentifier: null,
    transactionDate,
    transactionTime,
    description: null,
    parserVersion,
    missingRequired: [],
    missingOptional: [],
    warnings: [],
  };
  if (amount === null) draft.missingRequired.push("amount");
  if (transactionDate === null) draft.missingRequired.push("transactionDate");
  if (transactionTime === null) draft.missingRequired.push("transactionTime");
  if (counterparty === null && operation !== "BUY_AIRTIME")
    draft.missingOptional.push("counterparty");
  if (paymentAccountReference === null && operation === "PAY_BILL")
    draft.missingOptional.push("paymentAccountReference");
  if (fee === null) draft.missingOptional.push("fee");
  if (balanceAfter === null) draft.missingOptional.push("balanceAfter");
  return draft;
}

/** Enrich failures only; keep every existing successful result unchanged. */
export function withPartialMPesaRecovery(
  strict: TransactionParser,
  isSpecialized: (content: string) => boolean,
): TransactionParser {
  return {
    ...strict,
    parse(input) {
      const result = strict.parse(input);
      if (
        result.success ||
        ![
          "INVALID_DATE",
          "INVALID_AMOUNT",
          "MISSING_REQUIRED_FIELD",
          "UNSUPPORTED_MESSAGE",
        ].includes(result.code)
      )
        return result;
      try {
        if (isSpecialized(normalizeMessage(input.content))) return result;
        const draft = extractPartialMPesaTransaction(
          input.content,
          strict.version,
        );
        return draft ? { ...result, partialTransaction: draft } : result;
      } catch {
        return result;
      }
    },
  };
}
