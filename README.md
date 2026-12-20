# Smartrun — Warehouse & Order Fulfillment Portal

Internal web and Android (Capacitor) operations app for **Smartrun** warehouse staff to receive live orders, verify packing checklists with barcode/SKU scanning, dispatch riders, track deliveries on Google Maps, and manage order history, riders, and inventory.

- **Live Web App:** `https://order.smartrun.in`
- **Android Package ID:** `com.smartrun.hub` (`SmartRun HUB`)

---

## Features

- **Live Order Queue (`To Pack` & `On The Way`)**
  - Real-time order updates via Supabase Postgres Changes + 15-second polling fallback.
  - Strict queue separation: `On The Way` displays **only** orders with an assigned rider who has picked up and is actively in transit.
  - Unified navbar search (`Search order id..`) and minimalist dropdown filters across all order views.
- **Order Details & Tracking**
  - Interactive Google Maps delivery tracking with route rendering (`origin hub → rider → destination`), minimal `+ / −` zoom controls, and locked zoom-out bounds.
  - 4-step horizontal tracking timeline with `Order Date`, `Picked Up`, and `Delivery Date & Time`.
  - Rider details, delivered-style price breakdown, customer contact actions, item checklist tick boxes, camera SKU/barcode scanner, and printable packing slips.
- **Order History (`Delivered` & `Cancelled`)**
  - Date-grouped order rows with search, date/payment/refund filters, and detailed summaries.
- **Role-Based Access Control (RBAC)**
  - Authenticated via Supabase Auth and verified against `public.admin_users` (`warehouse`, `admin`, `super_admin`).
  - Privileged actions (cancelling orders, managing refunds, delivery partners, etc.) are restricted to `admin` and `super_admin`.
- **Notifications & Alerts**
  - Audible continuous alert loop + popup banner on web, Web Push (`public/sw.js`), and native Android FCM background alerts (`smartrun_order_alerts` channel with custom sound).
- **Compliance & Play Store Pages**
  - Public routes for Privacy Policy, Terms of Service, Delete Account & Data Safety, and Refund Policy.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript 5.8, Vite 6, React Router 7 |
| Styling & UI | Tailwind CSS v4, Lucide React, Motion |
| Backend & Realtime | Supabase (`@supabase/supabase-js` v2 — Auth, Postgres, RPC, Realtime) |
| Maps | Google Maps Platform (`@vis.gl/react-google-maps` — Places & Routes APIs) |
| Mobile / Native | Capacitor 8 (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`) |
| Push & Audio | Firebase Cloud Messaging (Android), Capacitor Push & Local Notifications, Web Audio API, Service Worker |
| Hosting | Vercel (SPA rewrites & security headers via `vercel.json`) |
| Testing | Node built-in test runner via `tsx` (`node:test`) |

---

## Project Structure

```text
.
├── android/                           # Capacitor Android project (com.smartrun.hub)
│   └── app/src/main/
│       ├── AndroidManifest.xml        # Permissions, FCM service & default alert channel
│       └── java/com/smartrun/hub/
│           ├── MainActivity.java      # WebView audio unlock, status bar gap & notification channel
│           └── SmartRunFirebaseMessagingService.java  # Background FCM alarm alerts
├── public/
│   ├── audio/smartrun_order_alert.wav # Custom high-priority order alert sound
│   ├── manifest.webmanifest           # PWA manifest
│   ├── robots.txt                     # Search crawler rules
│   ├── sitemap.xml                    # Public pages sitemap
│   └── sw.js                          # Service Worker (push + offline fallback)
├── src/
│   ├── components/                    # Shared UI (OrderTrackingMap, HistoryOrderList, NavbarSearchFilter, modals, layout)
│   ├── context/                       # AuthContext, NotificationContext, ToastContext
│   ├── hooks/                         # useSwipeGesture, useAndroidBackHandler
│   ├── lib/supabaseClient.ts          # Supabase client initialization
│   ├── pages/                         # OrdersListPage, OrderDetailPage, OrderHistoryPage, DeliveryPartnersPage, ProductsStockPage, LoginPage, ProfilePage, SettingsPage, NotificationsPage & policy pages
│   ├── services/                      # orderService, deliveryService, productService
│   ├── utils/                         # orderHelpers (+ unit tests), formatters, adminAuth, audioNotification, pushTokenStore, safeArea, supabaseHelper
│   ├── App.tsx                        # Router & providers
│   ├── main.tsx                       # Entry point, safe area init & SW registration
│   └── types.ts                       # Shared TypeScript interfaces
├── AGENTS.md                          # Architecture & invariants reference for AI assistants
├── capacitor.config.ts                # Capacitor configuration
├── index.html                         # SEO, OpenGraph, Twitter Card, JSON-LD & PWA tags
├── vercel.json                        # Vercel build, SPA rewrites & security headers
└── vite.config.ts                     # Vite config (maps Vercel Supabase env vars safely)
```

---

## Environment Variables

Copy `.env.example` to `.env.local` for local development. **Never commit real keys or `.env` files.**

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

If Supabase is linked directly through Vercel's Marketplace integration, Vercel creates `SUPABASE_URL`, `SUPABASE_ANON_KEY`, or `SUPABASE_PUBLISHABLE_KEY` (and/or `NEXT_PUBLIC_*` variants) without a `VITE_` prefix. `vite.config.ts` automatically maps **only** those allowlisted public client values into `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY` at build time—private server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `POSTGRES_*`) are **never** exposed to browser bundles.

---

## Local Development & Verification

```bash
# Install dependencies
npm install

# Start dev server (http://localhost:3000)
npm run dev

# Type-check
npm run lint

# Run unit tests (23 tests covering search, filters, roles, errors & queue classification)
npm test

# Production build (outputs to dist/)
npm run build
```

---

## Vercel Deployment

1. Import the repository into Vercel (framework preset: **Vite**, output directory: `dist`).
2. `vercel.json` automatically configures:
   - SPA fallback rewrite (`/(.*) -> /index.html`).
   - `no-cache` headers for `/sw.js` and `/manifest.webmanifest`.
   - Immutable caching for `/assets/*`.
   - Security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`).
3. Ensure Supabase environment variables are configured for **Production** (via direct Vercel Supabase integration or manual `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`).
4. Add `VITE_GOOGLE_MAPS_API_KEY` (and optionally `VITE_GOOGLE_MAPS_MAP_ID`) if using the live map view.
5. **Redeploy** after any environment variable change so Vite embeds the updated values into the bundle.

---

## Capacitor & Android Setup (`com.smartrun.hub`)

### Installed Capacitor Packages

- `@capacitor/core` (`^8.5.2`)
- `@capacitor/android` (`^8.5.2`)
- `@capacitor/cli` (`^8.5.2`)
- `@capacitor/app` (`^8.1.1`) — native back button handling (`useAndroidBackHandler`)
- `@capacitor/push-notifications` (`^8.1.2`) — FCM device registration & token sync
- `@capacitor/local-notifications` (`^8.3.1`) — local high-priority order alerts

> **Note:** After pulling updates or adding/updating Capacitor plugins (including `@capacitor/local-notifications`), run `npm run cap:sync` so `android/capacitor.settings.gradle` and `android/app/capacitor.build.gradle` stay in sync with `package.json`.

### Android SDK & Native Configuration

- **SDK Versions (`android/variables.gradle`):** `minSdkVersion = 24`, `compileSdkVersion = 36`, `targetSdkVersion = 36`, Java 21.
- **Permissions (`AndroidManifest.xml`):** `INTERNET`, `ACCESS_NETWORK_STATE`, `CAMERA` (optional feature for SKU barcode scanner), `POST_NOTIFICATIONS`, `VIBRATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`.
- **Notification Channel:** `smartrun_order_alerts` with `IMPORTANCE_HIGH`, DND bypass, vibration pattern, lockscreen visibility, and custom ringtone (`res/raw/smartrun_order_alert`).
- **Custom Native Code:**
  - `MainActivity.java`: Enables WebView audio playback without requiring a user gesture, sets light status bar icons + `--android-status-bar-gap`, and creates the `smartrun_order_alerts` channel.
  - `SmartRunFirebaseMessagingService.java`: Handles background/closed-app FCM order pushes and displays alarm-priority notifications with the custom sound.
- **Firebase Config:** Place your Firebase `google-services.json` in `android/app/google-services.json` (gitignored).

### Capacitor Commands

```bash
# Build web app and sync dist/ + plugins into Android
npm run cap:sync

# Copy web assets only (after npm run build)
npm run cap:copy

# Update native Android plugins only
npm run cap:update

# Open project in Android Studio
npm run cap:open:android

# Inspect Capacitor environment health
npm run cap:doctor
```

### Android Release Build

Current Android version in `android/app/build.gradle`: **`versionCode 4` / `versionName "1.3"`** (with R8 full-mode obfuscation, `shrinkResources true`, `ndk.debugSymbolLevel 'SYMBOL_TABLE'`, and AndroidX `EdgeToEdge`).

1. Ensure `.env.local` exists in the project root with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (and `VITE_GOOGLE_MAPS_API_KEY` if using live maps), or run `vercel env pull .env.local`. Local Android builds do **not** inherit Vercel hosting variables automatically.
2. Build & sync the latest web bundle: `npm run cap:sync` (automatically runs `scripts/check-cap-env.mjs` so missing Supabase variables fail before creating a broken `.aab`).
3. Open Android Studio: `npm run cap:open:android` (ensure **NDK (Side by side)** is installed under **Tools → SDK Manager → SDK Tools** so native debug symbols are bundled automatically into the `.aab`).
4. Generate a signed App Bundle (`.aab`) or APK using your release keystore.
5. **Keep signing keys private:** `smartrun-hub-release-key` and `google-services.json` are excluded in `.gitignore`—keep backups outside version control.

---

## Supabase Backend Contract

### Required Tables

- `public.orders` — uses `placed_at` (not `created_at`) for ordering/timestamps.
- `public.order_items`
- `public.deliveries`
- `public.delivery_partners`
- `public.products`
- `public.admin_users` (`user_id`, `role`: `'warehouse' | 'admin' | 'super_admin'`)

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

### Realtime

Enable Supabase Realtime replication on `public.orders` and `public.deliveries` so queue tabs and live alerts update instantly.

---

## SEO & PWA

- `index.html` includes tailored title/description, OpenGraph tags, Twitter Card tags, dynamic canonical/`og:url` script, and Schema.org `WebApplication` JSON-LD.
- `public/robots.txt` allows public pages while blocking crawling of authenticated operational routes.
- `public/sitemap.xml` indexes public entry and Play Store compliance policy routes.
- `public/manifest.webmanifest` provides installable PWA icons (`192x192`, `512x512`, SVG maskable icons), theme color, and standalone portrait configuration.
