import type {
  StatementExtractionErrorCode,
  StatementExtractionIssue,
  StatementExtractionResult,
  StatementPageInput,
  StatementRow,
} from "../types";

const TABLE_HEADER =
  /Receipt No\.\s+Completion Time\s+Details\s+Transaction Status\s+Paid In\s+Withdrawn\s+Balance/i;

const FOOTER_START =
  /^[ \t]*(?:Disclaimer:|Statement Verification Code\b|For self-help\b)/im;

// A receipt number at the beginning of a line.
// We validate the timestamp separately so malformed
// timestamps do not cause entire rows to disappear.
const ROW_START = /^[ \t]*([A-Z0-9]{10})(?=[ \t]+\d{4}-\d{1,2}-\d{1,2}\b)/gm;

const MONEY_PATTERN = "-?(?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2}";

const ROW_PATTERN = new RegExp(
  "^([A-Z0-9]{10}) " +
    "(\\d{4}-\\d{2}-\\d{2}) " +
    "(\\d{2}:\\d{2}:\\d{2}) " +
    "(.+?) " +
    "Completed " +
    `(${MONEY_PATTERN}) ` +
    `(${MONEY_PATTERN})$`,
  "i",
);

const KENYA_OFFSET_MS = 3 * 60 * 60 * 1000;

function normalizePageText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00A0\u202F]/g, " ")
    .replace(/[\u200B\uFEFF]/g, "");
}

function isolateTransactionTable(text: string): string {
  let tableText = text;

  // Exclude the statement summary and customer details
  // when the detailed table header is present.
  const header = TABLE_HEADER.exec(tableText);

  if (header && header.index !== undefined) {
    tableText = tableText.slice(header.index + header[0].length);
  }

  // Exclude the footer and verification information.
  const footerIndex = tableText.search(FOOTER_START);

  if (footerIndex !== -1) {
    tableText = tableText.slice(0, footerIndex);
  }

  return tableText;
}

function normalizeRowText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function parseMoney(value: string): number | null {
  const normalized = value.replace(/,/g, "");

  if (!/^-?\d+\.\d{2}$/.test(normalized)) {
    return null;
  }

  const negative = normalized.startsWith("-");

  const unsigned = negative ? normalized.slice(1) : normalized;

  const [whole, fraction] = unsigned.split(".");

  const minorUnits = Number(whole) * 100 + Number(fraction);

  if (!Number.isSafeInteger(minorUnits)) {
    return null;
  }

  return negative ? -minorUnits : minorUnits;
}

function parseCompletionTime(date: string, time: string): Date | null {
  // Safaricom statement timestamps are treated
  // as Kenyan local time (UTC+3).
  const localTimestamp = `${date}T${time}`;

  const parsed = new Date(`${localTimestamp}+03:00`);

  if (!Number.isFinite(parsed.getTime())) {
    return null;
  }

  // Prevent JavaScript from silently rolling an invalid
  // calendar date into the following month.
  const localCheck = new Date(parsed.getTime() + KENYA_OFFSET_MS);

  if (localCheck.toISOString().slice(0, 19) !== localTimestamp) {
    return null;
  }

  return parsed;
}

type RowParseResult =
  | {
      success: true;
      row: StatementRow;
    }
  | {
      success: false;
      issue: StatementExtractionIssue;
    };

function parseRow(
  rawText: string,
  pageNumber: number,
  rowIndex: number,
  reference: string,
): RowParseResult {
  const normalized = normalizeRowText(rawText);

  function fail(
    code: StatementExtractionErrorCode,
    message: string,
  ): RowParseResult {
    return {
      success: false,
      issue: {
        code,
        message,
        pageNumber,
        rowIndex,
        reference,
        rawText,
      },
    };
  }

  const match = ROW_PATTERN.exec(normalized);

  if (!match) {
    return fail(
      "INVALID_ROW",
      "The statement row has an unsupported or incomplete format.",
    );
  }

  const [, parsedReference, date, time, details, rawAmount, rawBalance] = match;

  const completedAt = parseCompletionTime(date, time);

  if (!completedAt) {
    return fail("INVALID_TIMESTAMP", "The transaction timestamp is invalid.");
  }

  const amount = parseMoney(rawAmount);

  if (amount === null || amount === 0) {
    return fail("INVALID_AMOUNT", "The transaction amount is invalid.");
  }

  const balance = parseMoney(rawBalance);

  if (balance === null) {
    return fail("INVALID_BALANCE", "The reported balance is invalid.");
  }

  return {
    success: true,
    row: {
      reference: parsedReference.toUpperCase(),

      completedAt,

      details: details.trim(),

      status: "COMPLETED",

      paidIn: amount > 0 ? amount : null,

      withdrawn: amount < 0 ? Math.abs(amount) : null,

      balance,

      pageNumber,
      rowIndex,
    },
  };
}

export function extractMPesaStatementRows(
  input: StatementPageInput,
): StatementExtractionResult {
  const normalizedText = normalizePageText(input.text);

  const tableText = isolateTransactionTable(normalizedText);

  const boundaries = Array.from(tableText.matchAll(ROW_START));

  const rows: StatementRow[] = [];

  const issues: StatementExtractionIssue[] = [];

  if (boundaries.length === 0) {
    return {
      pageNumber: input.pageNumber,
      detectedRowCount: 0,
      rows,
      issues: [
        {
          code: "NO_TRANSACTION_ROWS",
          message: "No recognizable transaction rows were found.",
          pageNumber: input.pageNumber,
          rowIndex: null,
          reference: null,
          rawText: "",
        },
      ],
    };
  }

  for (let index = 0; index < boundaries.length; index++) {
    const current = boundaries[index];

    const next = boundaries[index + 1];

    const start = current.index!;

    const end = next?.index ?? tableText.length;

    const rawText = tableText.slice(start, end).trim();

    const parsed = parseRow(rawText, input.pageNumber, index + 1, current[1]);

    if (parsed.success) {
      rows.push(parsed.row);
    } else {
      issues.push(parsed.issue);
    }
  }

  return {
    pageNumber: input.pageNumber,
    detectedRowCount: boundaries.length,
    rows,
    issues,
  };
}
