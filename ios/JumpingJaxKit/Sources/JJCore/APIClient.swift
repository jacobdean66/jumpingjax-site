import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public enum APIError: Error, Equatable, LocalizedError {
    case invalidRequest
    case notSignedIn
    case unauthorized
    case forbidden
    case rejected(status: Int)
    case server(status: Int)
    case redirectBlocked
    /// Nothing reached the server.
    case offline
    /// A change was sent but no answer came back. It may have been applied.
    case outcomeUnknown
    case timedOut
    case insecureConnection
    case unexpectedResponse
    case cancelled

    public var errorDescription: String? {
        switch self {
        case .invalidRequest: return "This request is not valid."
        case .notSignedIn: return "Sign in to continue."
        case .unauthorized: return "Your sign-in is not valid or has expired."
        case .forbidden: return "Your account does not have access to this."
        case .rejected(let status): return "The server did not accept this request (\(status))."
        case .server(let status): return "The server had a problem (\(status)). Try again shortly."
        case .redirectBlocked: return "The server sent an unexpected redirect."
        case .offline: return "You are offline. Nothing was sent."
        case .outcomeUnknown: return "The connection dropped. Check whether the change was saved before trying again."
        case .timedOut: return "The server took too long to answer."
        case .insecureConnection: return "A secure connection could not be made."
        case .unexpectedResponse: return "The server sent an unexpected answer."
        case .cancelled: return "Cancelled."
        }
    }
}

public struct APIRequest: Sendable {
    public enum Method: String, Codable, Sendable { case get = "GET", post = "POST", put = "PUT", patch = "PATCH", delete = "DELETE" }
    public let method: Method
    public let path: String
    public let query: [URLQueryItem]
    public let body: Data?
    public let idempotencyKey: String?

    public init(_ method: Method = .get, _ path: String, query: [URLQueryItem] = [], body: Data? = nil, idempotencyKey: String? = nil) {
        self.method = method; self.path = path; self.query = query; self.body = body; self.idempotencyKey = idempotencyKey
    }
}

public struct APIResponse: Sendable {
    public let status: Int
    public let data: Data
    public let headers: [String: String]
    public let url: URL

    public func decode<T: Decodable>(_ type: T.Type) throws -> T {
        do { return try JSONDecoder().decode(type, from: data) } catch { throw APIError.unexpectedResponse }
    }

    public func cookie(_ name: String) -> String? {
        HTTPCookie.cookies(withResponseHeaderFields: headers, for: url).first { $0.name == name && !$0.value.isEmpty }?.value
    }
}

public protocol Transport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

/// Talks to one https origin. Credentials are attached here and nowhere else,
/// and never leave that origin. Reads are retried; changes never are.
public struct APIClient: Sendable {
    public let origin: Origin
    public let now: @Sendable () -> Date
    private let transport: Transport
    private let agent: String
    private let pause: @Sendable (Int) async throws -> Void

    public init(origin: Origin, transport: Transport? = nil, agent: String = "JumpingJaxKit",
                now: @escaping @Sendable () -> Date = { Date() },
                pause: @escaping @Sendable (Int) async throws -> Void = { attempt in
                    try await Task.sleep(nanoseconds: UInt64(attempt) * 700_000_000)
                }) {
        self.origin = origin
        self.transport = transport ?? SecureTransport(origin: origin)
        self.agent = agent
        self.now = now
        self.pause = pause
    }

    public func send(_ request: APIRequest, session: AppSession?) async throws -> APIResponse {
        let urlRequest = try build(request, session: session)
        let attempts = request.method == .get ? 3 : 1
        for attempt in 1...attempts {
            do { return try await once(urlRequest, method: request.method) }
            catch let error as APIError where attempt < attempts && error.worthRetrying {
                do { try await pause(attempt) } catch { throw APIError.cancelled }
            }
        }
        throw APIError.unexpectedResponse
    }

    func build(_ request: APIRequest, session: AppSession?) throws -> URLRequest {
        guard let url = origin.url(path: request.path, query: request.query) else { throw APIError.invalidRequest }
        var result = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        result.httpMethod = request.method.rawValue
        result.httpBody = request.body
        result.httpShouldHandleCookies = false
        result.setValue("application/json", forHTTPHeaderField: "Accept")
        result.setValue(agent, forHTTPHeaderField: "User-Agent")
        if request.body != nil { result.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if let key = request.idempotencyKey { result.setValue(key, forHTTPHeaderField: "Idempotency-Key") }
        if let session {
            guard session.isValid(at: now()) else { throw APIError.notSignedIn }
            switch session.credential {
            case .cookie(let name, let value):
                guard value.rangeOfCharacter(from: CharacterSet(charactersIn: ";,").union(.whitespacesAndNewlines).union(.controlCharacters)) == nil
                else { throw APIError.notSignedIn }
                result.setValue("\(name)=\(value)", forHTTPHeaderField: "Cookie")
            case .bearer(let token):
                result.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
        }
        return result
    }

    private func once(_ request: URLRequest, method: APIRequest.Method) async throws -> APIResponse {
        let data: Data, http: HTTPURLResponse
        do { (data, http) = try await transport.send(request) }
        catch let error as APIError { throw error }
        catch { throw Self.translate(error, changing: method != .get) }
        switch http.statusCode {
        case 200..<300: break
        case 300..<400: throw APIError.redirectBlocked
        case 401: throw APIError.unauthorized
        case 403: throw APIError.forbidden
        case 500...: throw APIError.server(status: http.statusCode)
        default: throw APIError.rejected(status: http.statusCode)
        }
        var headers: [String: String] = [:]
        for (key, value) in http.allHeaderFields { headers["\(key)"] = "\(value)" }
        return APIResponse(status: http.statusCode, data: data, headers: headers, url: request.url!)
    }

    static func translate(_ error: Error, changing: Bool) -> APIError {
        if error is CancellationError { return changing ? .outcomeUnknown : .cancelled }
        guard let code = (error as? URLError)?.code else { return changing ? .outcomeUnknown : .unexpectedResponse }
        switch code {
        case .notConnectedToInternet, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed, .dataNotAllowed, .internationalRoamingOff:
            return .offline
        case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate,
             .serverCertificateHasUnknownRoot, .serverCertificateNotYetValid, .appTransportSecurityRequiresSecureConnection:
            return .insecureConnection
        case .timedOut: return changing ? .outcomeUnknown : .timedOut
        case .cancelled: return changing ? .outcomeUnknown : .cancelled
        case .networkConnectionLost: return changing ? .outcomeUnknown : .offline
        default: return changing ? .outcomeUnknown : .unexpectedResponse
        }
    }
}

extension APIError {
    var worthRetrying: Bool {
        switch self {
        case .timedOut, .offline: return true
        case .server(let status): return [502, 503, 504].contains(status)
        default: return false
        }
    }
}

/// URLSession with no cookie jar, no cache, no saved credentials, TLS 1.2+ and
/// no redirects away from the origin. Certificates use normal system trust.
public final class SecureTransport: NSObject, Transport, URLSessionTaskDelegate, @unchecked Sendable {
    private let origin: Origin
    private var session: URLSession!

    public init(origin: Origin) {
        self.origin = origin
        super.init()
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.timeoutIntervalForResource = 90
        #if !canImport(FoundationNetworking)
        config.tlsMinimumSupportedProtocolVersion = .TLSv12
        config.waitsForConnectivity = false
        #endif
        session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        guard let url = request.url, origin.owns(url) else { throw APIError.invalidRequest }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.unexpectedResponse }
        return (data, http)
    }

    // Only reads may follow a redirect, and only within the origin.
    func allowsRedirect(to url: URL?, method: String?) -> Bool {
        guard let url, origin.owns(url) else { return false }
        return method == nil || method == "GET"
    }

    public func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                           newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(allowsRedirect(to: request.url, method: task.originalRequest?.httpMethod) ? request : nil)
    }
}
