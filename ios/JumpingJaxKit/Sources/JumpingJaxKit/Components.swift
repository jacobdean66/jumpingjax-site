#if canImport(UIKit)
import SwiftUI

public extension Color {
    init(_ color: BrandColor) { self.init(red: color.red, green: color.green, blue: color.blue) }
}

private struct BrandKey: EnvironmentKey { static let defaultValue = Brand() }
public extension EnvironmentValues {
    /// Set once at the root. Shared components read their colors from here.
    var brand: Brand {
        get { self[BrandKey.self] }
        set { self[BrandKey.self] = newValue }
    }
}

public struct BrandButtonStyle: ButtonStyle {
    @Environment(\.brand) private var brand
    @Environment(\.isEnabled) private var enabled
    public init() {}
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).multilineTextAlignment(.center)
            .foregroundStyle(Color(brand.primary))
            .frame(maxWidth: .infinity, minHeight: 50).padding(.horizontal)
            .background(Color(brand.accent), in: RoundedRectangle(cornerRadius: 12))
            .opacity(!enabled ? 0.5 : configuration.isPressed ? 0.8 : 1)
    }
}

/// Name, logo and tagline on the brand color. Used for sign-in, lock and the
/// app switcher.
public struct BrandCover<Content: View>: View {
    @Environment(\.brand) private var brand
    private let name: String
    private let content: Content
    public init(name: String, @ViewBuilder content: () -> Content) { self.name = name; self.content = content() }

    public var body: some View {
        ZStack {
            Color(brand.primary).ignoresSafeArea()
            GeometryReader { space in
                ScrollView {
                    VStack(spacing: 22) {
                        if let logo = brand.logo { Image(logo).resizable().scaledToFit().frame(maxHeight: 96).accessibilityHidden(true) }
                        Text(name).font(.title.bold()).multilineTextAlignment(.center)
                        if let tagline = brand.tagline { Text(tagline).multilineTextAlignment(.center).opacity(0.85) }
                        content
                    }
                    .foregroundStyle(.white).padding(28).frame(maxWidth: 440)
                    .frame(maxWidth: .infinity, minHeight: space.size.height)
                }
            }
        }
    }
}

public struct StatusBanner: View {
    private let text, icon: String
    public init(_ text: String, icon: String) { self.text = text; self.icon = icon }
    public var body: some View {
        Label(text, systemImage: icon).font(.footnote.weight(.medium)).foregroundStyle(.black)
            .frame(maxWidth: .infinity).padding(.vertical, 8).padding(.horizontal)
            .background(Color(red: 1, green: 0.84, blue: 0.4))
            .accessibilityElement(children: .combine)
    }
}

public struct ErrorPanel: View {
    private let message, action: String
    private let retry: () -> Void
    public init(_ message: String, action: String = "Try again", retry: @escaping () -> Void) {
        self.message = message; self.action = action; self.retry = retry
    }
    public var body: some View {
        ZStack {
            Color(uiColor: .systemBackground)
            VStack(spacing: 18) {
                Image(systemName: "exclamationmark.triangle").font(.largeTitle).accessibilityHidden(true)
                Text(message).multilineTextAlignment(.center)
                Button(action, action: retry).buttonStyle(.borderedProminent)
            }.padding(30)
        }
    }
}

public struct BrandTabBar: View {
    @Environment(\.brand) private var brand
    @Environment(\.dynamicTypeSize) private var typeSize
    private let pages: [AppProfile.Page]
    private let current: String
    private let select: (AppProfile.Page) -> Void
    public init(pages: [AppProfile.Page], current: String, select: @escaping (AppProfile.Page) -> Void) {
        self.pages = pages; self.current = current; self.select = select
    }
    public var body: some View {
        Group {
            if typeSize.isAccessibilitySize {
                ScrollView(.horizontal) { tabs }
            } else { tabs }
        }.background(Color(brand.primary))
    }

    private var tabs: some View {
        HStack(spacing: 0) {
            ForEach(pages) { page in
                let selected = current == page.path
                Button { select(page) } label: {
                    VStack(spacing: 5) {
                        Image(systemName: page.icon).font(.system(size: 18, weight: .semibold)).accessibilityHidden(true)
                        Text(page.title).font(.caption2.weight(.medium)).multilineTextAlignment(.center)
                            .fixedSize(horizontal: typeSize.isAccessibilitySize, vertical: true)
                            .padding(.horizontal, typeSize.isAccessibilitySize ? 12 : 2)
                    }.frame(maxWidth: .infinity, minHeight: 55).contentShape(Rectangle())
                }.foregroundStyle(selected ? Color(brand.accent) : .white)
                    .accessibilityLabel(Text(page.title))
                    .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }.background(Color(brand.primary))
    }
}
#endif
