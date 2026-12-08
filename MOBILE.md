# Timecard on Android (Rust · Tauri 2)

The app is a static web app, so Rust only needs to host it. That gives you a
real native Android package (`.apk` / `.aab`) with no webview rewrites and no
paid tooling: **Tauri is MIT licensed and free**.

```
dist/                 built frontend (copy of index.html, css/, js/)
src-tauri/            Rust crate + Tauri config + icons
src-tauri/src/lib.rs  the whole native layer (entry point)
```

## One-time setup (on your own machine)

Android builds need a real toolchain — it cannot be installed or run in this
cloud workspace, so the steps below run on your computer.

1. **Rust** — <https://rustup.rs>
   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
   ```
2. **Android Studio** (free) — install the **Android SDK**, **Platform-Tools**
   and **NDK 26+** (SDK Manager → SDK Tools → NDK (Side by side)).
3. **Environment variables**
   ```bash
   export ANDROID_HOME="$HOME/Android/Sdk"          # macOS: $HOME/Library/Android/sdk
   export NDK_HOME="$ANDROID_HOME/ndk/26.1.10909125"
   export PATH="$ANDROID_HOME/platform-tools:$PATH"
   ```
4. **Node 18+** and the project dependencies
   ```bash
   npm install
   ```

## Build the app

```bash
npm run icons        # regenerate src-tauri/icons (already committed)
npm run mobile:init  # first time only: creates src-tauri/gen/android
npm run mobile:build # builds a release APK
```

The APK is written to:

```
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

Install it on a USB-connected phone:

```bash
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

### Live development with hot reload

```bash
npm run mobile:dev   # builds the frontend, then runs on the device/emulator
```

### Google Play bundle (optional)

```bash
npm run build:web && npx tauri android build --aab
```

Signing is configured in `src-tauri/gen/android/app/build.gradle.kts` after
`mobile:init` (Android Studio → Build → Generate Signed Bundle is the easiest
route).

## Desktop build (same Rust code)

```bash
npm run desktop:dev     # window with hot reload
npm run desktop:build   # .deb/.AppImage/.msi/.dmg depending on the OS
```

## Keeping the APK connected to your database

The APK bundles the frontend, not the data. It stays connected by talking to the
same Convex deployment the website uses, so a phone and a desk share one
workspace. Three things have to be true:

1. **The deployment exists.** On your machine, in the project folder:
   ```bash
   npm install
   npx convex dev --once     # first run creates the deployment and pushes convex/
   ```
   The dashboard shows the URL, e.g. `https://happy-otter-123.convex.cloud`.
   (Deploying from CI or another machine: `npx convex deploy --yes` with
   `CONVEX_DEPLOY_KEY` set in that environment. Never commit the key.)

2. **The build knows that URL.** Put it in `js/config.js`:
   ```js
   export const CONVEX_URL = 'https://happy-otter-123.convex.cloud';
   ```
   That value is compiled into `dist/`, so every installed APK connects without
   anyone typing anything. Resolution order is `window.__CONVEX_URL__` → the URL
   saved in **Settings → Data & storage** on that device → `js/config.js`. Leave
   it empty and the app is local-only until a URL is entered by hand.

3. **Both sides use the same key.** The whole workspace is one document in the
   `kv` table under the key `tc_db_v4`. Identical code on web and phone means
   identical keys — nothing else to configure.

After that: sign in on the phone and the workspace you see is the cloud copy;
changes are written back after every save, and the device keeps an offline copy
in IndexedDB for when it has no signal. When two devices hold different copies,
the newest `meta.updatedAt` wins on load.

### Before you hand the APK to other people

The Convex deployment in this project is **unauthenticated**: anyone who has the
URL can read and overwrite the single workspace, and that workspace contains
staff records and salted password hashes. Baked URLs are visible to anyone who
unpacks the APK. For a real rollout, put Convex auth (or a small authenticated
proxy) in front of `db:get` / `db:set`, or keep the deployment URL off the build
and let each admin paste it in Settings.

## Signing the APK

`npm run mobile:build` produces an unsigned release APK, which Android refuses
to install. Two ways to sign it:

- **Android Studio** — after `npm run mobile:init`, open `src-tauri/gen/android`,
  then *Build → Generate Signed Bundle / APK → APK*, creating a keystore when
  asked. Easiest path, no Gradle editing.
- **Command line** — create a keystore once:
  ```bash
  keytool -genkey -v -keystore timecard-release.jks -keyalg RSA -keysize 2048 \
    -validity 10000 -alias timecard
  ```
  and point Gradle at it (Tauri docs: *Android → Signing*) in
  `src-tauri/gen/android/app/build.gradle.kts`. Keep the `.jks` and its passwords
  out of git and out of `timecard-v*.zip`.

An APK signed with your keystore is the "official" build: same package ID
(`com.timecard.workforce`), same signing identity for every future release, so
updates install over the old version instead of failing.

## Building the APK without a local toolchain (GitHub Actions)

If you would rather not install Rust + Android Studio, let a free CI runner do
it. Push the project to GitHub, add this workflow as
`.github/workflows/android-apk.yml`, and download the artifact from the run:

```yaml
name: Android APK
on: { workflow_dispatch: {}, push: { branches: [main] } }
jobs:
  apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - uses: actions/setup-java@v4
        with: { distribution: temurin, java-version: 17 }
      - uses: dtolnay/rust-toolchain@stable
        with: { targets: aarch64-linux-android,armv7-linux-androideabi,i686-linux-android,x86_64-linux-android }
      - uses: android-actions/setup-android@v3
      - run: sdkmanager "ndk;26.1.10909125" "platforms;android-34" "build-tools;34.0.0"
      - run: echo "NDK_HOME=$ANDROID_HOME/ndk/26.1.10909125" >> $GITHUB_ENV
      - run: npm ci
      - run: npm run mobile:init
      - run: npm run mobile:build
      - uses: actions/upload-artifact@v4
        with:
          name: timecard-apk
          path: src-tauri/gen/android/app/build/outputs/apk/**/*.apk
```

Set `CONVEX_URL` in `js/config.js` before pushing, so the artifact comes out
connected to your database.

## Notes

- The webview runs the exact same `js/` code as the browser build.
- Data lives in IndexedDB/localStorage on the device and syncs to Convex when a
  URL is configured (see above).
- Clock-in photos use the device camera through the normal file input, which
  Android resolves to the camera app — no extra plugin permissions required.
- `dist/` is generated; never edit it by hand and never commit it.
