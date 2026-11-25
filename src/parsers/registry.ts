import type { AccountProvider } from "../types/finance";

import type { MessageInput, TransactionParser } from "./types";

import { mpesaParser } from "./providers/mpesa";

const parsers: TransactionParser[] = [mpesaParser];

export function getParserByProvider(
  provider: AccountProvider,
): TransactionParser | null {
  return parsers.find((parser) => parser.provider === provider) ?? null;
}

export function detectParser(input: MessageInput): TransactionParser | null {
  const matches = parsers.filter((parser) => parser.canParse(input));

  // Avoid silently choosing the wrong provider
  // if multiple parsers recognize the message.

  return matches.length === 1 ? matches[0] : null;
}

export function getSupportedProviders(): AccountProvider[] {
  return parsers.map((parser) => parser.provider);
}
