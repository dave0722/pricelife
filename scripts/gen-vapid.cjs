#!/usr/bin/env node
// Generate a VAPID key pair for Web Push. Writes the PRIVATE key to .vapid-private.json
// (gitignored) and prints the public key to put in src/push/config.ts.
// Usage: node scripts/gen-vapid.cjs
const fs = require('fs');
const path = require('path');
const { generateKeyPairSync } = require('crypto');
const dest = path.resolve(__dirname, '..', '.vapid-private.json');
if (fs.existsSync(dest) && process.argv[2] !== '--force') {
  console.error('Refusing to overwrite ' + dest + ' (pass --force to replace).');
  process.exit(1);
}
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = privateKey.export({ format: 'jwk' });
const pub = Buffer.concat([Buffer.from([0x04]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
const out = {
  publicKey: pub.toString('base64url'),
  privateKey: jwk.d,
  jwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d },
  subject: 'mailto:daviddpatchen@gmail.com',
  createdAt: new Date().toISOString(),
  note: 'PRIVATE: never commit. Set as Supabase Edge Function secrets before deploying push-dispatch: VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_SUBJECT.',
};
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + '\n', { mode: 0o600 });
console.log('Public key (src/push/config.ts):\n' + out.publicKey);
console.log('Private key written to ' + dest);
