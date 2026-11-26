
import Foundation

public struct PendingMessage: Codable, Sendable {
    public let id: String
    public let content: String
    public let capturedAt: String
}

public struct PendingMessageReport: Codable, Sendable {
    public let messages: [PendingMessage]
    public let unreadableIds: [String]
}

public enum PendingMessageStoreError: LocalizedError {
    case invalidMessage
    case invalidIdentifier

    public var errorDescription: String? {
        switch self {
        case .invalidMessage:
            return "This message is not a supported transaction notification."

        case .invalidIdentifier:
            return "Invalid pending message identifier."
        }
    }
}

public enum PendingMessageStore {

    private static func directory() throws -> URL {
        let manager = FileManager.default

        let applicationSupport = try manager.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )

        var directory = applicationSupport
            .appendingPathComponent(
                "PesaFlowPendingMessages",
                isDirectory: true
            )

        try manager.createDirectory(
            at: directory,
            withIntermediateDirectories: true,
            attributes: [
                .protectionKey:
                    FileProtectionType
                        .completeUntilFirstUserAuthentication
            ]
        )

        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true

        try directory.setResourceValues(resourceValues)

        return directory
    }

    public static func enqueue(
        content: String
    ) throws {
        let normalized = content.trimmingCharacters(
            in: .whitespacesAndNewlines
        )

        guard PendingMessageFilter.accepts(normalized) else {
            throw PendingMessageStoreError.invalidMessage
        }

        let message = PendingMessage(
            id: UUID().uuidString,
            content: normalized,
            capturedAt: ISO8601DateFormatter()
                .string(from: Date())
        )

        let file = try directory()
            .appendingPathComponent(message.id)
            .appendingPathExtension("json")

        let data = try JSONEncoder().encode(message)

        try data.write(
            to: file,
            options: [
                .atomic,
                .completeFileProtectionUntilFirstUserAuthentication
            ]
        )
    }

    public static func list() throws
        -> PendingMessageReport {

        let directory = try directory()

        let files = try FileManager.default
            .contentsOfDirectory(
                at: directory,
                includingPropertiesForKeys: nil,
                options: [.skipsHiddenFiles]
            )
            .filter {
                $0.pathExtension == "json"
            }

        var messages: [PendingMessage] = []
        var unreadableIds: [String] = []

        for file in files {
            let id = file
                .deletingPathExtension()
                .lastPathComponent

            do {
                let data = try Data(contentsOf: file)

                let message = try JSONDecoder().decode(
                    PendingMessage.self,
                    from: data
                )

                guard message.id == id else {
                    throw PendingMessageStoreError
                        .invalidIdentifier
                }

                messages.append(message)

            } catch {
                unreadableIds.append(id)
            }
        }

        messages.sort {
            if $0.capturedAt == $1.capturedAt {
                return $0.id < $1.id
            }

            return $0.capturedAt < $1.capturedAt
        }

        return PendingMessageReport(
            messages: messages,
            unreadableIds: unreadableIds
        )
    }

    public static func remove(
        id: String
    ) throws {
        guard let uuid = UUID(uuidString: id) else {
            throw PendingMessageStoreError.invalidIdentifier
        }

        let file = try directory()
            .appendingPathComponent(uuid.uuidString)
            .appendingPathExtension("json")

        do {
            try FileManager.default.removeItem(at: file)
        } catch {
            let nsError = error as NSError

            // Already removed.
            if nsError.domain == NSCocoaErrorDomain &&
                nsError.code == NSFileNoSuchFileError {
                return
            }

            throw error
        }
    }
}
