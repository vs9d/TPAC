# Adds the order Live Activity to the iPhone project at build time (CI), so the checked-in Xcode project stays simple.
#  - both apps: the LiveActivity plugin and the shared OrderAttributes in the App target (the plugin reports
#    "not available" where the app does not declare Live Activities, i.e. in the captain app)
#  - customer app only (WITH_EXTENSION=1): the widget extension that draws the lock screen / Dynamic Island,
#    embedded in the app, signed with EXT_PROFILE_NAME when given.
# Env: PROJECT (path to App.xcodeproj), WITH_EXTENSION, EXT_BUNDLE, EXT_PROFILE_NAME, TEAM
require "xcodeproj"

pr = Xcodeproj::Project.open(ENV.fetch("PROJECT"))
app = pr.targets.find { |t| t.name == "App" } or abort("no App target")

def file_ref(pr, rel)
  pr.files.find { |f| f.real_path.to_s.end_with?("/#{rel}") } || pr.main_group.new_reference(rel)
end

shared = file_ref(pr, "LiveActivityShared/OrderAttributes.swift")
plugin = file_ref(pr, "App/LiveActivityPlugin.swift")
[shared, plugin].each { |f| app.source_build_phase.add_file_reference(f, true) }
puts "App: + LiveActivityPlugin.swift, OrderAttributes.swift"

if ENV["WITH_EXTENSION"] == "1"
  ext = pr.new_target(:app_extension, "MrcarLiveActivity", :ios, "16.2")
  ext.source_build_phase.add_file_reference(file_ref(pr, "LiveActivity/MrcarLiveActivity.swift"), true)
  ext.source_build_phase.add_file_reference(shared, true)
  %w[mrcar-logo.png mrcar-bike.png].each { |f| ext.resources_build_phase.add_file_reference(file_ref(pr, "LiveActivity/#{f}"), true) }
  %w[SwiftUI WidgetKit ActivityKit].each do |fw|
    ref = pr.frameworks_group.new_file("System/Library/Frameworks/#{fw}.framework", :sdk_root)
    ext.frameworks_build_phase.add_file_reference(ref, true)
  end
  ext.build_configurations.each do |c|
    s = c.build_settings
    s["PRODUCT_BUNDLE_IDENTIFIER"] = ENV.fetch("EXT_BUNDLE", "iq.mrcar.app.LiveActivity")
    s["PRODUCT_NAME"] = "$(TARGET_NAME)"
    s["INFOPLIST_FILE"] = "LiveActivity/Info.plist"
    s["GENERATE_INFOPLIST_FILE"] = "NO"
    s["SWIFT_VERSION"] = "5.0"
    s["TARGETED_DEVICE_FAMILY"] = "1"
    s["IPHONEOS_DEPLOYMENT_TARGET"] = "16.2"
    s["SKIP_INSTALL"] = "YES"
    s["APPLICATION_EXTENSION_API_ONLY"] = "YES"
    s["LD_RUNPATH_SEARCH_PATHS"] = ["$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks"]
    s["ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME"] = ""
    if ENV["EXT_PROFILE_NAME"].to_s != ""
      s["CODE_SIGN_STYLE"] = "Manual"
      s["DEVELOPMENT_TEAM"] = ENV["TEAM"]
      s["CODE_SIGN_IDENTITY"] = "Apple Distribution"
      s["CODE_SIGN_IDENTITY[sdk=iphoneos*]"] = "Apple Distribution"
      s["PROVISIONING_PROFILE_SPECIFIER"] = ENV["EXT_PROFILE_NAME"]
    end
  end
  if ENV["EXT_PROFILE_NAME"].to_s != ""
    (pr.root_object.attributes["TargetAttributes"] ||= {})[ext.uuid] = { "ProvisioningStyle" => "Manual", "DevelopmentTeam" => ENV["TEAM"] }
  end

  app.add_dependency(ext)
  embed = app.copy_files_build_phases.find { |p| p.name == "Embed Foundation Extensions" } || app.new_copy_files_build_phase("Embed Foundation Extensions")
  embed.dst_subfolder_spec = "13" # PlugIns
  embed.dst_path = ""
  bf = embed.add_file_reference(ext.product_reference, true)
  bf.settings = { "ATTRIBUTES" => ["RemoveHeadersOnCopy"] }
  puts "MrcarLiveActivity: #{ENV.fetch("EXT_BUNDLE", "iq.mrcar.app.LiveActivity")} embedded in App (profile: #{ENV["EXT_PROFILE_NAME"] || "none"})"
end

pr.save
