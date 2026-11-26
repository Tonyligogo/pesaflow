import { requireOptionalNativeModule } from "expo-modules-core";
import { z } from "zod";

interface NativePDFModule {
  readPage(uri: string, password: string, pageNumber: number): Promise<string>;
}

const nativeModule =
  requireOptionalNativeModule<NativePDFModule>("PesaflowPdf");

const pdfTextLineSchema = z.object({
  text: z.string(),

  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

const pdfExtractedPageSchema = z.object({
  pageNumber: z.number().int().positive(),
  pageCount: z.number().int().positive(),
  isEncrypted: z.boolean(),

  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number(),

  text: z.string(),
  lines: z.array(pdfTextLineSchema),
});

const pdfReaderErrorSchema = z.enum([
  "INVALID_FILE",
  "PASSWORD_REQUIRED",
  "INCORRECT_PASSWORD",
  "EXTRACTION_NOT_ALLOWED",
  "INVALID_PAGE",
  "NO_EXTRACTABLE_TEXT",
]);

const pdfReadResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    page: pdfExtractedPageSchema,
  }),
  z.object({
    ok: z.literal(false),
    error: pdfReaderErrorSchema,
  }),
]);

export type PDFTextLine = z.infer<typeof pdfTextLineSchema>;

export type PDFExtractedPage = z.infer<typeof pdfExtractedPageSchema>;

export type PDFReaderErrorCode = z.infer<typeof pdfReaderErrorSchema>;

const errorMessages: Record<PDFReaderErrorCode, string> = {
  INVALID_FILE: "Could not open the selected PDF.",

  PASSWORD_REQUIRED: "This PDF requires a password.",

  INCORRECT_PASSWORD: "The statement password is incorrect.",

  EXTRACTION_NOT_ALLOWED: "This PDF does not permit content extraction.",

  INVALID_PAGE: "The requested page does not exist.",

  NO_EXTRACTABLE_TEXT: "No extractable text was found on this page.",
};

export class PDFReaderError extends Error {
  constructor(public readonly code: PDFReaderErrorCode) {
    super(errorMessages[code]);
    this.name = "PDFReaderError";
  }
}

export function isPDFReaderAvailable(): boolean {
  return typeof nativeModule?.readPage === "function";
}

export async function readPDFPage(
  uri: string,
  password: string,
  pageNumber: number = 1,
): Promise<PDFExtractedPage> {
  if (!nativeModule || !isPDFReaderAvailable()) {
    throw new Error("The native PDF reader is unavailable.");
  }

  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) {
    throw new PDFReaderError("INVALID_PAGE");
  }

  const raw = await nativeModule.readPage(uri, password, pageNumber);

  const response = pdfReadResponseSchema.parse(JSON.parse(raw));

  if (!response.ok) {
    throw new PDFReaderError(response.error);
  }

  return response.page;
}
