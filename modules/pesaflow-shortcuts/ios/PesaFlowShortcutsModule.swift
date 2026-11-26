
import ExpoModulesCore
import Foundation

public class PesaFlowShortcutsModule: Module {

    public func definition() -> ModuleDefinition {

        Name("PesaFlowShortcuts")

        AsyncFunction("getPendingMessages") {
            () throws -> String in

            let report = try PendingMessageStore.list()

            let data = try JSONEncoder().encode(report)

            return String(
                decoding: data,
                as: UTF8.self
            )
        }

        AsyncFunction("removePendingMessage") {
            (id: String) throws in

            try PendingMessageStore.remove(id: id)
        }
    }
}
