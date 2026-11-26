import { readPDFPage } from "../../../modules/pesaflow-pdf";

import { extractMPesaStatementRows } from "../../parsers/statements/mpesa/extract-rows";

import type { StatementExtractionResult } from "../../parsers/statements/types";

export interface StatementReadProgress {
  processedPages: number;
  totalPages: number;
}

export interface StatementReadOptions {
  onProgress?: (progress: StatementReadProgress) => void;
}

export async function readMPesaStatement(
  uri: string,
  password: string,
  options: StatementReadOptions = {},
): Promise<StatementExtractionResult[]> {
  const firstPage = await readPDFPage(uri, password, 1);

  const totalPages = firstPage.pageCount;

  const pages: StatementExtractionResult[] = [
    extractMPesaStatementRows({
      pageNumber: firstPage.pageNumber,
      text: firstPage.text,
    }),
  ];

  options.onProgress?.({
    processedPages: 1,
    totalPages,
  });

  for (let pageNumber = 2; pageNumber <= totalPages; pageNumber++) {
    const page = await readPDFPage(uri, password, pageNumber);

    if (page.pageNumber !== pageNumber || page.pageCount !== totalPages) {
      throw new Error("Unexpected PDF page information.");
    }

    pages.push(
      extractMPesaStatementRows({
        pageNumber: page.pageNumber,
        text: page.text,
      }),
    );

    options.onProgress?.({
      processedPages: pageNumber,
      totalPages,
    });
  }

  return pages;
}
