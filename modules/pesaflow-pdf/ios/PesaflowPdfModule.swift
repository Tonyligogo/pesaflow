import ExpoModulesCore
import Foundation

struct PDFReadResponse: Codable {
    let ok: Bool
    let page: PDFExtractedPage?
    let error: String?
}

public class PesaflowPdfModule: Module {

    public func definition() -> ModuleDefinition {

        Name("PesaflowPdf")

        AsyncFunction("readPage") {
            (
                uri: String,
                password: String,
                pageNumber: Int
            ) throws -> String in

            let response: PDFReadResponse

            do {

                let page = try PDFReader.readPage(
                    uri: uri,
                    password: password,
                    pageNumber: pageNumber
                )

                response = PDFReadResponse(
                    ok: true,
                    page: page,
                    error: nil
                )

            } catch let error as PDFReaderError {

                response = PDFReadResponse(
                    ok: false,
                    page: nil,
                    error: error.rawValue
                )
            }

            let data = try JSONEncoder().encode(response)

            return String(
                decoding: data,
                as: UTF8.self
            )
        }
    }
}