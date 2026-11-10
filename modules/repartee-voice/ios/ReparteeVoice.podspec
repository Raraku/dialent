Pod::Spec.new do |s|
  s.name = 'ReparteeVoice'
  s.version = '0.1.0'
  s.summary = 'On-device voice experiment for Repartee'
  s.description = 'Apple Speech and AVFoundation for a local Expo voice experiment.'
  s.license = { :type => 'MIT', :file => '../../../LICENSE' }
  s.author = 'Repartee contributors'
  s.homepage = 'https://docs.expo.dev/modules/'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Speech', 'AVFoundation'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
