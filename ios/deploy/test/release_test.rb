require "minitest/autorun"
require "tmpdir"
require "fileutils"
require_relative "../lib/release"

class ReleaseTest < Minitest::Test
  ROOT = File.expand_path("../../..", __dir__)

  def test_registered_apps_are_consistent
    Release.config(ROOT)["apps"].each_key { |key| assert Release.check(ROOT, Release.app(ROOT, key)) }
  end

  def test_build_numbers_always_increase
    assert_equal "7", Release.next_build(["6.1", "5.1"])
    assert_equal "7", Release.next_build([], "6.1")
    assert_equal "11", Release.next_build(%w[9 10 2]), "compared as numbers, not text"
    assert_equal "13", Release.next_build(["12.4.9"], "6.1")
    assert_equal "1", Release.next_build([])
    ["", "1a", "1.2.3.4", "-1"].each { |bad| assert_raises(Release::Problem) { Release.next_build([bad]) } }
  end

  def test_rejects_unsafe_registry_entries
    good = { "folder" => "ios/A", "target" => "A", "bundleId" => "com.a.b", "version" => "1.0" }
    assert Release.app(ROOT, "a", { "apps" => { "a" => good } })
    { "folder" => "ios/../src", "target" => "A;rm", "bundleId" => "nope", "version" => "1" }.each do |field, bad|
      assert_raises(Release::Problem, field) { Release.app(ROOT, "a", { "apps" => { "a" => good.merge(field => bad) } }) }
    end
    assert_raises(Release::Problem) { Release.app(ROOT, "missing") }
  end

  def test_an_app_can_use_its_own_apple_account
    app = { "folder" => "ios/A", "target" => "A", "bundleId" => "com.a.b", "version" => "1.0" }
    data = { "account" => { "signingKeyId" => "SHARED", "teamSha256" => "t" }, "apps" => { "a" => app, "b" => app.merge("account" => { "signingKeyId" => "OWN" }, "environment" => "apple-b") } }
    assert_equal ["SHARED", "apple-production"], [Release.app(ROOT, "a", data).account["signingKeyId"], Release.app(ROOT, "a", data).environment]
    assert_equal ["OWN", "t", "apple-b"], [Release.app(ROOT, "b", data).account["signingKeyId"], Release.app(ROOT, "b", data).account["teamSha256"], Release.app(ROOT, "b", data).environment]
  end

  def test_push_settings_must_agree
    Dir.mktmpdir do |root|
      FileUtils.mkdir_p("#{root}/ios/A/A.xcodeproj")
      File.write("#{root}/ios/A/A.xcodeproj/project.pbxproj", "PRODUCT_BUNDLE_IDENTIFIER = com.a.b; NSFaceIDUsageDescription")
      app = Release::App.new(key: "a", folder: "ios/A", target: "A", bundle_id: "com.a.b", version: "1.0")
      File.write("#{root}/ios/A/Profiles.json", '{"push":{"enabled":true}}')
      assert_raises(Release::Problem) { Release.check(root, app) }
      app.entitlements = "A.entitlements"
      File.write("#{root}/ios/A/A.entitlements", "<key>aps-environment</key> <string>development</string>")
      assert_raises(Release::Problem) { Release.check(root, app) }
      File.write("#{root}/ios/A/A.entitlements", "<key>aps-environment</key>\n<string>production</string>")
      assert Release.check(root, app)
      File.write("#{root}/ios/A/Profiles.json", "{}")
      assert_raises(Release::Problem) { Release.check(root, app) }
    end
  end

  def test_signing_key_formats
    pem = OpenSSL::PKey::EC.generate("prime256v1").private_to_pem
    assert_equal pem, Release.private_key(pem)
    assert_equal pem, Release.private_key(Base64.encode64(pem))
    ["", "junk", Base64.encode64("junk"), OpenSSL::PKey::EC.generate("secp384r1").private_to_pem].each do |bad|
      error = assert_raises(Release::Problem) { Release.private_key(bad) }
      refute_includes error.message, bad unless bad.empty?
    end
  end

  def test_pins
    Release.pinned!("team", "x\n", Digest::SHA256.hexdigest("x"))
    assert_raises(Release::Problem) { Release.pinned!("team", "y", Digest::SHA256.hexdigest("x")) }
  end
end
