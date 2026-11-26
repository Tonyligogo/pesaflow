import Foundation
import PDFKit

enum PDFReaderError: String, Error {
    case invalidFile = "INVALID_FILE"
    case passwordRequired = "PASSWORD_REQUIRED"
    case incorrectPassword = "INCORRECT_PASSWORD"
    case extractionNotAllowed = "EXTRACTION_NOT_ALLOWED"
    case invalidPage = "INVALID_PAGE"
    case noExtractableText = "NO_EXTRACTABLE_TEXT"
}

struct PDFTextLine: Codable {
    let text: String
    let x: Double
    let y: Double
    let width: Double
    let height: Double
}

struct PDFExtractedPage: Codable {
    let pageNumber: Int
    let pageCount: Int
    let isEncrypted: Bool

    let x: Double
    let y: Double
    let width: Double
    let height: Double
    let rotation: Int

    let text: String
    let lines: [PDFTextLine]
}

enum PDFReader {

    static func readPage(
        uri: String,
        password: String,
        pageNumber: Int
    ) throws -> PDFExtractedPage {

        // Open the local PDF.
        guard let url = URL(string: uri),
              url.isFileURL,
              let document = PDFDocument(url: url)
        else {
            throw PDFReaderError.invalidFile
        }

        let isEncrypted = document.isEncrypted

        // Unlock the document if necessary.
        if document.isLocked {

            guard !password.isEmpty else {
                throw PDFReaderError.passwordRequired
            }

            guard document.unlock(
                withPassword: password
            ), !document.isLocked else {
                throw PDFReaderError.incorrectPassword
            }
        }

        // Respect the document's extraction permissions.
        guard document.allowsCopying else {
            throw PDFReaderError.extractionNotAllowed
        }

        // PDFKit uses zero-based page indexes.
        guard pageNumber >= 1,
              pageNumber <= document.pageCount,
              let page = document.page(
                at: pageNumber - 1
              )
        else {
            throw PDFReaderError.invalidPage
        }

        // Extract the original page text.
        guard let text = page.string,
              !text.trimmingCharacters(
                in: .whitespacesAndNewlines
              ).isEmpty
        else {
            throw PDFReaderError.noExtractableText
        }

        let bounds = page.bounds(for: .cropBox)

        var lines: [PDFTextLine] = []

        // Extract text together with its position.
        if let selection = page.selection(for: bounds) {

            for line in selection.selectionsByLine() {

                guard let lineText = line.string,
                      !lineText.trimmingCharacters(
                        in: .whitespacesAndNewlines
                      ).isEmpty
                else {
                    continue
                }

                let rect = line.bounds(for: page)

                guard !rect.isNull,
                      !rect.isInfinite,
                      !rect.isEmpty
                else {
                    continue
                }

                lines.append(
                    PDFTextLine(
                        text: lineText,
                        x: Double(rect.minX),
                        y: Double(rect.minY),
                        width: Double(rect.width),
                        height: Double(rect.height)
                    )
                )
            }
        }

        return PDFExtractedPage(
            pageNumber: pageNumber,
            pageCount: document.pageCount,
            isEncrypted: isEncrypted,

            x: Double(bounds.minX),
            y: Double(bounds.minY),
            width: Double(bounds.width),
            height: Double(bounds.height),
            rotation: page.rotation,

            text: text,
            lines: lines
        )
    }
}