Pod::Spec.new do |s|
  s.name = 'PocketVault'
  s.version = '0.1.0'
  s.summary = 'SmartProBono encrypted local record storage.'
  s.description = 'AES-256-GCM sealed records with a Keychain-held key.'
  s.homepage = 'https://github.com/BTheCoderr/smartprobonopocketbuddy'
  s.license = { :type => 'Proprietary' }
  s.author = 'SmartProBono'
  s.source = { :git => 'https://github.com/BTheCoderr/smartprobonopocketbuddy.git' }
  s.platforms = { :ios => '15.1' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CryptoKit', 'LocalAuthentication', 'Security'
  s.source_files = '**/*.{h,m,mm,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
