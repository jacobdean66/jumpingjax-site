import Foundation

/// App-private files, encrypted by iOS while the phone is locked and left out
/// of backups.
enum ProtectedFile {
    enum Level { case whileUnlocked, afterFirstUnlock }

    static func write(_ data: Data, to url: URL, level: Level) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var options: Data.WritingOptions = .atomic
        #if os(iOS)
        options.insert(level == .whileUnlocked ? .completeFileProtection : .completeFileProtectionUntilFirstUserAuthentication)
        #endif
        try data.write(to: url, options: options)
        #if os(iOS)
        var copy = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? copy.setResourceValues(values)
        #endif
    }

    /// Nil when the file does not exist. Other problems are thrown.
    static func read(_ url: URL) throws -> Data? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        return try Data(contentsOf: url)
    }
}

extension String {
    var fileSafe: String { utf8.map { String(format: "%02x", $0) }.joined() }
}
