<p align="center">
  <img src="./docs/smartrun-banner.jpg" alt="SmartRun: Order Management — Warehouse & Delivery Operations" width="100%" />
</p>

# SmartRun: Order Management

Internal web and Android (**Capacitor 8**) operations portal for **SmartRun** warehouse staff to receive live orders, verify packing checklists with barcode/SKU scanning, dispatch delivery riders, track live routes on Google Maps, and manage order history, riders, and stock.

- **Live Web App:** `https://order.smartrun.in`
- **Android Package ID:** `com.smartrun.hub` (`SmartRun: Order Management`)

---

## Features

- **Live Order Queue (`To Pack` & `On The Way`)**
  - Real-time order updates via Supabase Postgres Changes + 15-second polling fallback.
  - Strict queue separation: `On The Way` shows **only** orders with an assigned rider who has picked up and is actively in transit.
  - Unified navbar search (`Search order id..`) and minimalist dropdown filters across order views.
  - Clean, unboxed empty states centered vertically with quick refresh actions.
- **Order Details & Live Delivery Tracking**
  - Interactive Google Maps tracking (`origin hub → rider → destination`) with minimal `+ / −` zoom controls and bounded panning.
  - 4-step horizontal tracking timeline with `Order Date`, `Picked Up`, and `Delivery Date & Time`.
  - Rider info, price breakdown, customer contact actions, packing checklist tick boxes, camera SKU/barcode scanner, and printable packing slips.
- **Order History (`Delivered` & `Cancelled`)**
  - Date-grouped order rows with search, date/payment/refund filters, and full order summaries.
- **Role-Based Access Control & Native Google Sign-In**
  - Authenticated via Supabase Auth and verified against `public.admin_users` (`warehouse`, `admin`, `super_admin`).
  - **Android Native Sign-In:** Uses Google **Credential Manager** bottom-sheet account picker with a one-time SHA-256 nonce (`signInWithIdToken`) and clears cached credential state on sign-out.
  - Automatically falls back to **Chrome Custom Tab** OAuth (`com.smartrun.hub://login-callback`) on unsupported devices or unverified debug builds.
  - Web Google Sign-In is restricted strictly to `https://order.smartrun.in`.
- **High-Priority Order Alerts (Open & Closed App)**
  - Loud continuous alert loop + popup banner on web, Web Push (`public/sw.js`), and Android FCM HTTP v1 pushes routed through the `smartrun_order_alerts_v2` channel (`USAGE_ALARM`, custom bell sound, DND bypass, vibration, lockscreen visibility).
  - Backed by the `supabase/functions/send-order-push` Edge Function, which filters `public.push_tokens` to `public.admin_users` so delivery riders never receive warehouse alarms.
- **Native Android Experience**
  - Single seamless animated launch screen (`AppSplashScreen` + `SplashGate`) with no duplicate static splash.
  - **Google Play In-App Updates** (Flexible flow) via `com.google.android.play:app-update:2.1.0` and `PlayUpdatePrompt.tsx` (bottom sheet, background download progress, `Reload` snackbar, `Installing…` view).
  - Edge-to-edge layout handling with native system-bar insets and refined bottom navigation padding.
- **Compliance & Play Store Pages**
  - Public routes for Privacy Policy, Terms of Service, Delete Account & Data Safety, and Refund Policy.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript 5.8, Vite 6, React Router 7 |
| Styling & UI | Tailwind CSS v4, Lucide React, Motion |
| Backend & Realtime | Supabase (`@supabase/supabase-js` v2 — Auth, Postgres, RPC, Realtime, Edge Functions) |
| Maps | Google Maps Platform (`@vis.gl/react-google-maps` — Places & Routes APIs) |
| Mobile / Native | Capacitor 8 (`core`, `android`, `cli`, `app`, `browser`, `push-notifications`, `local-notifications`) |
| Android Auth & Updates | AndroidX Credential Manager (`1.5.0`), Google ID (`1.1.1`), Google Play App Update (`2.1.0`) |
| Push & Audio | Firebase Cloud Messaging HTTP v1 (Android), Web Audio API, Service Worker |
| Hosting | Vercel (SPA rewrites & security headers via `vercel.json`) |
| Testing | Node built-in test runner via `tsx` (`node:test`) |

---

## Project Structure

```text
.
├── android/                               # Capacitor Android project (com.smartrun.hub)
│   └── app/
│       ├── build.gradle                   # App version, R8 minify, NDK symbols, Play Update & Credential Manager deps
│       ├── proguard-rules.pro             # Keep rules for Capacitor, FCM bridge, Play Updates & Credential Manager
│       └── src/main/
│           ├── AndroidManifest.xml        # Permissions, deep-link filter, FCM service & default v2 alert channel
│           ├── res/                       # Drawables, raw alert sound, styles & icons
│           └── java/com/smartrun/hub/
│               ├── MainActivity.java      # Edge-to-edge, audio unlock, Play Updates & Credential Manager JS bridges
│               └── SmartRunFirebaseMessagingService.java  # Background FCM alarm alerts & Capacitor forwarding
├── docs/
│   └── smartrun-banner.jpg                # README hero banner
├── public/
│   ├── assets/aistudio/truck-logo_7ce24bc3.png  # App brand logo
│   ├── manifest.webmanifest               # PWA manifest
│   ├── robots.txt                         # Search crawler rules
│   ├── sitemap.xml                        # Public pages sitemap
│   └── sw.js                              # Service Worker (push + offline fallback)
├── scripts/
│   └── check-cap-env.mjs                  # Verifies required env vars before Capacitor sync
├── src/
│   ├── components/                        # AdminLayout, BottomNavBar, OrderTrackingMap, PlayUpdatePrompt, AppSplashScreen, PackingSlip, etc.
│   ├── context/                           # AuthContext, NotificationContext, ToastContext
│   ├── hooks/                             # useSwipeGesture, useAndroidBackHandler
│   ├── lib/supabaseClient.ts              # Supabase client initialization
│   ├── pages/                             # OrdersListPage, OrderDetailPage, OrderHistoryPage, DeliveryPartnersPage, ProductsStockPage, LoginPage, ProfilePage, SettingsPage, NotificationsPage & policy pages
│   ├── services/                          # orderService, deliveryService, productService
│   ├── utils/                             # orderHelpers (+ unit tests), formatters, adminAuth, audioNotification, pushTokenStore, safeArea, supabaseHelper
│   ├── App.tsx                            # Router, SplashGate, PlayUpdatePrompt & providers
│   ├── index.css                          # Tailwind CSS v4 theme, safe-area helpers & splash animations
│   ├── main.tsx                           # Entry point & SW registration
│   └── types.ts                           # Shared TypeScript interfaces
├── supabase/
│   └── functions/send-order-push/index.ts # Edge Function: sends high-priority data-only FCM pushes to admin Android devices
├── .env.example                           # Blank environment variable placeholders
├── AGENTS.md                              # Architecture & invariants guide
├── capacitor.config.ts                    # Capacitor configuration
├── index.html                             # SEO, OpenGraph, Twitter Card, JSON-LD & PWA tags
├── vercel.json                            # Vercel build, SPA rewrites & security headers
└── vite.config.ts                         # Vite config (maps allowlisted Vercel Supabase env vars)
```

---

## Environment Variables

Copy `.env.example` to `.env.local` for local development. **Never commit real keys, `.env*` files, signing keystores, or `google-services.json`.**

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_GOOGLE_MAPS_API_KEY=
VITE_GOOGLE_MAPS_MAP_ID=
```

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Your Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Yes | Your Supabase public `anon` / publishable key. |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Google Maps JS API key (Places + Routes enabled) for Order Details tracking map. |
| `VITE_GOOGLE_MAPS_MAP_ID` | Optional | Custom Google Cloud Map Style ID (defaults to `DEMO_MAP_ID` for `AdvancedMarker` support). |

### Vercel Supabase Integration Support

If Supabase is connected through Vercel's Marketplace integration, `vite.config.ts` automatically maps **only** allowlisted public client values (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_*` variants) into `import.meta.env.VITE_SUPABASE_*` at build time. Private server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `POSTGRES_*`) are **never** bundled into frontend code.

---

## Local Development & Verification

```bash
# Install dependencies
npm install

# Start dev server (http://localhost:3000)
npm run dev

# Type-check
npm run lint

# Run unit tests (26 tests across 10 suites)
npm test

# Production build (outputs to dist/)
npm run build
```

### Quick Secret Hygiene Check

Before pushing to GitHub, verify no secrets are hardcoded or tracked:

```bash
# Scan source files for hardcoded keys/tokens
grep -rnIE 'AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|sb_secret_|service_role|BEGIN PRIVATE KEY|eyJhbGciOi' src android/app/src supabase scripts index.html vercel.json vite.config.ts

# Confirm no secret files are tracked by Git
git ls-files | grep -iE '\.env|google-services|firebase|key\.properties|\.jks|\.keystore|secret|credential'
```

---

## Vercel Deployment

1. Import the repository into Vercel (framework preset: **Vite**, output directory: `dist`).
2. `vercel.json` handles SPA fallback rewrites (`/(.*) → /index.html`), `no-cache` headers for `/sw.js` and `/manifest.webmanifest`, immutable caching for `/assets/*`, and baseline security headers.
3. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (and optional Google Maps variables) for **Production**.
4. **Redeploy** after any environment variable change so Vite embeds the updated values.

---

## Capacitor & Android Setup (`com.smartrun.hub`)

### Installed Capacitor Plugins

- `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` (`^8.5.2`)
- `@capacitor/app` (`^8.1.1`) — native back button & OAuth deep-link handling
- `@capacitor/browser` (`^8.0.0`) — Chrome Custom Tab fallback for Google Sign-In
- `@capacitor/push-notifications` (`^8.1.2`) — FCM token registration & foreground event handling
- `@capacitor/local-notifications` (`^8.3.1`) — local high-priority order alerts

### Android Configuration Highlights

- **SDK Targets (`android/variables.gradle`):** `minSdkVersion = 24`, `compileSdkVersion = 36`, `targetSdkVersion = 36`, Java 21.
- **Current Release (`android/app/build.gradle`):** `versionCode 4` / `versionName "1.3"`, R8 minification & resource shrinking enabled, `ndk.debugSymbolLevel 'SYMBOL_TABLE'` for Google Play native debug symbols.
- **Notification Channel:** `smartrun_order_alerts_v2` (`IMPORTANCE_HIGH`, `USAGE_ALARM`, custom sound `@raw/smartrun_order_alert`, DND bypass, vibration, lockscreen visibility). Duplicate Capacitor `MessagingService` is removed via `tools:node="remove"` so `SmartRunFirebaseMessagingService` reliably handles background wakes and forwards events.
- **Native Google Sign-In Setup:**
  1. Add your debug, upload, and Google Play App Signing **SHA-1 fingerprints** in Firebase Console under `com.smartrun.hub`.
  2. Re-download **`google-services.json`** and place it in `android/app/google-services.json` (gitignored). `MainActivity.java` reads `R.string.default_web_client_id` automatically at build time.
  3. Ensure the **Web Client ID** in Supabase (**Authentication → Providers → Google**) matches the `client_type: 3` ID in `google-services.json`.
  4. Add `com.smartrun.hub://login-callback` to Supabase **Authentication → URL Configuration → Redirect URLs** for the Chrome Custom Tab fallback.
- **Google Play In-App Updates:** Uses the Flexible flow (`AppUpdateType.FLEXIBLE`). Update sheets trigger automatically for installs distributed via Google Play **Internal Testing** or **Production** tracks (not sideloaded APKs).

### Android Release Build

```bash
# 1. Make sure .env.local has VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
# 2. Build web bundle and sync into Android (validates env vars first)
npm run cap:sync

# 3. Open in Android Studio (ensure "NDK (Side by side)" is installed in SDK Tools)
npm run cap:open:android
```

Generate a signed App Bundle (`.aab`) or APK using your release keystore. Keep your keystore and `google-services.json` backed up outside version control.

---

## Supabase Backend Contract

### Required Tables

- `public.orders` — uses `placed_at` (not `created_at`) for ordering/timestamps.
- `public.order_items`
- `public.deliveries`
- `public.delivery_partners`
- `public.products`
- `public.admin_users` (`user_id`, `role`: `'warehouse' | 'admin' | 'super_admin'`)
- `public.push_tokens` (`token`, `user_id`, `platform`)

### Required RPC Functions

- `accept_order(p_order_id)`
- `update_order_status(p_order_id, p_new_status)`
- `cancel_order(p_order_id, p_reason)`
- `mark_refund_completed(p_order_id)`
- `get_order_status_counts()`
- `assign_rider(p_order_id, p_partner_id, p_estimated_minutes, p_notes)`
- `verify_delivery_otp(p_delivery_id, p_otp)`
- `register_push_token(p_token, p_platform)`
- `unregister_push_token(p_token)`

### Push Notifications Edge Function (`supabase/functions/send-order-push`)

Deploy with **Verify JWT: Off** (protected by constant-time `x-webhook-secret` verification). Configure these Edge Function secrets in Supabase:

| Secret | Description |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Full JSON credentials for your Firebase service account with FCM access. |
| `ORDER_PUSH_WEBHOOK_SECRET` | Random secret matching the header sent by your `public.orders` `pg_net` insert trigger. |

### Realtime

Enable Supabase Realtime replication on `public.orders` and `public.deliveries` so queue tabs and live alerts update instantaneously.

---

## SEO & PWA

- `index.html` includes tailored title/description, OpenGraph & Twitter Card tags, dynamic canonical/`og:url` metadata, and Schema.org `WebApplication` JSON-LD.
- `public/robots.txt` allows public pages while blocking authenticated operational routes.
- `public/sitemap.xml` indexes public entry and Play Store compliance policy routes.
- `public/manifest.webmanifest` defines installable PWA metadata, theme color, and standalone portrait configuration.
