import { describe, expect, it } from "vitest";

import { parseTransactionMessage } from "../../src/parsers";

function parse(content: string) {
  return parseTransactionMessage({
    content,
    source: "PASTED_MESSAGE",
  });
}

describe("M-Pesa transaction parser", () => {
  it("parses send-money transactions", () => {
    const result = parse(
      "SKA1234567 Confirmed. " +
        "Ksh1,500.00 sent to JANE DOE 0712345678 " +
        "on 24/11/26 at 10:30 AM. " +
        "New M-PESA balance is Ksh8,485.00. " +
        "Transaction cost, Ksh15.00.",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      provider: "MPESA",
      reference: "SKA1234567",
      operation: "SEND_MONEY",
      amount: 150000,
      fee: 1500,
      direction: "DEBIT",
      suggestedType: "UNKNOWN",
      counterparty: "JANE DOE",
      counterpartyIdentifier: "+254712345678",
      accountIdentifier: null,
      balanceAfter: 848500,
      needsReview: true,
    });

    expect(result.transaction.transactedAt.toISOString()).toBe(
      "2026-11-24T07:30:00.000Z",
    );
  });

  it("parses received money", () => {
    const result = parse(
      "SKA1234568 Confirmed. " +
        "You have received Ksh5,000.00 " +
        "from JOHN DOE 0712345678 " +
        "on 24/11/26 at 11:20 AM. " +
        "New M-PESA balance is Ksh13,485.00.",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      operation: "RECEIVE_MONEY",
      direction: "CREDIT",
      amount: 500000,
      fee: null,
      balanceAfter: 1348500,
      suggestedType: "UNKNOWN",
      counterparty: "JOHN DOE",
    });
  });

  it("parses Buy Goods payments", () => {
    const result = parse(
      "SKA1234569 Confirmed. " +
        "Ksh850.00 paid to EXAMPLE SUPERMARKET. " +
        "on 24/11/26 at 12:15 PM. " +
        "New M-PESA balance is Ksh12,635.00. " +
        "Transaction cost, Ksh0.00.",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      operation: "BUY_GOODS",
      direction: "DEBIT",
      suggestedType: "EXPENSE",
      counterparty: "EXAMPLE SUPERMARKET",
      amount: 85000,
      fee: 0,
      balanceAfter: 1263500,
    });

    expect(result.transaction.transactedAt.toISOString()).toBe(
      "2026-11-24T09:15:00.000Z",
    );
  });

  it("distinguishes Paybill from send money", () => {
    const result = parse(
      "SKA1234570 Confirmed. " +
        "Ksh2,000.00 sent to EXAMPLE UTILITIES " +
        "for account 123456 " +
        "on 24/11/26 at 1:00 PM. " +
        "New M-PESA balance is Ksh10,612.00. " +
        "Transaction cost, Ksh23.00.",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      operation: "PAY_BILL",
      direction: "DEBIT",
      amount: 200000,
      fee: 2300,
      counterparty: "EXAMPLE UTILITIES",
      paymentAccountReference: "123456",
      accountIdentifier: null,
      suggestedType: "UNKNOWN",
    });
  });

  it("parses received money without the at keyword", () => {
    const result = parse(
      "DEMO123456 Confirmed." +
        "You have received Ksh5,000.00 " +
        "from ZIIDI on 23/11/26 2:46 PM. " +
        "New M-PESA balance is Ksh8,500.00.",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      operation: "RECEIVE_MONEY",
      direction: "CREDIT",
      amount: 500000,
      counterparty: "ZIIDI",
      suggestedType: "UNKNOWN",
      balanceAfter: 850000,
      relatedAccount: {
        provider: "ZIIDI",
        direction: "DEBIT",
        balanceAfter: null,
      },
    });

    expect(result.transaction.transactedAt.toISOString()).toBe(
      "2026-11-23T11:46:00.000Z",
    );
  });

  it("extracts masked counterparty phone numbers", () => {
    const result = parse(
      "DEMO123457 Confirmed." +
        "You have received Ksh2,000.00 " +
        "from EXAMPLE  PERSON 0712***789 " +
        "on 23/11/26 at 4:53 PM  " +
        "New M-PESA balance is Ksh4,000.00.",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      operation: "RECEIVE_MONEY",
      counterparty: "EXAMPLE PERSON",
      counterpartyIdentifier: "+254712***789",
      amount: 200000,
      direction: "CREDIT",
    });
  });

  it("parses transfers from M-Shwari", () => {
    const result = parse(
      "DEMO123458 Confirmed." +
        "Ksh1,000.00 transferred from " +
        "M-Shwari account on 21/11/26 at 5:38 AM. " +
        "M-Shwari balance is Ksh500.00 ." +
        "M-PESA balance is Ksh2,500.00 ." +
        "Transaction cost Ksh.0.00",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      provider: "MPESA",
      operation: "TRANSFER_FROM_ACCOUNT",
      direction: "CREDIT",
      suggestedType: "TRANSFER",
      amount: 100000,
      fee: 0,
      balanceAfter: 250000,
      counterparty: "M-Shwari",
      relatedAccount: {
        provider: "MSHWARI",
        accountIdentifier: null,
        direction: "DEBIT",
        balanceAfter: 50000,
      },
    });

    expect(result.transaction.transactedAt.toISOString()).toBe(
      "2026-11-21T02:38:00.000Z",
    );
  });

  it("ignores daily limits and promotional content", () => {
    const result = parse(
      "DEMO123459 Confirmed. " +
        "Ksh5,000.00 sent to EXAMPLE PERSON " +
        "0712345678 on 23/11/26 at 2:47 PM. " +
        "New M-PESA balance is Ksh2,000.00. " +
        "Transaction cost, Ksh57.00.  " +
        "Amount you can transact within the day " +
        "is 495,000.00. " +
        "See all your balances now " +
        "https://example.com",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      amount: 500000,
      fee: 5700,
      balanceAfter: 200000,
      operation: "SEND_MONEY",
    });
  });

  it("parses messages with missing sentence spacing", () => {
    const result = parse(
      "DEMO123460 Confirmed. " +
        "Ksh110.00 paid to EXAMPLE STORE. " +
        "on 23/11/26 at 4:20 PM." +
        "New M-PESA balance is Ksh2,000.00. " +
        "Transaction cost, Ksh0.00.",
    );

    expect(result.success).toBe(true);

    if (!result.success) {
      throw new Error(result.message);
    }

    expect(result.transaction).toMatchObject({
      operation: "BUY_GOODS",
      amount: 11000,
      fee: 0,
      counterparty: "EXAMPLE STORE",
      balanceAfter: 200000,
    });
  });

  it("rejects non-financial messages", () => {
    const result = parse("Hello, how are you today?");

    expect(result.success).toBe(false);
  });

  it("rejects empty messages", () => {
    const result = parse("   ");

    expect(result).toMatchObject({
      success: false,
      code: "MISSING_REQUIRED_FIELD",
    });
  });

  it("rejects invalid transaction dates", () => {
    const result = parse(
      "SKA1234567 Confirmed. " +
        "Ksh500.00 sent to JANE DOE " +
        "on 31/02/26 at 10:30 AM. " +
        "New M-PESA balance is Ksh1,000.00.",
    );

    expect(result).toMatchObject({
      success: false,
      code: "INVALID_DATE",
    });
  });

  it("rejects unsupported transaction formats", () => {
    const result = parse(
      "SKA1234567 Confirmed. " +
        "Ksh500.00 withdrawn from an agent " +
        "on 24/11/26 at 10:30 AM. " +
        "New M-PESA balance is Ksh1,000.00.",
    );

    expect(result).toMatchObject({
      success: false,
      code: "UNSUPPORTED_MESSAGE",
    });
  });

  it("normalizes multiline messages", () => {
    const result = parse(
      "SKA1234567 Confirmed.\n" +
        "Ksh500.00 sent to JANE DOE\n" +
        "on 24/11/26 at 10:30 AM.\n" +
        "New M-PESA balance is Ksh1,000.00.",
    );

    expect(result.success).toBe(true);
  });
});
