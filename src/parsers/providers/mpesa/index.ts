import type {
  MessageInput,
  ParsedTransaction,
  ParseResult,
  TransactionParser,
} from "../../types";

import {
  cleanCounterparty,
  normalizeMessage,
  normalizePhoneNumber,
} from "../../utils/text";

import { parseKenyanDateTime } from "../../utils/dates";

import { toMinorUnits } from "../../../utils/money";

import { isFulizaMessage, parseFulizaMessage } from "./fuliza";
import { withPartialMPesaRecovery } from "./partial";
import { MPESA_PATTERNS } from "./patterns";

const PARSER_VERSION = 5;

function extractCounterparty(value: string) {
  const cleaned = cleanCounterparty(value);

  const phoneMatch = cleaned.match(MPESA_PATTERNS.trailingPhone);

  if (!phoneMatch) {
    return {
      name: cleaned,
      identifier: null,
    };
  }

  return {
    name: cleaned.slice(0, phoneMatch.index).trim(),

    identifier: normalizePhoneNumber(phoneMatch[1]),
  };
}

function parseOptionalMoney(value?: string): number | null {
  if (value === undefined) {
    return null;
  }

  return toMinorUnits(value);
}

const strictMpesaParser: TransactionParser = {
  provider: "MPESA",

  version: PARSER_VERSION,

  canParse(input: MessageInput): boolean {
    const content = normalizeMessage(input.content);

    const sender = input.sender?.replace(/[\s-]/g, "").toUpperCase();

    return (
      sender === "MPESA" ||
      (MPESA_PATTERNS.reference.test(content) && /\bM-PESA\b/i.test(content))
    );
  },

  parse(input: MessageInput): ParseResult {
    const content = normalizeMessage(input.content);

    // Handle specialized Fuliza messages first.
    if (isFulizaMessage(content)) {
      return parseFulizaMessage(input);
    }

    const referenceMatch = content.match(MPESA_PATTERNS.reference);

    if (!referenceMatch) {
      return {
        success: false,
        code: "MISSING_REQUIRED_FIELD",
        message: "M-Pesa reference not found",
      };
    }

    const dateMatch = content.match(MPESA_PATTERNS.dateTime);

    if (!dateMatch) {
      return {
        success: false,
        code: "INVALID_DATE",
        message: "Transaction date not found",
      };
    }

    const transactedAt = parseKenyanDateTime(dateMatch[1], dateMatch[2]);

    if (!transactedAt) {
      return {
        success: false,
        code: "INVALID_DATE",
        message: "Invalid transaction date",
      };
    }

    const payBillMatch = content.match(MPESA_PATTERNS.payBill);

    const receiveMatch = content.match(MPESA_PATTERNS.receiveMoney);

    const buyGoodsMatch = content.match(MPESA_PATTERNS.buyGoods);

    const sendMatch = content.match(MPESA_PATTERNS.sendMoney);

    const transferFromMatch = content.match(MPESA_PATTERNS.transferFromAccount);

    const transferToMatch = content.match(MPESA_PATTERNS.transferToAccount);

    const buyAirtimeMatch = content.match(MPESA_PATTERNS.buyAirtime);

    const operationMatch =
      transferFromMatch ??
      transferToMatch ??
      buyAirtimeMatch ??
      payBillMatch ??
      receiveMatch ??
      buyGoodsMatch ??
      sendMatch;

    if (!operationMatch) {
      return {
        success: false,
        code: "UNSUPPORTED_MESSAGE",
        message: "This M-Pesa transaction format is not supported yet",
      };
    }

    // Extract the principal from the matched
    // operation, not from the balance or fee.
    const amountMatch = operationMatch[0].match(MPESA_PATTERNS.amount);

    if (!amountMatch) {
      return {
        success: false,
        code: "INVALID_AMOUNT",
        message: "Transaction amount not found",
      };
    }

    let amount: number;
    let fee: number | null;
    let balanceAfter: number | null;
    let mshwariBalance: number | null = null;

    try {
      amount = toMinorUnits(amountMatch[1]);

      fee = parseOptionalMoney(content.match(MPESA_PATTERNS.fee)?.[1]);

      balanceAfter = parseOptionalMoney(
        content.match(MPESA_PATTERNS.balance)?.[1],
      );

      if (amount <= 0) {
        throw new Error("Invalid amount");
      }
      if (transferFromMatch || transferToMatch) {
        mshwariBalance = parseOptionalMoney(
          content.match(MPESA_PATTERNS.mshwariBalance)?.[1],
        );
      }
    } catch {
      return {
        success: false,
        code: "INVALID_AMOUNT",
        message: "Invalid monetary value",
      };
    }

    const warnings: string[] = [];

    if (fee === null) {
      warnings.push("Transaction fee was not specified");
    }

    if (balanceAfter === null) {
      warnings.push("Reported account balance was not found");
    }

    const transaction: ParsedTransaction = {
      provider: "MPESA",

      reference: referenceMatch[1].toUpperCase(),

      operation: "UNKNOWN",

      direction: "DEBIT",

      suggestedType: "UNKNOWN",

      amount,

      fee,

      currency: "KES",

      counterparty: null,

      counterpartyIdentifier: null,

      accountIdentifier: null,

      paymentAccountReference: null,

      balanceAfter,

      transactedAt,

      description: null,

      needsReview: true,

      warnings,

      parserVersion: PARSER_VERSION,
    };

    // Paybill must be checked before generic
    // send-money messages.
    if (transferFromMatch) {
      transaction.operation = "TRANSFER_FROM_ACCOUNT";

      transaction.direction = "CREDIT";

      transaction.suggestedType = "TRANSFER";

      transaction.counterparty = "M-Shwari";

      transaction.description = "Transfer from M-Shwari to M-Pesa";

      transaction.relatedAccount = {
        provider: "MSHWARI",
        accountIdentifier: null,
        direction: "DEBIT",
        balanceAfter: mshwariBalance,
      };

      transaction.needsReview = true;
    } else if (transferToMatch) {
      transaction.operation = "TRANSFER_TO_ACCOUNT";

      transaction.direction = "DEBIT";

      transaction.suggestedType = "TRANSFER";

      transaction.counterparty = "M-Shwari";

      transaction.description = "Transfer from M-Pesa to M-Shwari";

      transaction.relatedAccount = {
        provider: "MSHWARI",
        accountIdentifier: null,
        direction: "CREDIT",
        balanceAfter: mshwariBalance,
      };

      transaction.needsReview = true;
    } else if (buyAirtimeMatch) {
      transaction.operation = "BUY_AIRTIME";

      transaction.direction = "DEBIT";

      transaction.suggestedType = "EXPENSE";

      transaction.counterparty = null;

      transaction.description = "Airtime purchase via M-Pesa";

      transaction.needsReview = fee === null;
    } else if (payBillMatch) {
      transaction.operation = "PAY_BILL";

      transaction.counterparty = cleanCounterparty(payBillMatch[1]);

      transaction.paymentAccountReference = payBillMatch[2].trim();

      transaction.description = "M-Pesa Paybill payment";
    } else if (receiveMatch) {
      const counterparty = extractCounterparty(receiveMatch[1]);

      transaction.operation = "RECEIVE_MONEY";
      transaction.direction = "CREDIT";
      transaction.suggestedType = "UNKNOWN";

      transaction.counterparty = counterparty.name;
      transaction.counterpartyIdentifier = counterparty.identifier;

      transaction.description = "Money received via M-Pesa";

      transaction.needsReview = true;

      // ZIIDI investment withdrawal
      if (counterparty.name.toUpperCase() === "ZIIDI") {
        transaction.operation = "TRANSFER_FROM_ACCOUNT";

        transaction.suggestedType = "TRANSFER";

        transaction.description = "Transfer from ZIIDI to M-Pesa";

        transaction.relatedAccount = {
          provider: "ZIIDI",
          accountIdentifier: null,
          direction: "DEBIT",
          balanceAfter: null,
        };
      }
    } else if (buyGoodsMatch) {
      transaction.operation = "BUY_GOODS";

      transaction.suggestedType = "EXPENSE";

      transaction.counterparty = cleanCounterparty(buyGoodsMatch[1]);

      transaction.description = "M-Pesa Buy Goods payment";

      transaction.needsReview = fee === null;
    } else if (sendMatch) {
      const counterparty = extractCounterparty(sendMatch[1]);

      transaction.operation = "SEND_MONEY";
      transaction.direction = "DEBIT";
      transaction.suggestedType = "UNKNOWN";

      transaction.counterparty = counterparty.name;
      transaction.counterpartyIdentifier = counterparty.identifier;

      transaction.description = "Money sent via M-Pesa";

      transaction.needsReview = true;

      // ZIIDI investment deposit
      if (counterparty.name.toUpperCase() === "ZIIDI") {
        transaction.operation = "TRANSFER_TO_ACCOUNT";

        transaction.suggestedType = "TRANSFER";

        transaction.description = "Transfer from M-Pesa to ZIIDI";

        transaction.relatedAccount = {
          provider: "ZIIDI",
          accountIdentifier: null,
          direction: "CREDIT",
          balanceAfter: null,
        };
      }
    }

    return {
      success: true,
      transaction,
    };
  },
};

export const mpesaParser = withPartialMPesaRecovery(
  strictMpesaParser,
  isFulizaMessage,
);
