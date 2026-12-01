# Desktop signing and notarization

Desktop bundles are **unsigned by default**. Signing is opt-in through repository secrets: when a
secret is missing, the matching build stays unsigned and is still uploaded to the GitHub Release.
That keeps forks, pull requests and early releases usable without an Apple or Windows certificate.

The release pipeline lives in
[`.github/workflows/desktop-release.yml`](../../.github/workflows/desktop-release.yml). It is called
by `release.yml` when `@fairhour/desktop` is released, or run manually with a version to create a
draft release. It builds:

| Platform    | Runner           | Target                 |
| ----------- | ---------------- | ---------------------- |
| macOS       | `macos-latest`   | `aarch64-apple-darwin` |
| macOS       | `macos-latest`   | `x86_64-apple-darwin`  |
| Linux x64   | `ubuntu-22.04`   | native                 |
| Windows x64 | `windows-latest` | native                 |

The `tauri-action` step attaches the bundles to the `@fairhour/desktop@<version>` release. Manual
runs use a draft release so a maintainer can inspect the artifacts before publishing.

## Secrets at a glance

All secrets are optional. Add them under **Settings → Secrets and variables → Actions → New
repository secret**, or with `gh secret set <NAME>`; never commit a certificate or a password.

| Secret                               | Used for                                     |
| ------------------------------------ | -------------------------------------------- |
| `APPLE_CERTIFICATE`                  | macOS: base64-encoded Developer ID `.p12`    |
| `APPLE_CERTIFICATE_PASSWORD`         | macOS: password of that `.p12`               |
| `APPLE_SIGNING_IDENTITY`             | macOS: codesign identity (optional)          |
| `APPLE_ID`                           | macOS: Apple account e-mail for notarization |
| `APPLE_PASSWORD`                     | macOS: app-specific password                 |
| `APPLE_TEAM_ID`                      | macOS: Apple Developer team ID               |
| `WINDOWS_CERTIFICATE`                | Windows: not wired up yet (see below)        |
| `WINDOWS_CERTIFICATE_PASSWORD`       | Windows: not wired up yet (see below)        |
| `TAURI_SIGNING_PRIVATE_KEY`          | Updater: minisign private key                |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Updater: key password (if any)               |

## macOS: Developer ID signing and notarization

Signing needs a paid Apple Developer account and a **Developer ID Application** certificate. Create
it in the Apple Developer portal, export it from Keychain Access as a `.p12` with a password, then
base64-encode it for the secret:

```bash
base64 < DeveloperID.p12 | tr -d '\n'   # paste into APPLE_CERTIFICATE
```

Set `APPLE_CERTIFICATE_PASSWORD` to the export password. `APPLE_SIGNING_IDENTITY` is optional: when
`APPLE_CERTIFICATE` is present Tauri infers the identity from the imported certificate (for example
`Developer ID Application: Your Name (TEAMID)`), but you can set it explicitly to disambiguate.

Notarization additionally needs `APPLE_ID` (the Apple account e-mail), `APPLE_PASSWORD` (an
**app-specific password** generated at <https://account.apple.com>, not the account password) and
`APPLE_TEAM_ID` (the 10-character team identifier). With all three set, Tauri submits the signed
app to Apple's notary service and staples the ticket to the bundle. Notarization can take a few
minutes; the workflow waits for it.

The hardened runtime is enabled by Tauri by default. If the app starts using native features that
need extra entitlements (for example camera or keychain access), add a
`src-tauri/entitlements.plist` and point `bundle.macOS.entitlements` in `tauri.conf.json` at it.

When no `APPLE_CERTIFICATE` secret is set, the macOS bundles are unsigned and not notarized: users
must right-click the app and choose **Open** the first time (Gatekeeper's "unidentified developer"
warning). That is expected for local or prerelease builds.

Verify a signed build on a Mac:

```bash
codesign --verify --deep --strict --verbose=2 "Fairhour.app"
spctl --assess --type execute --verbose=4 "Fairhour.app"   # accepted
xcrun stapler validate "Fairhour.app"                       # notarization ticket stapled
```

## Windows: Authenticode

Windows signing is **not wired up yet**: the workflow does not forward the Windows secrets, decode
or import a certificate, or set `TAURI_CONFIG`, so the Windows bundles it produces are always
unsigned. Windows SmartScreen shows a warning until enough users download them; EV certificates
build reputation faster than OV ones. Until signing is implemented in the workflow, sign locally
(see [Building a signed bundle locally](#building-a-signed-bundle-locally)) with an Authenticode
(OV or EV) code-signing certificate exported as a `.pfx`:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("codesign.pfx"))
```

The two secrets reserved for this are `WINDOWS_CERTIFICATE` (the base64-encoded `.pfx`) and
`WINDOWS_CERTIFICATE_PASSWORD`. Enabling CI signing needs a workflow step that decodes the `.pfx`,
imports it into the runner's `Cert:\CurrentUser\My` store and passes its SHA-1 thumbprint, the
`sha256` digest and a timestamp URL to Tauri through `TAURI_CONFIG`. Nothing about the certificate
belongs in `tauri.conf.json`.

Verify a signed build on Windows:

```powershell
Get-AuthenticodeSignature .\Fairhour_<version>_x64-setup.exe | Format-List Status, SignerCertificate
signtool verify /pa /v .\Fairhour_<version>_x64-setup.exe
```

## Updater signatures

The Tauri updater verifies each download with a minisign key independent of OS code signing. This
is not wired up yet (the updater plugin is a later desktop item), but the workflow already forwards
the secrets so enabling it only needs the public key in `tauri.conf.json`:

```bash
pnpm --filter @fairhour/desktop exec tauri signer generate -w ~/.tauri/fairhour.key
```

Keep the private key (its contents) in `TAURI_SIGNING_PRIVATE_KEY` and its password in
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; put the generated public key in
`plugins.updater.pubkey` in `tauri.conf.json`. Without the secrets no updater signature is produced,
which is fine while the updater is disabled. If a key leaks, generate a new pair and ship it with a
release that still uses the old key; never reuse a compromised one.

## Building a signed bundle locally

Use the same environment variables as CI, then run the Tauri build:

```bash
# macOS: import the .p12 into the login keychain first
APPLE_SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)" \
APPLE_ID="you@example.com" APPLE_PASSWORD="app-specific-password" APPLE_TEAM_ID="TEAMID" \
pnpm --filter @fairhour/desktop tauri build

# Windows: import the .pfx and set bundle.windows.certificateThumbprint (or pass TAURI_CONFIG)
pnpm --filter @fairhour/desktop tauri build
```

Linux bundles are not code-signed; distributions sign packages in their own repositories.

## When the release fails

- **macOS "no identity found"**: `APPLE_CERTIFICATE` is not valid base64 or the `.p12` password is
  wrong. Re-export the certificate and update both secrets.
- **Notarization rejected**: run `xcrun notarytool log <submission-id>` with the credentials; the
  usual causes are a missing hardened runtime or an unsigned nested binary.
- **Windows "certificate not found" during a local build**: the thumbprint does not match the
  imported certificate, or the `.pfx` was not imported into `Cert:\CurrentUser\My`. Local Windows
  signing is not part of the release workflow yet.
- **Unsigned bundle uploaded unexpectedly**: one of the secrets is empty or misspelled. Secrets are
  case-sensitive; check the job log for the "stay unsigned" message.
- **Missing artifacts**: the build failed on that runner. The matrix uses `fail-fast: false`, so the
  other platforms still upload; fix and re-run the failed job.
