/**
 * Signier-Baustein für electron-builder ≥ 26 (CommonJS, damit ihn jede electron-builder-Konfiguration laden kann).
 * Entscheidet allein anhand der Umgebungsvariablen:
 *
 *  macOS   CSC_LINK + CSC_KEY_PASSWORD             → Developer ID Application, Hardened Runtime
 *          + APPLE_API_KEY, APPLE_API_KEY_ID, APPLE_API_ISSUER → Notarisierung mit notarytool
 *          sonst                                   → ad hoc signiert (identity "-"), wie bisher
 *  Windows AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET
 *          + AZURE_SIGNING_ENDPOINT, AZURE_SIGNING_ACCOUNT, AZURE_SIGNING_PROFILE, AZURE_SIGNING_PUBLISHER
 *                                                  → Azure Artifact Signing (früher Trusted Signing)
 *          oder WIN_CSC_LINK + WIN_CSC_KEY_PASSWORD → eigenes Authenticode-Zertifikat
 *          sonst                                   → unsigniert (SmartScreen-Warnung), Build bleibt grün
 *
 * Verwendung in electron-builder.cjs:
 *   const { anwenden } = require('./scripts/signierung.cjs');   // Kopie dieser Datei
 *   module.exports = anwenden(basis, { entitlements: 'build/entitlements.mac.plist' });
 */
'use strict';

const voll = (env, ...namen) => namen.every((n) => typeof env[n] === 'string' && env[n].trim() !== '');

function signierung(optionen = {}, env = process.env) {
  const hinweise = [];
  const mac = {};
  const win = {};

  if (voll(env, 'CSC_LINK', 'CSC_KEY_PASSWORD')) {
    mac.hardenedRuntime = true;
    mac.gatekeeperAssess = false;
    if (optionen.entitlements) {
      mac.entitlements = optionen.entitlements;
      mac.entitlementsInherit = optionen.entitlementsInherit || optionen.entitlements;
    }
    if (voll(env, 'APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER')) {
      mac.notarize = true;
      hinweise.push('macOS: Developer ID + Notarisierung');
    } else {
      mac.notarize = false;
      hinweise.push('macOS: Developer ID, ohne Notarisierung (APPLE_API_KEY* fehlt)');
    }
  } else {
    mac.identity = '-';
    mac.notarize = false;
    hinweise.push('macOS: ad hoc signiert (keine Zertifikate)');
  }

  if (voll(env, 'AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_SIGNING_ENDPOINT', 'AZURE_SIGNING_ACCOUNT', 'AZURE_SIGNING_PROFILE', 'AZURE_SIGNING_PUBLISHER')) {
    win.azureSignOptions = {
      publisherName: env.AZURE_SIGNING_PUBLISHER,
      endpoint: env.AZURE_SIGNING_ENDPOINT,
      codeSigningAccountName: env.AZURE_SIGNING_ACCOUNT,
      certificateProfileName: env.AZURE_SIGNING_PROFILE,
      timestampRfc3161: 'http://timestamp.acs.microsoft.com',
      timestampDigest: 'SHA256',
      fileDigest: 'SHA256',
    };
    hinweise.push('Windows: Azure Artifact Signing');
  } else if (voll(env, 'WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD')) {
    hinweise.push('Windows: eigenes Authenticode-Zertifikat (WIN_CSC_LINK)');
  } else {
    hinweise.push('Windows: unsigniert (keine Zertifikate)');
  }

  return { mac, win, hinweise };
}

/**
 * Legt die Signierung über eine fertige Basiskonfiguration (auch aus yml/package.json geladen).
 * Mit Zertifikat wird eine feste Basis-Identität ("-" oder null) entfernt, damit electron-builder
 * das Zertifikat selbst findet. Mit `macOhneAdHoc: true` bleibt die Mac-Basis ohne Zertifikat unverändert.
 */
function anwenden(basis, optionen = {}, env = process.env, protokoll = console.log) {
  const s = signierung(optionen, env);
  const mitZertifikat = !('identity' in s.mac);
  const mac = { ...(basis.mac || {}) };
  if (mitZertifikat) {
    delete mac.identity;
    Object.assign(mac, s.mac);
  } else if (!optionen.macOhneAdHoc) {
    Object.assign(mac, s.mac);
  }
  const win = { ...(basis.win || {}), ...s.win };
  for (const h of s.hinweise) protokoll(`[signierung] ${h}`);
  return { ...basis, mac, win };
}

module.exports = { signierung, anwenden };
