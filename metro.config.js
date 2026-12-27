const { getDefaultConfig } = require("expo/metro-config");
/** @type {import('expo/metro-config').MetroConfig} */
module.exports = (() => {
  const config = getDefaultConfig(__dirname);
  const { transformer, resolver } = config;

  // Add SVG transformation support
  config.transformer = {
    ...transformer,
    babelTransformerPath: require.resolve("react-native-svg-transformer"),
  };
  config.resolver = {
    ...resolver,
    // "wasm" is required by expo-sqlite on web.
    assetExts: [...resolver.assetExts.filter((ext) => ext !== "svg"), "wasm"],
    sourceExts: [...resolver.sourceExts, "svg", "sql"], // Keep existing SQL support + add SVG
  };

  // expo-sqlite on web relies on SharedArrayBuffer, which browsers only expose
  // to cross-origin isolated pages.
  const previousEnhance = config.server?.enhanceMiddleware;
  config.server = {
    ...config.server,
    enhanceMiddleware: (middleware, server) => {
      const next = previousEnhance ? previousEnhance(middleware, server) : middleware;
      return (req, res, done) => {
        res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        return next(req, res, done);
      };
    },
  };

  return config;
})();
