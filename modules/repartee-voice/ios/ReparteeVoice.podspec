Pod::Spec.new do |s|
  s.name = 'ReparteeVoice'
  s.version = '0.1.0'
  s.summary = 'On-device voice experiment for Dialent'
  s.description = 'Apple Speech and AVFoundation for a local Expo voice experiment.'
  s.license = { :type => 'MIT', :file => '../../../LICENSE' }
  s.author = 'Dialent contributors'
  s.homepage = 'https://github.com/raraku/dialent'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'ReparteeStorage'
  s.frameworks = 'Speech', 'AVFoundation'
  s.source_files = '**/*.swift'
  # The large model is opt-in for Voice Lab development builds.
  phonon = File.join(__dir__, '.phonon', 'PhononCore.xcframework')
  if File.directory?(phonon)
    s.source_files = ['**/*.swift', '.phonon/Swift/*.swift']
    s.vendored_frameworks = '.phonon/PhononCore.xcframework'
    s.resources = '.phonon/ReparteePhononAssets'
  end
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
