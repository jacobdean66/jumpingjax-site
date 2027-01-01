# Release rules shared by every app. No Apple calls here, so all of it is
# tested without credentials: ruby ios/deploy/test/release_test.rb
require "json"
require "base64"
require "digest"
require "openssl"

module Release
  class Problem < StandardError; end

  App = Struct.new(:key, :folder, :target, :bundle_id, :version, :minimum_build, :internal_groups, :entitlements, :account, :environment, keyword_init: true) do
    def project(root) = File.join(root, folder, "#{target}.xcodeproj")
  end

  module_function

  def config(root) = JSON.parse(File.read(File.join(root, "ios/deploy/apps.json")))

  def app(root, key, data = config(root))
    item = data.fetch("apps")[key] or raise Problem, "Unknown app #{key.inspect}. Known: #{data["apps"].keys.join(", ")}"
    app = App.new(key: key, folder: item.fetch("folder"), target: item.fetch("target"), bundle_id: item.fetch("bundleId"),
                  version: item.fetch("version"), minimum_build: item.fetch("minimumBuild", "0"),
                  internal_groups: item.fetch("internalGroups", []), entitlements: item["entitlements"],
                  account: data.fetch("account", {}).merge(item.fetch("account", {})), environment: item.fetch("environment", "apple-production"))
    raise Problem, "environment has unexpected characters" unless app.environment.match?(/\A[a-z0-9-]+\z/)
    raise Problem, "folder must stay inside ios/" unless app.folder.match?(%r{\Aios/[A-Za-z0-9_-]+\z})
    raise Problem, "target has unexpected characters" unless app.target.match?(/\A[A-Za-z0-9_-]+\z/)
    raise Problem, "bundleId is not valid" unless app.bundle_id.match?(/\A[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+\z/)
    raise Problem, "version must look like 1.0 or 1.0.2" unless app.version.match?(/\A\d+\.\d+(\.\d+)?\z/)
    parts(app.minimum_build)
    app
  end

  # Checks the app's files agree with each other before anything is built.
  def check(root, app)
    project = File.join(app.project(root), "project.pbxproj")
    raise Problem, "#{project} is missing" unless File.exist?(project)
    text = File.read(project)
    ids = text.scan(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/).flatten.map(&:strip).uniq
    raise Problem, "the project uses #{ids.join(", ")}, apps.json has #{app.bundle_id}" unless ids == [app.bundle_id]
    raise Problem, "NSFaceIDUsageDescription is missing: iOS stops the app when Face ID is used" unless text.include?("NSFaceIDUsageDescription")
    profile = JSON.parse(File.read(File.join(root, app.folder, "Profiles.json")))
    push = profile.dig("push", "enabled") == true
    raise Problem, "push is on in Profiles.json but apps.json has no entitlements file" if push && !app.entitlements
    raise Problem, "apps.json has entitlements but push is off in Profiles.json" if !push && app.entitlements
    if app.entitlements
      file = File.join(root, app.folder, app.entitlements)
      raise Problem, "#{file} is missing" unless app.entitlements.match?(/\A[A-Za-z0-9_-]+\.entitlements\z/) && File.exist?(file)
      raise Problem, "TestFlight needs aps-environment = production" unless File.read(file).match?(%r{<key>aps-environment</key>\s*<string>production</string>})
    end
    true
  end

  # Apple allows up to three numbers and compares them in order.
  def parts(build)
    raise Problem, "unexpected build number #{build.inspect}" unless build.to_s.match?(/\A\d+(\.\d+){0,2}\z/)
    build.to_s.split(".").map(&:to_i).then { |list| list + [0] * (3 - list.length) }
  end

  # One more than the highest build Apple has for this version. Workflow run
  # counters are not used: they restart at 1 in every new workflow.
  def next_build(existing, minimum = "0")
    ((existing + [minimum]).map { |build| parts(build) }.max.first + 1).to_s
  end

  # Accepts the original .p8 or Base64 of the whole file, like the 1.0 pipeline.
  def private_key(raw)
    raise Problem, "The signing key is missing" if raw.to_s.strip.empty?
    text = raw.strip
    text = Base64.strict_decode64(text.gsub(/\s/, "")) unless text.start_with?("-----BEGIN PRIVATE KEY-----")
    pem = text.strip.gsub("\r\n", "\n") + "\n"
    key = OpenSSL::PKey::EC.new(pem)
    raise ArgumentError unless key.private? && key.group.curve_name == "prime256v1"
    pem
  rescue ArgumentError, OpenSSL::PKey::PKeyError
    # Never include the original message: it can quote the key.
    raise Problem, "The signing key could not be read. Use the original .p8 or Base64 of the whole file."
  end

  def pinned!(name, value, expected)
    raise Problem, "#{name} does not match apps.json" unless Digest::SHA256.hexdigest(value.to_s.strip) == expected
  end
end
