import type { AccountProvider } from "../types/finance";

import type { MessageInput, ParseResult } from "./types";

import { detectParser, getParserByProvider } from "./registry";

export function parseTransactionMessage(
  input: MessageInput,
  provider?: AccountProvider,
): ParseResult {
  if (!input.content.trim()) {
    return {
      success: false,
      code: "MISSING_REQUIRED_FIELD",
      message: "Message content is empty",
    };
  }

  const parser = provider ? getParserByProvider(provider) : detectParser(input);

  if (!parser) {
    return {
      success: false,
      code: "UNSUPPORTED_PROVIDER",
      message: "Unable to identify a supported financial provider",
    };
  }

  try {
    return parser.parse(input);
  } catch {
    return {
      success: false,
      code: "PARSE_FAILED",
      message: "Unable to process the transaction message",
    };
  }
}

export * from "./registry";
export * from "./types";

