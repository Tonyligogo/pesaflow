import type { ParsedTransaction } from "../../types";

type DescriptionFields = Pick<
  ParsedTransaction,
  | "operation"
  | "suggestedType"
  | "counterparty"
  | "counterpartyIdentifier"
  | "paymentAccountReference"
  | "relatedAccount"
>;

export interface DescriptionMatch extends DescriptionFields {
  expectedDirection: ParsedTransaction["direction"];
  warnings: string[];
}

type OptionalDescriptionFields = Partial<
  Pick<
    DescriptionMatch,
    | "counterparty"
    | "counterpartyIdentifier"
    | "paymentAccountReference"
    | "relatedAccount"
    | "warnings"
  >
>;

function createMatch(
  operation: DescriptionMatch["operation"],
  suggestedType: DescriptionMatch["suggestedType"],
  expectedDirection: DescriptionMatch["expectedDirection"],
  fields: OptionalDescriptionFields = {},
): DescriptionMatch {
  return {
    operation,
    suggestedType,
    expectedDirection,

    counterparty: null,
    counterpartyIdentifier: null,
    paymentAccountReference: null,

    warnings: [],

    ...fields,
  };
}

function normalizeDescription(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

export function classifyMPesaStatementDescription(
  description: string,
): DescriptionMatch | null {
  const details = normalizeDescription(description);

  // ------------------------------------------
  // 1. GLOBALPAY PAY BILL PAYMENTS
  // ------------------------------------------

  const globalPay =
    /^Card\s+Pay\s+Bill\s+Online\s+to\s+(\d+)\s*-?\s*M\s*[-‐‑–]?\s*PESA\s+GlobalPay\s+Acc\.?\s*(.+)$/i.exec(
      details,
    );

  if (globalPay) {
    const [, shortcode, descriptor] = globalPay;

    return createMatch("PAY_BILL", "EXPENSE", "DEBIT", {
      counterparty: descriptor.trim(),

      counterpartyIdentifier: shortcode,

      paymentAccountReference: descriptor.trim(),
    });
  }

  // ------------------------------------------
  // 2. M-SHWARI TRANSFERS
  // ------------------------------------------

  if (/^M-Shwari Deposit\b/i.test(details)) {
    return createMatch("TRANSFER_TO_ACCOUNT", "TRANSFER", "DEBIT", {
      counterparty: "M-Shwari",

      relatedAccount: {
        provider: "MSHWARI",
        accountIdentifier: null,
        direction: "CREDIT",
        balanceAfter: null,
      },
    });
  }

  if (/^M-Shwari Withdraw\b/i.test(details)) {
    return createMatch("TRANSFER_FROM_ACCOUNT", "TRANSFER", "CREDIT", {
      counterparty: "M-Shwari",

      relatedAccount: {
        provider: "MSHWARI",
        accountIdentifier: null,
        direction: "DEBIT",
        balanceAfter: null,
      },
    });
  }

  // ------------------------------------------
  // 3. ZIIDI TRANSFERS
  // ------------------------------------------

  // Withdrawal from Ziidi into M-Pesa.
  if (
    /^Unit Trust Withdraw From\b/i.test(details) &&
    /\bZIIDI\b/i.test(details)
  ) {
    return createMatch("TRANSFER_FROM_ACCOUNT", "TRANSFER", "CREDIT", {
      counterparty: "Ziidi",

      relatedAccount: {
        provider: "ZIIDI",
        accountIdentifier: null,
        direction: "DEBIT",
        balanceAfter: null,
      },
    });
  }

  // Deposit from M-Pesa into Ziidi.
  if (/^Unit Trust Invest To\b/i.test(details) && /\bZIIDI\b/i.test(details)) {
    return createMatch("TRANSFER_TO_ACCOUNT", "TRANSFER", "DEBIT", {
      counterparty: "Ziidi",

      relatedAccount: {
        provider: "ZIIDI",
        accountIdentifier: null,
        direction: "CREDIT",
        balanceAfter: null,
      },
    });
  }

  // ------------------------------------------
  // 4. SAFARICOM BUNDLE PURCHASES
  // ------------------------------------------

  const bundlePurchase =
    /^(?:Recharge for Customer|Customer Bundle Purchase)\s+to\s+(\d+)\s*-?\s*(SAFARICOM\s+(?:DATA BUNDLES|POSTPAID BUNDLES|OFFERS))\b/i.exec(
      details,
    );

  if (bundlePurchase) {
    const [, shortcode, bundleService] = bundlePurchase;

    let counterparty = "Safaricom Data Bundles";

    if (/POSTPAID/i.test(bundleService)) {
      counterparty = "Safaricom Postpaid Bundles";
    } else if (/OFFERS/i.test(bundleService)) {
      counterparty = "Safaricom Offers";
    }

    return createMatch("BUY_AIRTIME", "EXPENSE", "DEBIT", {
      counterparty,
      counterpartyIdentifier: shortcode,
    });
  }

  // ------------------------------------------
  // 5. AIRTIME PURCHASES
  // ------------------------------------------

  if (/^Airtime Purchase\b/i.test(details)) {
    return createMatch("BUY_AIRTIME", "EXPENSE", "DEBIT");
  }

  // ------------------------------------------
  // 6. AGENT CASH WITHDRAWALS
  // ------------------------------------------

  const agentWithdrawal =
    /^Customer Withdrawal At Agent Till\s+(\d+)\s*-\s*(.+)$/i.exec(details);

  if (agentWithdrawal) {
    const [, agentNumber, agentName] = agentWithdrawal;

    return createMatch("WITHDRAW_CASH", "UNKNOWN", "DEBIT", {
      counterparty: agentName.trim(),
      counterpartyIdentifier: agentNumber,

      warnings: [
        "Cash withdrawal requires cash-account or transfer classification.",
      ],
    });
  }

  // ------------------------------------------
  // 7. MERCHANT PAYMENTS
  // ------------------------------------------

  const merchantPayment =
    /^Merchant Payment(?: Online)? to\s+(\d+)\s*-\s*(.+)$/i.exec(details);

  if (merchantPayment) {
    const [, tillNumber, merchantName] = merchantPayment;

    return createMatch("BUY_GOODS", "EXPENSE", "DEBIT", {
      counterparty: merchantName.trim(),
      counterpartyIdentifier: tillNumber,
    });
  }

  // ------------------------------------------
  // 8. SMALL BUSINESS PAYMENTS
  // ------------------------------------------

  const smallBusiness =
    /^Customer Payment to Small Business to\s*-\s*([\d*+]+)\s+(.+)$/i.exec(
      details,
    );

  if (smallBusiness) {
    const [, identifier, merchantName] = smallBusiness;

    return createMatch("BUY_GOODS", "EXPENSE", "DEBIT", {
      counterparty: merchantName.trim(),
      counterpartyIdentifier: identifier,
    });
  }

  // ------------------------------------------
  // 9. BUSINESS API PAYMENTS
  // ------------------------------------------

  const businessPayment =
    /^Business Payment from\s+(\d+)\s+(.+?)\s+via API\b/i.exec(details);

  if (businessPayment) {
    const [, shortcode, businessName] = businessPayment;

    return createMatch("RECEIVE_MONEY", "UNKNOWN", "CREDIT", {
      counterparty: businessName.trim(),
      counterpartyIdentifier: shortcode,
    });
  }

  // ------------------------------------------
  // 10. PERSON-TO-PERSON TRANSFERS
  // ------------------------------------------

  const customerTransfer =
    /^Customer Transfer to\s*-\s*([\d*+]+)\s+(.+)$/i.exec(details);

  if (customerTransfer) {
    const [, identifier, recipientName] = customerTransfer;

    return createMatch("SEND_MONEY", "UNKNOWN", "DEBIT", {
      counterparty: recipientName.trim(),
      counterpartyIdentifier: identifier,
    });
  }

  const receivedFunds = /^Funds received from\s*-\s*([\d*+]+)\s+(.+)$/i.exec(
    details,
  );

  if (receivedFunds) {
    const [, identifier, senderName] = receivedFunds;

    return createMatch("RECEIVE_MONEY", "UNKNOWN", "CREDIT", {
      counterparty: senderName.trim(),
      counterpartyIdentifier: identifier,
    });
  }

  // ------------------------------------------
  // 11. ORDINARY PAY BILL PAYMENTS
  // ------------------------------------------

  const payBill = /^Pay Bill(?: Online)? to\s+(\d+)\s*-\s*(.+)$/i.exec(details);

  if (payBill) {
    const [, businessNumber, remainder] = payBill;

    const accountMatch = /^(.+?)\s+Acc\.\s*(.+)$/i.exec(remainder);

    const businessName = accountMatch
      ? accountMatch[1].trim()
      : remainder.trim();

    const accountReference = accountMatch ? accountMatch[2].trim() : null;

    return createMatch("PAY_BILL", "UNKNOWN", "DEBIT", {
      counterparty: businessName,
      counterpartyIdentifier: businessNumber,
      paymentAccountReference: accountReference,
    });
  }

  // Unrecognized descriptions are retained
  // for review rather than guessed.
  return null;
}
