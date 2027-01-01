import Foundation

public struct BrandColor: Decodable, Equatable, Sendable {
    public let red, green, blue: Double
    public static let white = BrandColor(red: 1, green: 1, blue: 1)

    public init(red: Double, green: Double, blue: Double) {
        self.red = red; self.green = green; self.blue = blue
    }

    /// "#RRGGBB"
    public init?(hex: String) {
        let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        guard digits.count == 6, digits.allSatisfy(\.isHexDigit), let value = UInt32(digits, radix: 16) else { return nil }
        self.init(red: Double(value >> 16 & 255) / 255, green: Double(value >> 8 & 255) / 255, blue: Double(value & 255) / 255)
    }

    public init(from decoder: Decoder) throws {
        let text = try decoder.singleValueContainer().decode(String.self)
        guard let color = BrandColor(hex: text) else { throw ProfileError.invalid("\(text) is not a #RRGGBB color") }
        self = color
    }

    private var luminance: Double {
        func linear(_ value: Double) -> Double { value <= 0.03928 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4) }
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    }

    /// WCAG contrast ratio, 1...21.
    public func contrast(with other: BrandColor) -> Double {
        let pair = [luminance, other.luminance].sorted()
        return (pair[1] + 0.05) / (pair[0] + 0.05)
    }
}

/// Defaults are the colors shipped in Operations 1.0.
public struct Brand: Decodable, Equatable, Sendable {
    public var primary = BrandColor(red: 0.06, green: 0.12, blue: 0.24)
    public var accent = BrandColor(red: 0.36, green: 0.90, blue: 0.92)
    public var tagline: String?
    /// Name of an image in the app's asset catalog.
    public var logo: String?

    public init() {}
    private enum Keys: String, CodingKey { case primary, accent, tagline, logo }
    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: Keys.self)
        if let value = try box.decodeIfPresent(BrandColor.self, forKey: .primary) { primary = value }
        if let value = try box.decodeIfPresent(BrandColor.self, forKey: .accent) { accent = value }
        tagline = try box.decodeIfPresent(String.self, forKey: .tagline)
        logo = try box.decodeIfPresent(String.self, forKey: .logo)
    }
}
