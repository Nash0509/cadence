# Mobile Build Guide — Installing Cadence on Your Android Phone

Capacitor wraps the compiled `dist/` React application inside a native Android WebView (`android/`) with native Haptics, StatusBar, Filesystem, and Share plugins.

Choose whichever path fits your setup best:

---

## Option A: Zero-Install Cloud APK via GitHub Actions (Fastest if Android Studio is not installed)

This repository includes a pre-configured workflow at [build-android-apk.yml](file:///C:/Users/LENOVO/.gemini/antigravity/scratch/cadence-health/.github/workflows/build-android-apk.yml) that provisions JDK 21 and the Android SDK in the cloud and builds a ready-to-install APK.

1. Initialize Git and push this folder (`cadence-health`) to a private or public GitHub repository:
   ```bash
   git init
   git add .
   git commit -m "Initial Cadence health tracker"
   git branch -M main
   git remote add origin https://github.com/<your-username>/cadence-health.git
   git push -u origin main
   ```
2. Open your repository on GitHub and click the **Actions** tab.
3. Click the latest **Build Android APK** run, scroll to **Artifacts**, and download **`cadence-android-debug`**.
4. Unzip the downloaded archive on your Android phone (or transfer `app-debug.apk` to your phone) and tap **`app-debug.apk`** to install (enable *Install unknown apps* if prompted).

---

## Option B: Local Build with Android Studio (Recommended for Regular Development)

1. Install **Android Studio** (includes JDK and Android SDK) on Windows.
2. Enable **Developer Options** and **USB Debugging** on your Android phone, then plug it in via USB.
3. Build the web bundle and sync it into the Android native project:
   ```bash
   npm run cap:sync
   ```
4. Open the Android project in Android Studio:
   ```bash
   npm run cap:open
   ```
5. Wait for Gradle Sync to finish in Android Studio, select your connected phone in the top device dropdown, and click **Run** (`Shift + F10`).
   - Or build a debug APK directly from the terminal inside `android/`:
     ```powershell
     Set-Location android
     .\gradlew.bat assembleDebug
     ```
     The APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## Option C: Instant Wi-Fi Live Reload During UI Development

To test UI changes live on your phone over the same Wi-Fi network without rebuilding the APK on every edit:

1. Find your PC's local LAN IP (e.g., `192.168.1.42` via `ipconfig`).
2. Start Vite exposed on your LAN:
   ```bash
   npx vite --host
   ```
3. Temporarily add `"url": "http://192.168.1.42:5173"` and `"cleartext": true` inside `"server"` in `capacitor.config.json`, run `npx cap sync android`, and launch the app on your phone.
4. **Important:** Remove `"url"` and `"cleartext"` before building a standalone offline APK so the app loads from its bundled `dist/` assets instead of your laptop.

---

## Customizing the App Icon & Splash Screen

Cadence uses `@capacitor/assets` with source PNGs stored in `assets/`:

- `assets/icon-only.png` (`1024×1024`) — legacy icon & launcher fallback
- `assets/icon-foreground.png` (`1024×1024`, transparent) — Android adaptive icon foreground (keep the logo within the centered 66% safe zone)
- `assets/icon-background.png` (`1024×1024`) — Android adaptive icon background layer
- `assets/splash.png` (`2732×2732`) — light `#F6F8FA` splash screen with centered emblem

To replace the built-in Cadence icon with your own artwork:

1. Replace `assets/icon-only.png` and `assets/icon-foreground.png` (and optionally `assets/icon-background.png` / `assets/splash.png`) with your `1024×1024` PNG files.
2. Regenerate all Android `mipmap-*` and `drawable-*` resources:
   ```bash
   npm run cap:assets
   ```
3. Push to `main` (for GitHub Actions) or run `npm run cap:sync` + `./gradlew assembleDebug` locally to rebuild the APK.
