# Kheengz mobile

The Kheengz phone app: React Native with Expo (SDK 58, TypeScript, Expo Router), settled in the workspace's
`docs/decisions.md` D9 (14 Dec 2026). First for vendors and their riders (order alerts, counter sales that survive a
dropped network, barcode scanning, photos and video); buyers' screens later, while buyers keep the website.

Read first, in this order:

1. `../CLAUDE.md` (the workspace: the domain, conventions, how we work) and `../docs/decisions.md`, `../docs/lessons.md`.
2. `AGENTS.md` here (Expo's own: versioned docs, never memory, for any Expo or React Native API).
3. Coding notes: `ai-agents/who-i-am-and-how-i-work.md`, `ai-agents/navigation-and-client-pipeline.md` (React Native
   section), `reactnative-expo/` (EAS builds), and the Flutter lessons that carry over (offline sync, the encrypted
   device database, Reverb, push): `flutter/flutter-offline-desktop-and-mobile.md`,
   `flutter/offline-field-app-lessons-letshego.md`.

## Working here

- Branch **`farouk`**; `main` holds only the first commit (the Expo starter). Commit and push only when asked.
- The API is `../kheengz-laravel` (`/api/v1`, Sanctum tokens); reuse the web app's API types and rules
  (`../kheengz-nextjs/services/types`), never invent fields.
- This repository is **public**: no keys, tokens or `.env` in it, ever (`.gitignore` keeps every `.env` out).
- **Screens follow the app's look, light and dark** (bloodykheeng, 14 Dec 2026: "the popups were not following the
  theme"): dialogs through `useDialog()` (`src/components/ui/Dialog.tsx`: a header with the title and an X, buttons on
  the right), never `Alert.alert`; checks inside a form or sheet as a red message there, not a pop-up; a screen or
  list loading shows skeletons in its own shape (`src/components/ui/Skeleton.tsx`), never a lone spinner (a spinner
  only inside a button that is working); colours only from `usePalette()`.
- **Sync is quiet, as in WhatsApp** (D50; bloodykheeng, 15 Dec 2026: "it doesn't put sync everywhere, things just happen
  smoothly"): no sync bar or Sync button; work not sent carries a small clock on its own item (`Pending`); `SyncLine`
  shows only "Waiting for network" or "1 change was not accepted · See why". Lists and pages refresh on pull down.
- **Every screen opens complete, like a WhatsApp chat** (bloodykheeng, 21 Dec 2026, after Letshego's lesson: coding-notes
  `flutter/offline-first-data-flow-drift.md`). Nothing on screen waits for the network: the shop's records are read from
  `kheengz.db` while the screen is drawn (`useLocalRead`); what only Kheengz answers opens with its last answer kept on
  the phone and is asked again behind it (`keptQuery` / `keptPagesQuery` in `src/lib/kept.ts`; the marketplace's
  `market.*` and `keptAnswer` in `src/market/api.ts`); a tapped tile hands what it showed to the page it opens
  (`setGlimpse`). A skeleton is only for a real wait and appears after 200 ms (`Skeleton.tsx`); a count not read yet is
  drawn as nothing, never 0; a change made offline to something Kheengz owns keeps an unsent mark until sent
  (`lib/notifications.ts`). Never a `useEffect` that reads after the first frame, never a fetch in front of a screen.
- **Words a shop owner uses** ("24 free sounds unprofessional"): Available, On hand, Reserved; In stock, Low stock, Out
  of stock; Draft, On sale, Hidden. Leaving a form with changes not saved asks first (`usePreventRemove`).
- **One app, the marketplace first** (D46, D47): `src/app/(market)/` for everyone (no account, no code to buy: name and
  phone), the shop side behind sign-in; buyer data in `market.db` (`src/market/store.ts`), never the shop's `kheengz.db`.
  The marketplace reads the same public API as the website and shows the same things; a new buyer screen on the
  website gets its twin here.
- **A box's placeholder says what to type** ("Enter the product name"), never a sample product, person, place or number
  (D52; bloodykheeng, 15 Dec 2026: "don't use names of product or people"); rules go in the hint under the label.
- **Every form: zod and react-hook-form**, each mistake under its box with a red border (`FormTextField`, a field's
  `fieldState.error`), never a banner for a field's mistake; the API's own field errors put under their boxes
  (`applyServerErrors`). **A long form goes in steps** (`src/components/ui/Steps.tsx`: steps across the top, tappable
  any time, a step with a mistake marked red, Back / Next with the total below; sending goes to the first step with a
  mistake): Record a sale, Sell on Kheengz (bloodykheeng, 14 Dec 2026).
- **A top bar never repeats the tab's name** (bloodykheeng, 14 Dec 2026: "professional apps don't show Home twice"):
  Home's bar is the brand, Orders' the shop's name (`src/components/HeaderTitles.tsx`), More has no bar; a deeper screen's
  title says what is new (the order's number). Likewise nothing on a row repeats what the bar already says (the shop's
  name only with several shops).
- **Inner pages open over the tabs, full screen, without the tab bar** (bloodykheeng, 14 Dec 2026): tab screens live in
  `src/app/(app)/(tabs)/`; an order, notifications and every page opened from a tab are screens of `(app)/_layout.tsx`'s
  stack. Every list says how many it shows of how many ("Showing 20 of 312") and loads more as it scrolls.
- **The keyboard** (1 Jan 2027, seen on the S10): every screen or sheet with a box is inside `AboveKeyboard`
  (`src/components/ui/keyboard.tsx`), with `foot` when it reaches the phone's bottom; never `KeyboardAvoidingView`, never
  the bottom safe area. In a `Modal`, never `autoFocus`: focus the box in `onShow`, or Android shows no keyboard. Text is
  never changed while it is typed; tidy it when it is sent.
- **Test it yourself on bloodykheeng's Android phone over USB** before saying a screen works (adb screenshots, taps,
  Wi-Fi off for offline): coding notes `reactnative-expo/test-on-a-usb-phone-with-adb.md`.
- Test on a phone with Expo Go (`npx expo start`, scan the QR code); a development build only once native modules
  need it (`reactnative-expo/EAS_DEVELOPMENT_BUILD_GUIDE.md`). The Expo account and `eas login` are the owner's.
