# Habit & Walk inside My Apps Hub: handover (Dec 2026)

Owner: Pms (Chennai, builds mobile-ready web apps with HTML5 + Firebase). Goal: one app for habits plus walking/activity tracking, living inside the existing **My Apps Hub** (Firebase-hosted web app) and also shipped as one **Android APK**. Everything needs login, cross-device sync and alarm-style reminders.

## 1. Requirements (from the owner)
- Habit events with a duration (1 week to 1 year) and weekly rules from dropdowns (e.g. 5 of 7 days at 10,000 steps, other days 5,000 to 7,000).
- Walk Fit: steps, distance, calories, start/stop activity (walk, run, cycle, hike) with live GPS route map (like Google Fit).
- Features borrowed from HabitDone, MindKit, Habicat, MarkTimes, Bear Record: heatmaps, weekly dots, XP/levels/streak, statistics, focus timer, counted habits (cups, pages), home-screen widget.
- Reminders: good morning, start-activity nudges (skipped if already active), meal motivation (breakfast, lunch, evening snack, dinner), "stay on track" motivation against unhealthy habits (wording kept discreet for lock screens). **Every reminder must ring like an alarm**, not a normal notification.
- User-specific login (email/password AND Google), data synced across devices.
- Merge into the existing hub (repo branch **Dev** is the live source) and build one APK.

## 2. Architecture
- **Hub** (`public/index.html`, single large file, Firebase compat SDK 10.12, Auth + Firestore, Hosting project `my-apps-dashboard-a2fbe`). Added: APPS entry `habitwalk`, panel `#ap-habitwalk` containing an iframe, lazy-loaded in `switchApp` from `habit-walk/index.html`; `sw.js` cache bumped to `hub-v9`.
- **Mini-app** `public/habit-walk/index.html` (vanilla JS, same origin as the hub so Firebase Auth state is shared). Leaflet bundled in `public/habit-walk/leaflet/` (OpenStreetMap tiles, needs internet; SVG route fallback when Leaflet is absent).
- **Firestore** (existing rule `users/{uid}/**` already allows it, no rule change):
  - `users/{uid}/hw/main`: `{habits[], steps{date:int}, checks{habitId:{date:bool|number}}, rem{slots[{h,m,on}]}, upd}` written with `set(...,{merge:true})`, debounced 1.2 s, live `onSnapshot` on other devices. Guard: an empty cached snapshot never overwrites remote data.
  - `users/{uid}/hw_acts/{id}`: one doc per activity `{type,date,dur,dist,steps,kcal,ts,pts}`; `pts` is a **flat** `[lat,lng,lat,lng,...]` array because Firestore forbids nested arrays.
  - Firestore offline persistence is enabled inside the iframe page only.
- **Android wrapper** (`android-app/`): Capacitor, `capacitor.config.json` uses `server.url = https://my-apps-dashboard-a2fbe.web.app` (APK loads the live site, so deploying the hub updates the app). `appId` = `com.pms.myappshub` (must equal the Firebase Android app package). `www/index.html` is only a placeholder.
- **Native plugin** `HabitNative` (Java, `android-app/native/`), reached from JS as `window.Capacitor.Plugins.HabitNative` (the iframe falls back to `window.parent.Capacitor`):
  - `start()` asks ACTIVITY_RECOGNITION and starts `StepService` (foreground service, `TYPE_STEP_COUNTER`, per-day baseline in `StepStore`).
  - `getSteps()`, `updateWidget({steps,goal,text})`, `markActivity()`, `setReminders({slots:[{h,m,on}]})` (also asks POST_NOTIFICATIONS and, on Android 14+, the full-screen-intent allowance once).
  - `WidgetProvider` + `widget.xml`: home-screen steps/progress/habit text widget.
  - Alarms: `Reminder` (BroadcastReceiver) schedules 10 slots with `AlarmManager.setAlarmClock`, re-arms daily and on boot/app update; slot types: 0 greeting, 1 activity nudge, 2 meal, 3 stay-on-track. Type 1 is skipped if an activity was started today or steps >= goal. `AlarmService` (foreground, mediaPlayback) loops the alarm ringtone + vibration for 60 s with notification actions Snooze (10 min)/Dismiss and a full-screen `AlarmActivity` (Snooze, Dismiss, Start activity).
  - Default slot times: 06:30, 08:00, 10:00, 11:00, 13:00, 16:30, 17:30, 19:30, 20:00, 22:00 (editable in the app; synced).
- **Google sign-in in the APK**: Google blocks OAuth in WebViews, so the hub's `doGoogle()` calls `@capacitor-firebase/authentication` (`signInWithGoogle`, `skipNativeAuth: true`) when running natively, then `auth.signInWithCredential(GoogleAuthProvider.credential(idToken))`. Email/password works everywhere. `google-services.json` (project 164745687990, package `com.pms.myappshub`) sits in `android-app/` and is copied to `android/app/`. Required Gradle switch `rgcfaIncludeGoogle = true` is added to `android/variables.gradle` by `setup.sh`.

## 3. Build pipeline (GitHub Actions, no Android Studio needed)
- `.github/workflows/build-apk.yml`: Node 22, Java 21, copies the permanent keystore `android-app/hub-debug.keystore` into `~/.android` and `~/.config/.android`, runs `android-app/setup.sh` (npm install Capacitor + Firebase auth plugin, `cap add android`, copy native Java, patch AndroidManifest permissions/services/receivers, `cap sync`), then `./gradlew assembleDebug`, falls back to a build without the Google plugin if that fails, prints fingerprints and uploads `app-debug.apk` as artifact `my-apps-hub-apk`.
- Keystore alias `androiddebugkey`, passwords `android`. Fingerprints (register both in Firebase > Project settings > Android app `com.pms.myappshub` > Add fingerprint):
  - SHA1: `46:BB:53:B6:79:9F:25:EF:54:69:69:96:47:DD:EF:5D:8D:FC:BD:A0`
  - SHA256: `02:3A:BD:87:77:28:F7:1C:FF:EE:A5:04:C7:1E:74:AE:29:3C:86:45:99:1C:93:6A:70:8B:6F:E9:4D:76:EB:73`
- Keep the repo **private** because the debug key is committed. Web deploy of `public/` stays on the existing Firebase Hosting workflow (merge Dev into main).

## 4. Status
- Web mini-app: built, JS syntax-checked, **not run end to end**.
- Build log run 1: failed in the Firebase auth plugin (Google libraries were compile-only). Fixed with `rgcfaIncludeGoogle = true`.
- Build log run 2: **Gradle BUILD SUCCESSFUL**, plugin compiled; the run turned red only because the fingerprint step could not find the keystore, so the artifact was not uploaded. Fixed with the committed keystore.
- **Untested on a phone**: step counting, widget, alarms (ring, lock screen, snooze, boot re-arm), GPS route, native Google sign-in, Firestore sync between two devices, notification and full-screen permissions.

## 5. Known risks / things to verify
- Package name changed to `com.pms.myappshub`; the older standalone Habit Walk APK is a different app.
- Alarms rely on `setAlarmClock` (exempt from Doze) but OEM battery managers (Xiaomi, Oppo, Vivo, Realme, OnePlus) may still kill the app: set Battery to Unrestricted and allow auto-start. Full-screen alarm UI on Android 14+ needs the "full-screen notifications" allowance.
- `server.url` mode: confirm `window.Capacitor.Plugins.HabitNative` and `FirebaseAuthentication` exist inside the iframe. If not, bundle the web files into the APK or load the plugin proxy from `window.parent`.
- Map tiles need internet (OpenStreetMap usage policy: personal, low volume).
- Calories assume 70 kg. Steps are only counted by the phone running the APK; other devices see synced totals (max per day wins).
- The hub repo on main/Dev has two `boot()` definitions; untouched.
- Data from the earlier standalone claude.ai artifact version is not migrated.

## 5b. Google sign-in issue seen on device
- Symptom: tapping Google in the APK opened accounts.google.com in a browser tab with `400. That's an error` (the web popup/redirect flow, not the native picker). Likely causes: the live hub still had the old `doGoogle()` (the APK loads the live site, so `public/` must be deployed to Firebase Hosting first) or the plugin proxy was not found. `doGoogle()` now never falls back to the popup inside the native app and looks the plugin up with `Capacitor.registerPlugin('FirebaseAuthentication')` when `Capacitor.Plugins` lacks it; errors show under the login box.

## 5c. First device test (Nothing OS, Android 15/16)
- Installed OK, live hub shows Habit & Walk, Alarms card renders (so the native plugin is detected), permissions Location/Notifications/Physical activity allowed, battery 'Allow background usage' on.
- Issue A: app drew under the status bar (edge-to-edge). Fix: `MainActivity` applies system-bar/cutout/IME insets as padding on `android.R.id.content` (dark background, light status icons).
- Issue B: alarm at 12:30 did not ring. Cause not yet known. Added diagnostics: Alarms card shows `Armed n/10, next time, notifications/full-screen/battery status` and has 'Test alarm now' (starts the ringing service directly) and 'Test in 1 minute' (goes through AlarmManager). `Reminder.startAlarm` and `AlarmService` now fall back to a high-priority notification with the alarm sound if the foreground service cannot start. Use the two tests to tell scheduling problems from ringing problems.
- Update: owner reports the Test alarm / Test in 1 minute buttons do nothing. Most likely the installed APK is older than the deployed page (`NP.testAlarm` missing, so the click throws silently). Page now shows feedback for every tap, shows `App v<N>` in the status line (native `alarmStatus().ver`, currently 2), and adds `addToClock` (system `AlarmClock.ACTION_SET_ALARM`, permission `com.android.alarm.permission.SET_ALARM`) as a guaranteed fallback that creates real alarms in the phone Clock app.
- Issue C: 'apps not working as expected' not yet specified (waiting for details from the owner).

## 5d. QA round (Dec 2026) and fixes
Tested in a simulated browser (jsdom) with a stub of the native plugin: dlBlob/CSV, FileSaver-style anchor click (jsPDF), `a.click()` on blob links, `window.open('')` reports, `window.open(https)`, calendar reminder sync, notification permission button, Jarvis built-in 33 self-test phrases: all PASS. Not testable without a phone: native alarm ringing, MediaStore saving, print-to-PDF, launcher icon, insets.
- `public/native-bridge.js` (loaded last in index.html, active only inside Capacitor): saves blob/data downloads to Downloads via `HabitNative.saveFile` (MediaStore, plus toast and tap-to-open notification), shows `window.open('')` report windows in an in-app overlay with 'Save as PDF / Print' (`printHtml`, Android PrintManager), opens http/mailto links in the system browser (`openUrl`), and replaces the calendar's browser-Notification reminders (`reqNotif`, `checkReminders`) with `syncEventAlarms` (AlarmManager exact alarms stored in prefs `ev`, re-armed on boot).
- Alarm root-cause hypothesis: starting the ringing foreground service from a background alarm broadcast needs an exact-alarm exemption; manifest now declares `USE_EXACT_ALARM`. Backup path (`Reminder.fallback`) now posts an insistent alarm-sound notification with a full-screen intent; `AlarmActivity`/`AlarmService` pass title/body so Snooze works in that path. Diagnostics: status line shows `App v3`, 'Checking...' with a 4 s timeout, 'Test alarm now', 'Test in 1 minute', 'Also add to phone Clock app'.
- Launcher icon generated from `public/icons/icon-maskable-512.png` (adaptive + legacy + round) in `android-app/res`; artifact and file are named `myappshub` / `myappshub.apk`.
- Known gaps: Jarvis mic (webkitSpeechRecognition) and Gmail OAuth (Google Identity popup) do not run in a WebView; Jarvis typed input works. `<input type=file>` import relies on Capacitor's WebView file chooser (untested on device).

## 5e. Root cause found for "Habit & Walk does nothing inside the hub" (Dec 2026)
- Habit & Walk runs in an **iframe** of the hub. Capacitor injects its own `window.Capacitor` into the frame too, but native replies are evaluated only in the **main frame**, so every `await NP.xxx()` made from the frame's own bridge never resolved (steps stayed 0, status line stayed empty), although the native side did run (permission prompts appeared). Standalone it worked because the page was the main frame.
- Fix: `native-bridge.js` exposes the main-frame plugin object as `window.__hubNP`; `habit-walk/index.html` uses `parent.__hubNP` first. Verified in jsdom with the page loaded inside a frame (steps sync, status, test buttons, reminder re-arm).
- Native robustness: `MainActivity` starts `StepService` and re-arms alarms/event reminders itself on every resume and asks for ACTIVITY_RECOGNITION, location, notifications, battery-unrestricted and (Android 14+) full-screen-intent once on first launch. `AlarmService.ring()` tries alarm, ringtone and notification sounds, raises a muted alarm volume, and falls back to a beep. `Reminder.log()` keeps the last 8 alarm events; the Alarms card prints them (status line shows `App v4`).
- Service worker cache `hub-v11`.

## 5f. Home-screen widgets for Nothing Phone (2) (Dec 2026)
- Seven bitmap-rendered widgets in Nothing's style (black, white, red, Doto dot-matrix numerals from `assets/fonts/doto.ttf`, OFL): Steps 2x2, Steps+week 4x2, Next alarm 2x2, Mood 2x2, Next task+habits 4x2, Finance 4x2, General dashboard 4x4 (six tappable tiles). Code: `Widgets.java` (data + drawing), `WBase.java` + 7 tiny providers, `res/xml/w_*.xml`, `res/layout/widget_img.xml|widget_hub.xml`, previews `res/drawable-nodpi/prev_*.png` (rendered from the real drawing code).
- Live natively: steps (`StepStore`, 7-day history keys `h<date>`), next alarm (`rem` prefs `t<i>`, `on<i>`), next calendar reminder (`ev`). Pushed from the hub web app: habits, next task, mood, finance via `native-bridge.js snapshot()` -> `HabitNative.setWidgetData` (prefs `w/wd`) every 30 s while the app is open and when it goes to the background, so those four widgets show the data as of the last time the app was open.
- Refresh triggers: step events (30 s), screen on / unlock (receiver registered in `StepService`), app resume, new hub data, 30 min system update.
- Taps open the matching hub app: widget -> `MainActivity` extra `open` -> `window.__openApp(id)` (retries ~10 s while the hub loads).
- QA: all native Java now compiled with a real JDK against Android API 34 jar plus stubs of Capacitor/androidx (earlier javac checks were silently skipped because no JDK was installed); widget drawing executed on a desktop Java2D stand-in with sample data and inspected visually; JS snapshot tested in jsdom. Not tested on a device: appearance on the phone, widget picker, tap navigation.
- `setup.sh` deletes old widget files (`WidgetProvider.java`, `widget*.xml`) so stale repo files cannot break the build. Service worker cache `hub-v12`.

## 5g. Step total fix and Sleep guard (Dec 2026)
- Bug: the page kept `max(manual total, phone count)`, so once 5,000 was typed the phone's walking steps (activities included) could never add to it. Fix: per-day parts stored separately: `sens[date]` (phone sensor, written by the phone) + `man[date]` (manual part); `steps[date] = sens + man`. 'Set X' means 'total is X now' (man = X - sens, may be negative); '+500' adds to man; legacy totals are converted once (man = steps - sens). Firestore doc `hw/main` now also holds `man`, `sens`, `sleep`. Writes are held back until the first cloud snapshot (or 6 s) so a fresh install can never overwrite cloud data; `sync()` runs right after.
- Sleep guard (Habits tab card, synced in `hw/main.sleep`, native prefs `sg`): defaults ON, bedtime 22:30, wake 06:30, every 15 min. `SleepGuard.java`: chain of exact-while-idle alarms (not `setAlarmClock`, so it does not appear as the phone's next alarm); each check rings only if inside the window, the screen is interactive and the guard was not switched off for tonight; screen-on inside the window triggers a check after 2 min (receiver in `StepService`). Alarm screen/notification for kind `sleep` offers 'OK, going to sleep' and 'Turn off for tonight' (`OFFNIGHT`, until wake time). Native status line `sg` and 'Test sleep alarm now'. App version marker 5.
- QA: 11 new jsdom tests (steps model, migration, sleep card, native calls) plus all earlier suites pass; native Java compiled against Android 34. Not tested on device: night-time behaviour, battery impact.

## 5h. Mind tools: pickups, screen time, urge button, clean days, pause screen (Dec 2026)
- New **Mind** tab in Habit & Walk (+ a Mind summary card on Today). State: `hw/mind` doc (`S.mind`: goals, watch list, pause settings, `clean{first,since,best,slips[]}`, `urges[]`, `plan`, `label`, `lock`), synced like the rest.
- **Pickups**: `StepService` screen receiver counts `USER_PRESENT` (15 s debounce) in prefs `mind/pk<date>` (`MindStore`). **Screen time**: `MindStore.usage()` builds per-day, per-app totals from `UsageStatsManager.queryEvents` (foreground/background pairs split at midnight; launcher/system UI ignored); needs the *Usage access* special permission. `HabitNative.getUsage()` returns 7 days of totals, social (watched apps) totals, pickups and the top 25 apps; `mindStatus()` returns permissions + today's pickups.
- **Pause screen** (`PauseGuard`, runs in `StepService`, 1.5 s tick while the screen is on): detects the foreground app from usage events; for a watched app it shows a full-screen overlay (TYPE_APPLICATION_OVERLAY, needs *Display over other apps*) with a countdown, today's minutes/pickups, **Go back** (home) and **Continue for N min** (`au_<pkg>` allow-until). Past the daily watched-apps limit and with *strict* on, the user must type "I choose to continue". Config via `setMindConfig`.
- **Urge button**: 10-minute countdown with breathing animation, replacement ideas (Walk it off starts a walk), the user's own plan, trigger chips, outcomes `won|walk|slip` logged to `S.mind.urges`; a slip opens the reflection screen. **Clean days**: streak, best, clean days total/this month, slips; a slip restarts the streak but never erases totals. Riskiest hours from urges + slips.
- **Privacy**: streak/urge log sit behind `HabitNative.unlock()` (device PIN/pattern/fingerprint via `KeyguardManager.createConfirmDeviceCredentialIntent`), re-locked when the app goes to the background; section name is user-editable (default 'Focus streak').
- **Mind widget** (2x2): pickups, screen time, red 'I HAVE AN URGE' button (taps open `habitwalk:mind` / `habitwalk:urge`; `__openApp` splits `app:sub`, sets `__pendingGo` and posts `{go}` to the frame). First launch now also asks for Usage access and Display-over-apps (once).
- QA: Java compiled against Android 34; 19 jsdom tests for the Mind tab; Java test for midnight-split screen-time maths; widget rendered and inspected; manifest check found and fixed a missing MindWidget receiver. Not tested on a device: usage numbers vs Digital Wellbeing, overlay behaviour on Nothing OS, PIN prompt.
- Service worker cache `hub-v14`.

## 6. Suggested next tasks
1. Install the APK, sign in (email first, then Google), open Habit & Walk, verify Firestore docs appear under the user.
2. Test an alarm 2 minutes ahead with the screen locked; test snooze, dismiss, reboot.
3. Walk 100 steps and compare with the Today ring and widget.
4. Add: weight setting for calories, per-habit custom alarm times, edit/delete habits, forgot-password flow in the hub, Play Store release signing.
