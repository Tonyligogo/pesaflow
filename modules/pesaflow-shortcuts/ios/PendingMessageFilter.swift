import Foundation

enum PendingMessageFilter {

    static func accepts(_ content: String) -> Bool {

        let normalized = content.trimmingCharacters(
            in: .whitespacesAndNewlines
        )

        guard !normalized.isEmpty,
              normalized.utf8.count <= 8192 else {
            return false
        }

        // Allow diagnostic messages.
        #if DEBUG
        if normalized.hasPrefix("PESAFLOW-TEST") {
            return true
        }
        #endif

        // Reject authentication messages.
        if matches(
            normalized,
            pattern: #"(?i)\b(?:OTP|verification code|one[- ]time (?:password|code))\b"#
        ) {
            return false
        }

        // Require an M-Pesa transaction reference.
        guard matches(
            normalized,
            pattern: #"(?i)^[A-Z0-9]{10}\s+Confirmed\."#
        ) else {
            return false
        }

        // Require a monetary amount.
        guard matches(
            normalized,
            pattern: #"(?i)\bKsh\s*\d"#
        ) else {
            return false
        }

        return true
    }

    private static func matches(
        _ value: String,
        pattern: String
    ) -> Bool {
        value.range(
            of: pattern,
            options: .regularExpression
        ) != nil
    }
}