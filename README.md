# Kheengz mobile

The Kheengz app for shops: React Native with Expo (SDK 58, TypeScript, Expo Router), workspace decision D9. It talks
to the Kheengz API (`../kheengz-laravel`) with the same account as the dashboard.

## What it does now

- **Sign in** with your dashboard account (email, phone or username, and password). The API's token is kept in the
  phone's secure storage (Keychain / Keystore), and the app opens signed in next time. Sign out revokes it.
- **Orders**: All, Waiting (oldest first, with the count) and Open, ten at a time, loading more as you scroll; pull
  to refresh; refreshed every minute. A shop's people see their shops' orders, Kheengz every shop's.
- **An order**: the buyer (tap to call), where to deliver (tap for directions in Google Maps), the items and total,
  and a button for each move the API allows next: Confirm, Packed, Send out (pick a saved rider, or a new name and
  phone, saved for next time), Ready to collect, Delivered, Collected; Cancel or Came back ask why (the buyer is told).

## Run it on your phone (Expo Go, no build)

1. Install **Expo Go** from the Play Store (or the App Store).
2. Start the API so the phone can reach it (on the same Wi-Fi as the computer):
   ```
   cd ../kheengz-laravel
   php artisan serve --host=0.0.0.0 --port=8000
   ```
   Windows may ask to let PHP through the firewall: allow it on private networks.
3. Tell the app where the API is: copy `.env.example` to `.env` and set your computer's Wi-Fi address
   (`ipconfig`, "IPv4 Address"), for example `EXPO_PUBLIC_API_URL=http://192.168.1.10:8000/api`.
   `.env` is never committed (this repository is public).
4. Start the app and scan the QR code with Expo Go (Android) or the Camera (iPhone):
   ```
   npm install
   npx expo start
   ```
   Changes show on the phone as you save. After changing `.env`, stop and start `npx expo start` again.

## Checks

```
npx tsc --noEmit
npx expo export --platform android --output-dir %TEMP%\kheengz-bundle   # proves it bundles; delete the folder after
```

## Layout

| Path | What |
| --- | --- |
| `src/app/_layout.tsx` | The root: the session, the splash screen until the stored token is read, and `Stack.Protected` (signed out: Sign in only) |
| `src/app/sign-in.tsx` | Sign in |
| `src/app/(app)/index.tsx` | Orders |
| `src/app/(app)/orders/[id].tsx` | One order and its moves |
| `src/ctx.tsx` | The session: token in secure storage, profile, sign in and out |
| `src/lib/api.ts` | The API client: `EXPO_PUBLIC_API_URL` + `/v1/...`, Bearer token, the API's own error words |
| `src/lib/types.ts`, `format.ts` | The API's shapes this app reads; money and times as the web app writes them |
| `src/constants/brand.ts` | Kheengz's colours, light and dark, as the phone is set |

## Next

Push notifications for new orders (a development build: `expo-notifications` needs one), counter sales that work
offline (expo-sqlite with SQLCipher, an outbox, as the Flutter field apps did), barcode scanning, product photos.
