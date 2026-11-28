// Expo config plugin: release builds are signed with a local upload key if one is configured,
// otherwise they fall back to the debug key (fine for local testing, NOT for Play upload).
// Configure via env PRICELIFE_SIGNING_PROPS=/path/signing.properties or ~/pricelife-secrets/signing.properties
// Keys inside: PRICELIFE_UPLOAD_STORE_FILE, _KEY_ALIAS, _STORE_PASSWORD, _KEY_PASSWORD. Never commit them.
const { withAppBuildGradle, withGradleProperties, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

// R8 keep rules. Expo modules and views are created by reflection (expo-gl's GLView crashed on launch when R8 stripped its
// constructor), so all Expo, Reanimated/Worklets, SVG and AsyncStorage classes are kept whole; RN ships its own consumer rules.
const PROGUARD = `
# --- pricelife keep rules (plugins/withReleaseSigning.js) ---
-keep class expo.modules.** { *; }
-keep interface expo.modules.** { *; }
-keep class com.swmansion.** { *; }
-keep class com.horcrux.svg.** { *; }
-keep class com.reactnativecommunity.asyncstorage.** { *; }
-keep class com.pricelife.app.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.jni.** { *; }
-keepclassmembers class * { @expo.modules.core.interfaces.DoNotStrip *; }
-keepclassmembers class * { @com.facebook.proguard.annotations.DoNotStrip *; }
-dontwarn expo.modules.**
`;

// Per-ABI APKs for sideloading (arm64 for real phones, x86_64 for emulators) + a universal APK. Play uses the AAB.
const SPLITS = `
        // --- pricelife ABI splits (plugins/withReleaseSigning.js) ---
    splits {
        abi {
            enable true
            reset()
            include "arm64-v8a", "armeabi-v7a", "x86_64"
            universalApk true
        }
    }
`;

const BLOCK = `
// --- pricelife release signing (plugins/withReleaseSigning.js) ---
def pricelifeSigning = new Properties()
def pricelifeSigningFile = file(System.getenv("PRICELIFE_SIGNING_PROPS") ?: "\${System.getProperty('user.home')}/pricelife-secrets/signing.properties")
if (pricelifeSigningFile.exists()) { pricelifeSigningFile.withInputStream { pricelifeSigning.load(it) } }
`;

module.exports = function withReleaseSigning(config) {
  config = withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (g.includes('pricelife release signing')) return c;
    g = g.replace(/android\s*\{/, (m) => BLOCK + '\n' + m);
    g = g.replace(/signingConfigs\s*\{\s*debug\s*\{/, `signingConfigs {
        release {
            if (pricelifeSigning['PRICELIFE_UPLOAD_STORE_FILE']) {
                storeFile file(pricelifeSigning['PRICELIFE_UPLOAD_STORE_FILE'])
                storePassword pricelifeSigning['PRICELIFE_UPLOAD_STORE_PASSWORD']
                keyAlias pricelifeSigning['PRICELIFE_UPLOAD_KEY_ALIAS']
                keyPassword pricelifeSigning['PRICELIFE_UPLOAD_KEY_PASSWORD']
            }
        }
        debug {`);
    g = g.replace(/(release\s*\{[^{}]*?)signingConfig signingConfigs\.debug/, `$1signingConfig pricelifeSigning['PRICELIFE_UPLOAD_STORE_FILE'] ? signingConfigs.release : signingConfigs.debug`);
    if (!g.includes('pricelife ABI splits')) g = g.replace(/\n    buildTypes\s*\{/, (m) => SPLITS + m);
    c.modResults.contents = g;
    return c;
  });
  config = withGradleProperties(config, (c) => {
    const set = (key, value) => { c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === key)); c.modResults.push({ type: 'property', key, value }); };
    set('org.gradle.jvmargs', '-Xmx3584m -XX:MaxMetaspaceSize=768m');
    // R8 on, with the keep rules above (without them it stripped expo-gl's GLView constructor -> launch crash).
    set('android.enableMinifyInReleaseBuilds', 'true');
    set('android.enableShrinkResourcesInReleaseBuilds', 'false');
    // Compress native libs and the JS bundle in the APK (smaller download for sideloading; Play splits the AAB anyway).
    set('expo.useLegacyPackaging', 'true');
    set('android.enableBundleCompression', 'true');
    return c;
  });
  config = withDangerousMod(config, ['android', async (c) => {
    const f = path.join(c.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    if (!cur.includes('pricelife keep rules')) fs.writeFileSync(f, cur + PROGUARD);
    return c;
  }]);
  return config;
};
