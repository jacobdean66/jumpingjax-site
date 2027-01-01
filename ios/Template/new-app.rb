#!/usr/bin/env ruby
# Creates an app on the shared foundation and registers it for deployment.
#   ruby ios/Template/new-app.rb --key receptionist --target Receptionist \
#     --name "Jumping Jax Reception" --bundle com.jumpingjaxllc.receptionist \
#     --origin https://jumpingjaxllc.com --home /admin/receptionist --icon icon.png
# Writes files only. It does not contact Apple.
require "json"
require "fileutils"
require "optparse"
require_relative "../deploy/lib/release"

root = File.expand_path("../..", __dir__)
opts = { "signIn" => "staff", "lock" => "optional" }
OptionParser.new do |o|
  %w[key target name bundle origin home icon].each { |name| o.on("--#{name} VALUE") { |value| opts[name] = value } }
  o.on("--sign-in MODE", %w[web staff]) { |value| opts["signIn"] = value }
  o.on("--lock MODE", %w[off optional required]) { |value| opts["lock"] = value }
  o.on("--push PATH", "server route that stores device tokens") { |value| opts["push"] = value }
end.parse!
missing = %w[key target name bundle origin home icon].reject { |name| opts[name] }
abort "Missing: #{missing.map { |name| "--#{name}" }.join(", ")}" unless missing.empty?
abort "--key must be lowercase letters, numbers and dashes" unless opts["key"].match?(/\A[a-z][a-z0-9-]*\z/)
abort "--name can use letters, numbers, spaces and & ' -" unless opts["name"].match?(/\A[\p{L}\p{N} &'-]+\z/)
icon = File.binread(opts["icon"])
abort "--icon must be a 1024 x 1024 PNG" unless icon.start_with?("\x89PNG".b) && icon[16, 8].unpack("N2") == [1024, 1024]

registry_file = File.join(root, "ios/deploy/apps.json")
registry = JSON.parse(File.read(registry_file))
abort "#{opts["key"]} is already registered" if registry["apps"].key?(opts["key"])
abort "#{opts["bundle"]} is already registered" if registry["apps"].values.any? { |app| app["bundleId"] == opts["bundle"] }
entry = { "folder" => "ios/#{opts["target"]}", "target" => opts["target"], "bundleId" => opts["bundle"], "version" => "1.0",
          "minimumBuild" => "0", "internalGroups" => [] }
entry["entitlements"] = "App.entitlements" if opts["push"]
registry["apps"][opts["key"]] = entry
begin
  app = Release.app(root, opts["key"], registry)
rescue Release::Problem => e
  abort e.message
end
folder = File.join(root, app.folder)
abort "#{app.folder} already exists" if File.exist?(folder)

FileUtils.mkdir_p(File.join(folder, "#{app.target}.xcodeproj"))
FileUtils.cp(File.join(__dir__, "App.swift"), folder)
project = File.read(File.join(__dir__, "Project.xcodeproj/project.pbxproj"))
project = project.gsub("__TARGET__", app.target).gsub("__BUNDLE_ID__", app.bundle_id).gsub("__DISPLAY_NAME__") { opts["name"] }
File.write(File.join(folder, "#{app.target}.xcodeproj/project.pbxproj"), project)
FileUtils.cp_r(File.join(__dir__, "Assets.xcassets"), folder)
icons = File.join(folder, "Assets.xcassets/AppIcon.appiconset")
FileUtils.mkdir_p(icons)
File.binwrite(File.join(icons, "Icon.png"), icon)
File.write(File.join(icons, "Contents.json"), JSON.generate("info" => { "version" => 1, "author" => "xcode" },
  "images" => [{ "platform" => "ios", "idiom" => "universal", "size" => "1024x1024", "filename" => "Icon.png" }]))
profile = { "name" => opts["name"], "origin" => opts["origin"], "signIn" => opts["signIn"],
            "security" => { "lock" => opts["lock"], "graceSeconds" => 300 },
            "brand" => { "primary" => "#0F1F3D", "accent" => "#5CE6EB" },
            "pages" => [{ "title" => "Home", "icon" => "house.fill", "path" => opts["home"] }] }
if opts["push"]
  profile["push"] = { "enabled" => true, "registrationPath" => opts["push"] }
  File.write(File.join(folder, "App.entitlements"), <<~PLIST)
    <?xml version="1.0" encoding="UTF-8"?>
    <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
    <plist version="1.0"><dict><key>aps-environment</key><string>production</string></dict></plist>
  PLIST
end
File.write(File.join(folder, "Profiles.json"), JSON.pretty_generate(profile) + "\n")
Release.check(root, app)
File.write(registry_file, JSON.pretty_generate(registry) + "\n")
puts "Created #{app.folder}. Edit Profiles.json for tabs and colors."
