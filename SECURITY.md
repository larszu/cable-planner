# Security Policy

## Supported versions

LZ Cable Planner is shipped as desktop installers via
[GitHub Releases](https://github.com/larszu/cable-planner/releases).
Security fixes are made against the latest release line.

| Version | Supported          |
| ------- | ------------------ |
| 8.x     | :white_check_mark: |
| < 8.0   | :x:                |

Always run the [latest release](https://github.com/larszu/cable-planner/releases/latest).

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub
issues, discussions, or pull requests.**

Instead, report them privately via either:

1. **GitHub Security Advisories** — use the
   [*Report a vulnerability*](https://github.com/larszu/cable-planner/security/advisories/new)
   button on the repository's **Security** tab (preferred), or
2. **Email** — **lizenz@zumpelars.de** with the subject line
   `SECURITY: cable-planner`.

Please include:

- a description of the issue and its impact,
- steps to reproduce (proof-of-concept if possible),
- affected version(s) and platform (macOS / Windows),
- any suggested mitigation.

You can expect an initial acknowledgement within **5 business days**.
We'll keep you updated on the fix and coordinate a disclosure timeline
with you. Please give us reasonable time to release a fix before any
public disclosure.

## Security model notes

LZ Cable Planner is **offline-first** and designed to limit exposure:

- Projects are plain local JSON files; nothing is uploaded by default.
- External integrations (Rentman, ATEM, Videohub, LAN mobile view) are
  **opt-in**.
- Integration tokens (Rentman, NetBox, device library) are stored in the OS
  keychain via `keytar` — **no credentials are stored in source code or in
  project files**.
- **Secrets stay in the main process.** The renderer is never handed a token;
  it can only ask *whether* one is stored (`credentials:has-token`). The one
  documented exception is the streaming destinations' stream keys, which the
  operator has to paste into OBS or vMix. `tests/zugangsdatenAusgaenge.test.ts`
  enforces this for every IPC channel, including new ones.
  *(Fixed 2026-12-22, reported by email: `credentials:get-token` returned the
  Rentman token in plaintext to the renderer, where the settings dialog kept it
  in component state for the lifetime of the window. No exploit was known; the
  channel was removed because the renderer never needed the value.)*
- The optional mobile build-day viewer serves over the **local network
  only**.

## Notes on installers

Releases are built in GitHub Actions. macOS DMGs are **ad-hoc signed**
(no paid Apple Developer certificate), so first launch shows the standard
"unidentified developer" prompt — right-click → **Open** to run.
Windows builds are unsigned and may trigger SmartScreen. Verify you
downloaded from the official
[releases page](https://github.com/larszu/cable-planner/releases).
