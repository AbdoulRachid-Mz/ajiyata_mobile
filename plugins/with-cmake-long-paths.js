// Config plugin: make Android CMake builds work from long Windows project paths.
//
// The Android SDK's default CMake 3.22.1 bundles Ninja 1.10.2, which fails on
// object paths longer than 260 characters ("Filename longer than 260
// characters"). CMake 4.1.2 (installed via the SDK Manager) bundles Ninja
// 1.12.1 which handles long paths. Apply it to the app module and every
// Android subproject (react-native-reanimated, expo-modules-core, etc.).
const {
  withAppBuildGradle,
  withSettingsGradle,
} = require("expo/config-plugins");

const CMAKE_VERSION = "4.1.2";

function assertGroovy(language, file) {
  if (language !== "groovy") {
    throw new Error(`with-cmake-long-paths only supports Groovy ${file}`);
  }
}

function withAppCmakeVersion(config) {
  return withAppBuildGradle(config, (config) => {
    assertGroovy(config.modResults.language, "app/build.gradle");
    const source = config.modResults.contents;
    if (source.includes("CMAKE_LONG_PATHS_APP_PATCH")) {
      return config;
    }
    const anchor = "android {\n";
    const index = source.indexOf(anchor);
    if (index === -1) {
      throw new Error("with-cmake-long-paths: could not find android {} in app/build.gradle");
    }
    const patch = `android {
    // CMAKE_LONG_PATHS_APP_PATCH: CMake 4.1.2 ships Ninja 1.12.1 (Windows
    // long-path safe). Keep in sync with plugins/with-cmake-long-paths.js.
    externalNativeBuild {
        cmake {
            version "${CMAKE_VERSION}"
        }
    }
`;
    config.modResults.contents =
      source.slice(0, index) + patch + source.slice(index + anchor.length);
    return config;
  });
}

function withSubprojectsCmakeVersion(config) {
  return withSettingsGradle(config, (config) => {
    assertGroovy(config.modResults.language, "settings.gradle");
    const source = config.modResults.contents;
    if (source.includes("CMAKE_LONG_PATHS_SUBPROJECTS_PATCH")) {
      return config;
    }
    const patch = `
// CMAKE_LONG_PATHS_SUBPROJECTS_PATCH: register on Gradle's beforeProject hook
// (from settings, before any module evaluates) so every Android module picks
// the long-path-safe CMake/Ninja pair before AGP reads the version.
gradle.beforeProject { project ->
  def applyCmakeVersion = {
    if (project.extensions.findByName("android") != null) {
      project.android {
        externalNativeBuild {
          cmake {
            version "${CMAKE_VERSION}"
          }
        }
      }
    }
  }
  project.plugins.withId("com.android.library", applyCmakeVersion)
  project.plugins.withId("com.android.application", applyCmakeVersion)
}
`;
    config.modResults.contents = source + patch;
    return config;
  });
}

module.exports = function withCmakeLongPaths(config) {
  return withSubprojectsCmakeVersion(withAppCmakeVersion(config));
};
