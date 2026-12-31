Pod::Spec.new do |s|
  s.name = 'PocketWatch'
  s.version = '0.1.0'
  s.summary = 'Receives Apple Watch captures for SmartProBono PocketBuddy.'
  s.description = 'WatchConnectivity receiver with a durable, idempotent inbox.'
  s.homepage = 'https://github.com/BTheCoderr/smartprobonopocketbuddy'
  s.license = { :type => 'Proprietary' }
  s.author = 'SmartProBono'
  s.source = { :git => 'https://github.com/BTheCoderr/smartprobonopocketbuddy.git' }
  s.platforms = { :ios => '15.1' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'PocketVault'
  s.frameworks = 'WatchConnectivity'
  s.source_files = '**/*.{h,m,mm,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
