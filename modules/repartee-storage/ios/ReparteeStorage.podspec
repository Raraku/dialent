Pod::Spec.new do |s|
  s.name = 'ReparteeStorage'
  s.version = '0.1.0'
  s.summary = 'Private database directory for Repartee'
  s.description = 'Creates an iOS application support directory excluded from backups.'
  s.license = { :type => 'MIT', :file => '../../../LICENSE' }
  s.author = 'Repartee contributors'
  s.homepage = 'https://docs.expo.dev/modules/'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'Expo'
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
