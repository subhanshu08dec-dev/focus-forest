# Focus Forest

Your focus builds your forest. Your consistency keeps it alive.

A focus timer with two daily targets, Lecture (5 h) and Practice (3 h), and a piece of bare land in 3D that slowly comes alive with your total hours, is attacked when a day stays unfinished, and recovers when you come back.

## Install on Android

1. On your phone, sign in to GitHub and open this repository's **Releases** page.
2. Download `focus-forest.apk` from the newest release and open it.
3. Allow installing from your browser when Android asks.

Needs Android 8.0 or newer. Every push to `main` tests the app, builds a new APK and publishes it there. New versions install over old ones and keep your data. The app also finds them itself: **Settings > Check for updates** downloads and installs the newest release. This works only while the repository is public, because the app has no GitHub login.

While a session is open and you leave the app, a small floating timer stays at the edge of the screen (needs the "Display over other apps" permission).

## Accounts and friends (optional)

The app works fully without an account. Backup across devices and friends need a free Supabase project:

1. Create a project at supabase.com.
2. Open the SQL editor, paste `supabase/schema.sql`, and run it.
3. In **Authentication > Sign In / Providers > Email**, either turn off "Confirm email", or leave it on and confirm each new account from the emailed link.
4. Connect the app, one of two ways:
   - **For everyone who uses this APK:** in GitHub, **Settings > Secrets and variables > Actions > Variables**, add `SUPABASE_URL` and `SUPABASE_ANON_KEY`, then run the *Android APK* workflow again.
   - **On one phone:** in the app, **Settings > Cloud project**, paste the project URL and public key.

Friends must use the same project. Only ever use the public (anon or publishable) key.

## Rules

| Rule | How it works |
| --- | --- |
| Success | Both targets reached. Extra lecture time does not replace practice. |
| Growth | Total focus hours. 37 milestones from first sprouts (30 min) to the Heartwood (1000 h), with small plants arriving in between. The list is in `src/world/journey.ts`. |
| Evening invasion | From 6 PM (adjustable) while the day is unfinished. The invaders come closer until midnight, when the damage is counted. |
| Missed days | Up to 20%, 30%, then 50% of the health the land had when the run of missed days began, times the share of the target that was missed. From the fourth day on the 50% step repeats. |
| Recovery | Successful days in a row restore 10, 12, 15, 18, then 20 points each, about a week from zero. Hours and milestones are never lost. |
| First day | Cannot be missed, since you may have joined late. |
| Target changes | Apply from today. Past days keep the targets they had. |

Damage is recalculated from your sessions each time and is never stored, so it cannot delete anything. Sessions that run past midnight are split between the two days. Days follow the phone's time zone.

## Development

```
npm install
npm run dev      # http://localhost:5173
npm test         # rules, in four time zones
npm run types
npm run build    # writes dist/
gradle -p android :app:assembleRelease   # needs JDK 17 and the Android SDK
```

| Path | Contents |
| --- | --- |
| `src/core` | Timer, targets, damage, storage, sync. `engine.ts` is pure and tested. |
| `src/world` | The 3D land: WebGL 2 renderer, models (all made in code), milestones |
| `src/ui` | Screens |
| `android` | A small native shell: notifications, back button, backups |
| | `FloatService` and `Bubble` draw the floating timer. The web app owns the timer; presses outside it are queued with their time. |
| `supabase` | Schema with row level security, and `security_test.sql`, which attacks it on a local Postgres |

`dist/` is also an installable web app (PWA) when served over HTTPS.

## Signing

`android/sideload.keystore` (password `android`) is a shared test key, not a secret. It only makes sure updates install over each other. Before publishing to the Play Store or making this repository public, add your own key as the Actions secrets `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD` and `KEY_ALIAS`. Android treats an app with a new key as a different app, so save a backup in the app's settings first.

Font: Inter ExtraBold, SIL Open Font License (`public/fonts`).
