# Cue Control (Android)

## Get the APK without installing anything (GitHub)
1. Create a new repository on github.com.
2. Upload everything inside this folder, including the hidden `.github` folder.
   If it does not upload, use "Add file > Create new file", name it `.github/workflows/build-apk.yml`, and paste the contents.
3. Open the Actions tab, choose "Build APK" and wait for the green tick.
4. Open that run and download `CueControl-apk`. Unzip it to get `app-debug.apk`.
5. Copy it to your phone, tap it, and allow installing from that source.

## Or with Android Studio
Open this folder, let it sync, then Build > Build APK(s).

This produces a debug APK for testing. Google Play needs a signed release bundle.
The build needs internet once to fetch three.js; the installed app works offline.
