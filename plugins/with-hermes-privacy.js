const { withPodfile } = require('expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

const privacyManifest = [
  "    hermes = installer.pods_project.targets.find { |target| target.name == 'hermes-engine' }",
  "    build_phase = hermes&.shell_script_build_phases&.find { |phase| phase.name.to_s.end_with?('Build Hermes') }",
  "    raise 'Expected a source-built Hermes build phase' unless build_phase",
  '',
  "    build_phase.shell_script += <<~'HERMES_PRIVACY'",
  '      /usr/bin/install -m 0644 "${PODS_ROOT}/../../plugins/hermes/PrivacyInfo.xcprivacy" "${PODS_ROOT}/hermes-engine/destroot/Library/Frameworks/ios/hermesvm.framework/PrivacyInfo.xcprivacy"',
  '    HERMES_PRIVACY',
].join('\n');

module.exports = function withHermesPrivacy(config) {
  return withPodfile(config, (config) => {
    const sourceBuild = mergeContents({
      tag: 'dialent-hermes-source',
      src: config.modResults.contents,
      newSrc: "ENV['RCT_BUILD_HERMES_FROM_SOURCE'] = 'true'",
      anchor: /^require .*expo\/package\.json/,
      offset: 0,
      comment: '#',
    }).contents;

    config.modResults.contents = mergeContents({
      tag: 'dialent-hermes-privacy-manifest',
      src: sourceBuild,
      newSrc: privacyManifest,
      anchor: /^  post_install do \|installer\|/,
      offset: 1,
      comment: '#',
    }).contents;
    return config;
  });
};
