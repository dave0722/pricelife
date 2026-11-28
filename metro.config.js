// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const THREE_ESM = path.join(__dirname, 'node_modules/three/build/three.module.js');
const upstream = config.resolver.resolveRequest;
// three >= 0.18x ships a deprecated CJS entry that calls process.emitWarning (undefined on Hermes)
// and would also duplicate three in the bundle. Always resolve the ES module build instead.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') return { type: 'sourceFile', filePath: THREE_ESM };
  return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
