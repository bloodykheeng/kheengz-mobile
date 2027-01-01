# Kheengz mobile

The Kheengz app for shops: React Native with Expo (SDK 58, TypeScript, Expo Router), workspace decisions D9 and D45.
It talks to the Kheengz API (`../kheengz-laravel`) with the same account as the website. The goal (D45): a vendor
runs the whole business from the phone, without the web, offline first. The plan and the order of work:
`../docs/plan-mobile-app.md`.

## What it does now

- **The opening** (D48): the crown drops onto the K, "Kheengz" rises with a gold shine, then "Shop like a king. Be
  served like a queen." a word at a time, "king" and "queen" in gold under a sparkling crown; it lifts away onto the
  app (about 3.5 s, while the app starts); still with reduce motion.
- **Notifications open to be read**: tapping one shows it whole and marks it read; "Open the order" is a button in it.
- **Getting in**
  - **Sign in** with email, phone or username and the password (Show / Hide), each box saying what is wrong under
    it in red. The API lets only vendors' people into this app and refuses others before any token exists, with
    where to go instead (`app: "shops"`, kheengz-laravel `docs/phone-app.md`); the screen stays usable, so another
    account can sign in.
  - **Sell on Kheengz**: the same form as the website (you, your business, the terms), then the 6-digit code sent to
    the email, then straight in.
  - **Confirm the email** with its code (a new code after 30 seconds); signing in before confirming comes here too.
  - **Forgot password**: the account, the code sent to its email and phone, a new password, back to Sign in.
- **Staying signed in offline**: the token and the person are kept in the phone's secure storage, so the app opens
  with no network; only the API refusing the token signs out.
- **Offline first (orders)**: the first time on a phone, the shop's orders come down before the app opens ("Getting
  your shop ready", with how many of how many; "Waiting for the internet" carries on by itself; Sign out is always
  there). After that the orders list, its counts and search, and each order are read from the phone's own database
  (`expo-sqlite`), with or without a network. Moving an order on is saved on the phone at once as a step with its own
  id and the time it was done, with a small clock until it is sent, and sent when there is a network; Kheengz accepts it once
  however often it is sent, or refuses it with a reason the order then shows (and goes back to how Kheengz has it).
  Several steps can be taken offline in a row (confirm, then pack). The sync runs when the network returns, when the
  app comes back to the front, once a minute, and on pull to refresh, quietly, as in WhatsApp (D50): no sync bar;
  only "Waiting for network" when offline, and "1 change was not accepted · See why" (the list of refusals: open it,
  send again, or let it go). Signing out with steps not yet sent says so and offers to send them first; signing out
  clears the phone's copy (a token Kheengz stops taking keeps it for the same person).
- **Home**: Needs you now (orders to confirm open the list), the figures for Today, Week, Month or Year so far in
  the business's days (on the zone Kheengz sends at sign-in, kept for offline starts) against the days before, each opening the orders it counted, and what sold most. Offline it keeps
  the last figures and says when they are from.
- **Orders** (tab with the number to confirm): tabs for each step of the work with their counts (To confirm, To pack,
  Ready to go, On the way, Handed over, Stopped, All), each explained in a sentence; a search (order number, buyer,
  phone); ten at a time, more as you scroll, pull to refresh.
- **An order**: the buyer (tap to call), where to deliver (directions in Google Maps), the items and total, and a
  button for each move the API allows next (Send out asks which rider; Cancel or Came back ask why).
- **Record a sale** (D49; "+ Record" in the Orders bar, "Record a sale" on Home), with or without a network: how it
  came (walk-in, phone call, WhatsApp), what was sold from the shop's products on the phone (search, kinds with price and
  free stock, quantity with − / +, the listed price or the shop's own), the buyer (optional for a walk-in), delivery or
  collection with a fee and where, and how it was paid (a walk-in in cash or Mobile Money; an order also on delivery).
  Saved at once as an order titled "Number when sent", steps can be taken on it offline, and when it reaches Kheengz
  the screen follows it to its real number (`KZ...`). Refused (stock short): "Send again" after counting, or "Remove
  this sale".
- **Products** (tab): All, Low stock, Out of stock, with counts; search; filters (status, category, section, shop) as
  chips to remove; a photo, the price, the stock ("24 pieces in stock") and the status on each row; "Showing 20 of
  312", more as you scroll; **Add product**.
- **A product**, with or without a network: its status (Draft, On sale, Hidden) with **Put on sale** / **Hide**,
  **Delete** for a draft, and **Edit**; About (description, details, sections); its photos (tap: full screen, swipe,
  pinch or double-tap to zoom, **Make cover**, **Remove**) and **Add photo** (take one or choose from the gallery,
  squared, made smaller, a clock until sent, a bar with the percent while it uploads); each option's stock (Available,
  On hand, Reserved, per place when the shop has several, "Low stock" at the reorder level) with **Add stock**
  (a delivery, or a buyer bringing it back), **Count**, **Damaged** and **Move** (between places). A change shows at once
  and reaches Kheengz once, at the time it was made on the phone; one Kheengz refuses puts the figures back, with the
  reason and "Send again". Pull down to refresh.
- **Add or edit a product** (D51), offline too, in three steps: Basics (shop, name, category searched by its path,
  description, sections, collect only), Details (what the category asks), Prices (options like Size, each combination's
  price, was-price, unit, stock tracked, reorder level, bulk prices, SKU, barcode). Mistakes under their boxes, steps
  with one marked red; leaving with changes not saved asks first. A new product is a draft with the phone's id until
  Kheengz has it.
- **More**: who is signed in; **Notifications** (the bell on Home with the unread count; tapping one marks it read
  and opens its order); **Looks**: as the phone, light or dark, kept on the phone; Sign out (warning about steps not
  yet sent); the app's version and server.
- **The app's own dialogs and skeletons**: every question in the app's colours, light and dark, with a title and an X;
  screens loading show grey shapes of what is coming.

## Run it on your phone (Expo Go, no build)

1. Install **Expo Go** from the Play Store (or the App Store). Turn off its automatic updates until this app moves to
   SDK 59 (`../docs/plan-mobile-app.md` §5).
2. Start the API so the phone can reach it (on the same Wi-Fi as the computer), and the queue worker (it sends the
   email codes):
   ```
   cd ../kheengz-laravel
   php artisan serve --host=0.0.0.0 --port=8000
   php artisan queue:work --tries=1 --sleep=1
   ```
   Windows may ask to let PHP through the firewall: allow it. The website's dev server is not needed for the app;
   leave it off to save memory.
3. Tell the app where the API is: copy `.env.example` to `.env` and set your computer's Wi-Fi address
   (`ipconfig`, "IPv4 Address"), for example `EXPO_PUBLIC_API_URL=http://192.168.1.10:8000/api`.
   `.env` is never committed (this repository is public). The address changes when the router gives the computer a
   new one: update `.env` and restart Expo.
4. Start the app and scan the QR code with Expo Go (Android) or the Camera (iPhone), or type
   `exp://<the computer's address>:8081` in Expo Go's "Enter URL":
   ```
   npm install
   npx expo start
   ```
   Changes show on the phone as you save. After changing `.env` or adding a package, stop and start Expo again.

## With the phone on a USB cable

Nothing depends on the computer's Wi-Fi address: set `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000/api` in `.env`, then

```
adb reverse tcp:8081 tcp:8081
adb reverse tcp:8000 tcp:8000
npx expo start --port 8081 --localhost
adb shell am start -a android.intent.action.VIEW -d "exp://127.0.0.1:8081" host.exp.exponent
```

"No internet" without touching the phone's Wi-Fi: `adb reverse --remove tcp:8000`, and the second line again to bring
it back.

## The finished app

Expo Go hides faults (permissions, the opening screen, speed). `scripts/build-android.sh` builds a practice app on this PC,
without Expo's servers, as **Kheengz practice** (`com.kheengz.practice`), beside the real one and signed with Android's
public test key:

```
bash scripts/build-android.sh http://127.0.0.1:8000/api
adb install -r /c/kz/android/app/build/outputs/apk/release/app-release.apk
```

It works in `C:\kz` (Windows refuses long paths), needs Android Studio, its SDK with CMake 4, and about 4 GB of free
memory: close the servers and Chrome first. It ends by reading the app's permissions and refuses one that lost the
microphone or asks for the whole gallery. Before the real one: our own signing key, kept in two places outside every
repository, and the real `android.package`.

## Checks (one at a time: the development PC is small)

```
npx tsc --noEmit
npx eslint src
npx expo export --platform android --output-dir %TEMP%\kheengz-bundle   # proves it bundles; delete the folder after
```

`npm audit` reports 3 moderate findings in `minimatch` inside Expo's own build tools (`@expo/fingerprint`); npm's only
"fix" is going back to Expo SDK 52, so they wait for Expo's own update. None of it ships in the app.

## Layout

| Path | What |
| --- | --- |
| `src/app/_layout.tsx` | The root: the session, the splash screen until the stored session is read, the marketplace `(market)` for everyone, then `Stack.Protected` (signed out: the `(auth)` screens; signed in: `(app)`) |
| `src/app/(market)/` | The marketplace for buyers (D46): tabs Home, Categories, Cart, Orders, Account; search, a category, a shop in its look, a section, a product, checkout with no code (D47), an order, tracking. The app opens here, or on the shop side when that was last used |
| `src/chat/` | Messages (D62), one chat screen for a buyer (`(market)/messages`, `chat`) and for a shop (`(app)/inbox`, `inbox-chat`): `sources.ts` (each side's API), `useChat.ts` (opens with what the phone kept, then asks for what is new), `unsent.ts` (what was written offline, kept and sent in order), `Voice.tsx` (expo-audio) |
| `src/market/` | The marketplace's data: `api.ts` (the public API, a kept copy of every page for offline browsing, `X-Order-Key` / `X-Buyer-Token`), `store.ts` (`market.db`: cart, orders placed here with their keys, the buyer's details, the side last used; never wiped by a shop sign-out), `ui.tsx` (product grid and tiles, shop tile), `OrderView.tsx`, `types.ts` |
| `src/app/(auth)/` | Sign in, Sell on Kheengz, confirm the email, forgot password |
| `src/app/(app)/_layout.tsx` | The signed-in stack: the tabs, and inner pages (an order, notifications) over them, full screen, with Back |
| `src/app/(app)/(tabs)/` | The bottom bar and its screens: Home, Orders (with the count to confirm), Products, More |
| `src/app/(app)/index.tsx` | Home |
| `src/app/(app)/orders/` | The orders list and one order with its moves (its own stack) |
| `src/app/(app)/(tabs)/products.tsx`, `src/app/(app)/products/[id].tsx` | The products list; one product with its photos and stock |
| `src/app/(app)/products/edit.tsx` | Add or edit a product in three steps (D51) |
| `src/app/(app)/unsent.tsx` | What Kheengz did not accept, with its reason (the quiet sync line links here) |
| `src/components/PhotoViewer.tsx`, `src/components/ui/Pending.tsx` | Photos full screen with zoom; the small clock for work not sent yet |
| `src/lib/stock.ts` | Add stock, Count, Damaged, Move: their words, and the change applied to the phone's copy at once |
| `src/app/(app)/more.tsx` | The account, Sign out, the app's version and server |
| `src/components/ui/keyboard.tsx` | `AboveKeyboard` and `useFoot`: every screen or sheet with a box to type in. Never `KeyboardAvoidingView` or the bottom safe area there |
| `src/components/ui/` | The form pieces every screen uses: TextField (label, red border and message, Show / Hide), Button, Notice, ChoiceCards and Checkbox, AuthScaffold, Icon (SF Symbols / Material Symbols) |
| `src/db/local.ts` | The phone's database: orders and products as Kheengz sent them, the outbox of work not yet accepted (moves, sales, stock changes, photos), where each download stopped; wiped when the person signs out or another person signs in, kept when Kheengz stops taking the token (the same person carries on) |
| `src/sync/` | The sync engine (outbox first, then a probe and pages by cursor, ids still in reach), its store and `useLocalRead`, the first-download gate, the sync line |
| `src/lib/ulid.ts` | Ids made on the phone (ULIDs from the phone's secure random source) |
| `src/ctx.tsx` | The session: token and person in secure storage, sign in (`app: "shops"`), finish a sign-in from a code, sign out |
| `src/lib/api.ts` | The API client: `EXPO_PUBLIC_API_URL` + `/v1/...`, Bearer token, the API's own words, `code` and `offline` |
| `src/lib/validation.ts` | The web's form rules and words (phone, email, NIN, passwords, codes) and the API's errors put under their boxes |
| `src/lib/orders.ts`, `period.ts` | The orders tabs and counts; the home's periods in the business's days (`setBusinessTimezone`, from the API's `business_timezone`) |
| `src/lib/types.ts`, `format.ts` | The API's shapes this app reads; money and times as the web app writes them |
| `src/constants/brand.ts` | Kheengz's colours, light and dark, as the phone is set |

## Next

The plan's step 3 goes on with adding and editing a product (`../docs/plan-mobile-app.md` §4); then riders and places,
money, the business and shops. Before a store build:
SQLCipher for the phone's database (a development build).
