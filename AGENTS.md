# AGENTS.md — AI Context & Architecture Guide

Read this file before modifying **Smartrun** (`com.smartrun.hub`, live web app: `https://order.smartrun.in`). It captures the real architecture, strict invariants, Supabase contract, Capacitor Android setup, and known gotchas.

---

## 1. App Summary

Smartrun is an **internal warehouse & order fulfillment portal** built as a React + Vite SPA wrapped with Capacitor 8 for Android. It uses **Supabase** directly from the browser/WebView (no custom Express backend) for Auth, Postgres CRUD/RPC, and Realtime.

---

## 2. Stack & Key Files

- **Runtime:** React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), React Router 7.
- **Backend:** `@supabase/supabase-js` v2 (`src/lib/supabaseClient.ts`).
- **Maps:** `@vis.gl/react-google-maps` (`src/components/OrderTrackingMap.tsx`).
- **Mobile:** Capacitor 8 (`capacitor.config.ts`, `android/`).
- **Tests:** `node:test` run via `tsx` (`npm test` → `src/utils/orderHelpers.test.ts`).

### Important Source Map

| Path | Responsibility |
| --- | --- |
| `src/App.tsx` | All routes, providers (`AuthProvider`, `ToastProvider`, `NotificationProvider`), `AndroidBackManager`. |
| `src/main.tsx` | `initSafeArea()`, conditional Service Worker registration (disabled in iframes/localhost/dev), wraps app in `AppErrorBoundary`, renders `ConfigErrorScreen` when Supabase env vars are missing. |
| `src/lib/supabaseClient.ts` | Exports `isSupabaseConfigured`, `missingSupabaseEnvVars`, and `supabase` client without throwing at module import time. |
| `vite.config.ts` | Allowlists & maps Vercel-linked `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_*` into `VITE_SUPABASE_*` via `define`. **Never** add `SUPABASE_` to `envPrefix`. |
| `src/context/AuthContext.tsx` | Supabase Auth session management, `checkAdminMembership`, `ALLOWED_GOOGLE_AUTH_ORIGIN = 'https://order.smartrun.in'`. |
| `src/context/NotificationContext.tsx` | Realtime `orders` listener, 60s fallback poll, Web Audio continuous ring loop, Capacitor Push + Local Notifications token registration. |
| `src/utils/orderHelpers.ts` | Pure business rules: `classifyOrderTab`, `isOrderOnTheWay`, `matchesOrderSearchQuery`, `matchesOrderFilter`, `classifyOrderSearch`, `normalizeAdminRole`, `isPrivilegedRole`, `formatErrorMessage`. |
| `src/services/orderService.ts` | `fetchOrdersList`, `fetchOrderByIdWithMeta`, `updateOrderStatus` (RPC), `cancelOrderRPC`, `markRefundCompletedRPC`, `fetchDashboardStats`, `fetchOrderStatusCounts`, CSV export. |
| `src/services/deliveryService.ts` | `fetchDeliveryPartners`, `saveDeliveryPartner`, `fetchAllAssignedDeliveries`, `fetchDeliveryByOrderId`, `assignDeliveryPartner` (RPC), `autoAssignNearestDeliveryPartner`, `verifyDeliveryOtp` (RPC), `updateDeliveryStatus`. |
| `src/services/productService.ts` | `fetchLowStockProducts`, `fetchProductsList`. |
| `src/pages/OrdersListPage.tsx` | Unified `To Pack` / `On The Way` queue with grey navbar, search/filter, realtime on `orders` + `deliveries`, 15s poll. |
| `src/pages/OrderDetailPage.tsx` | Dispatches to `HistoryOrderDetailView` (delivered/cancelled), `ToPackOrderDetailView` (pending/confirmed), or the redesigned active/in-transit detail view (`OrderTrackingMap`, 4-step tracker, rider card, delivered-style summary, order checklist + SKU camera scanner, customer card, solid red Cancel Order button). |
| `src/components/OrderTrackingMap.tsx` | Google Maps Places + Routes tracking map with minimal stacked `+ / −` control pill, orange-red (`#F95738`) markers & solid/dashed route, scooter badge, locked zoom-out & `ResizeObserver` refit. |
| `src/components/NavbarSearchFilter.tsx` | Shared minimalist search bar + borderless blue filter dropdown used across Orders & History pages. |

---

## 3. Route Map (`src/App.tsx`)

- **Public:** `/login`, `/privacy-policy` (`/privacy`), `/terms-of-service` (`/terms`), `/delete-account-policy` (`/delete-account`, `/data-deletion`), `/refund-policy` (`/refund`).
- **Protected (any admin role in `public.admin_users`):**
  - `/` & `/orders` → `OrdersListPage` (`to-pack` tab)
  - `/packing`, `/ready`, `/dispatch`, `/dispatched` (and `/orders/*` aliases) → `OrdersListPage` (`on-the-way` tab)
  - `/history`, `/delivered`, `/cancelled` (and `/orders/*` aliases) → `OrderHistoryPage`
  - `/orders/:id` → `OrderDetailPage`
  - `/products` → `ProductsStockPage`
  - `/profile` → `ProfilePage`
  - `/settings` → `SettingsPage`
  - `/notifications` → `NotificationsPage`
- **Protected (`admin` / `super_admin` only):**
  - `/delivery-partners` → `DeliveryPartnersPage`

---

## 4. Strict Business Logic & Code Invariants (DO NOT BREAK)

1. **`On The Way` classification (`src/utils/orderHelpers.ts`)**
   - `isOrderOnTheWay(order)` MUST return `true` **only** when:
     1. Order & delivery are not cancelled/failed/delivered.
     2. Order status is not pre-pickup (`pending`, `confirmed`, `placed`, `packing`, `in_packing`).
     3. A rider is assigned (`delivery.delivery_partner_id` or `delivery.delivery_partner.id`).
     4. Rider has picked up (`delivery.status` in `in_transit | picked_up | out_for_delivery | near_destination`, OR `delivery.picked_up_at` is set with shipped/dispatched status).
   - Never merge packing, packed, ready, or unassigned orders into `On The Way`.
2. **Supabase `orders` timestamp column**
   - `public.orders` uses **`placed_at`** (`orders.created_at` does **NOT** exist in the live database and returns Postgres `42703`).
3. **Mutations go through RPCs only**
   - Never write directly to `orders.status`—use `accept_order`, `update_order_status`, `cancel_order`, `mark_refund_completed`, `assign_rider`, and `verify_delivery_otp`.
4. **Google Maps compliance & layout (`OrderTrackingMap.tsx`)**
   - Use `@vis.gl/react-google-maps` (alias `Map as GoogleMap`).
   - Always pass `internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}` on `<GoogleMap>`, `Place.searchByText`, and `Route.computeRoutes`.
   - Use `VITE_GOOGLE_MAPS_API_KEY` and optional `VITE_GOOGLE_MAPS_MAP_ID` (fallback `'DEMO_MAP_ID'` required for `AdvancedMarker`).
   - Never use legacy `google.maps.Marker`, `DirectionsService`, `PlacesService`, or `Geocoder`.
   - Do not show quota/platform notices in UI.
   - Keep zoom-out lock (`MAX_MAP_ZOOM = 18`, `ResizeObserver` refit, minimal `+ / −` pill only).
5. **Order Detail responsive layout (`OrderDetailPage.tsx`)**
   - Uses `contents lg:block` wrappers inside `flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)]` so mobile keeps exact `order-1..7` order while desktop renders a gap-free sticky 2-column layout without duplicating JSX.
   - Heading format is **`Order #<UPPERCASE>`** (no `"ID:"` prefix, unboxed `<Package />` icon).
   - Tracking metadata row is 3 columns: `Order Date`, `Picked Up`, `Delivery Date & Time` (with separate `pickedUpDateSource` and `deliveryDateSource` so they never duplicate).
6. **Security rules**
   - Never hardcode API keys, tokens, or demo/mock order arrays in `src/`.
   - Never expose `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, or `POSTGRES_*` in `vite.config.ts` or `VITE_*` vars.
   - Do not commit `android/app/google-services.json`, `.env*` (other than `.env.example`), or `android/app/smartrun-hub-release-key`.
   - Avoid `window.alert` / `window.open`; validate image URLs with `isSafeImageUrl`.

---

## 5. Supabase Database Schema Contract

All columns below have been verified present on the live backend:

- **`orders`:** `id`, `short_id`, `user_id`, `status`, `total_amount`, `subtotal`, `pincode`, `delivery_notes`, `landmark`, `gate_instructions`, `payment_status`, `payment_method`, `placed_at`, `updated_at`, `packed_at`, `shipped_at`, `delivered_at`, `cancelled_at`, `cancel_reason`, `refund_status`, `refunded_at`, `stock_restocked`, `recipient_name`, `recipient_phone`, `address_line1`, `address_line2`, `city`, `state`, `coupon_code`, `admin_notes`.
- **`order_items`:** `id`, `order_id`, `product_id`, `product_name`, `quantity`, `price_at_purchase`, `product_image`, `brand`, `unit`, `sku`, `created_at`.
- **`deliveries`:** `id`, `order_id`, `delivery_partner_id`, `status`, `otp`, `assigned_at`, `picked_up_at`, `delivered_at`, `estimated_delivery_at`, `proof_of_delivery`, `failure_reason`, `failure_action`, `delivery_notes`, `created_at`, `updated_at`.
- **`delivery_partners`:** `id`, `name`, `phone`, `vehicle_type`, `vehicle_number`, `is_active`, `rating`, `avatar_url`, `status`, `current_hub`, `created_at`, `updated_at`.
- **`products`:** `id`, `name`, `brand`, `category`, `subcategory`, `price`, `mrp`, `stock_quantity`, `in_stock`, `image_urls`, `unit`, `rating_avg`.
- **`admin_users`:** `user_id`, `role` (`'warehouse' | 'admin' | 'super_admin'`). Protected by RLS (401 for `anon`).

---

## 6. Capacitor / Android Architecture Notes

- `appId`: `com.smartrun.hub`, `webDir`: `dist`, `androidScheme`: `https`.
- Native Java code:
  - `MainActivity.java`: sets `setMediaPlaybackRequiresUserGesture(false)`, light status bar icons, injects `--android-status-bar-gap` + `.is-android-app`, creates `smartrun_order_alerts` high-priority channel.
  - `SmartRunFirebaseMessagingService.java`: builds background alarm-category notifications with `R.raw.smartrun_order_alert`.
- `AndroidManifest.xml` includes `INTERNET`, `ACCESS_NETWORK_STATE`, `CAMERA` (optional feature), `POST_NOTIFICATIONS`, `VIBRATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`.
- Release builds (`android/app/build.gradle`) enable R8 full mode (`minifyEnabled true`, `shrinkResources true`, `proguard-android-optimize.txt`, `android.enableR8.fullMode=true` in `gradle.properties`) with targeted rules in `android/app/proguard-rules.pro`, raw sound protection in `android/app/src/main/res/raw/keep.xml`, and `ndk.debugSymbolLevel 'SYMBOL_TABLE'` for Google Play native crash/ANR symbolication.
- `MainActivity.java` calls `EdgeToEdge.enable(...)` with `SystemBarStyle.light(TRANSPARENT, TRANSPARENT)` and handles `WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()` via `ViewCompat.setOnApplyWindowInsetsListener` (native left/right/bottom padding + CSS `--android-status-bar-gap` for top inset).
- Run `npm run cap:sync` before Android builds so `@capacitor/local-notifications` is registered in generated Gradle files (`android/capacitor.settings.gradle` & `android/app/capacitor.build.gradle`). `cap:sync` runs `scripts/check-cap-env.mjs` first to verify `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are present in `.env.local` (or shell env) so `.aab` builds cannot silently ship empty config. `cap:sync` runs `scripts/check-cap-env.mjs` first to verify `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are present in `.env.local` (or shell env) so `.aab` builds cannot silently ship empty config.

---

## 7. Known Gotchas

- **Missing env vars fallback:** `src/lib/supabaseClient.ts` exports `isSupabaseConfigured` and `missingSupabaseEnvVars`; `src/main.tsx` renders `ConfigErrorScreen` instead of throwing a blank white page. `AppErrorBoundary` catches runtime render crashes. `vite.config.ts` resolves Vercel's auto-linked `SUPABASE_*` / `NEXT_PUBLIC_SUPABASE_*` public vars automatically.
- **Active queue pagination:** `OrdersListPage` queries `activeOnly: true` (excluding terminal delivered/completed/cancelled/rejected/failed statuses at the database level) in pages of 100 (`Load more orders` button when more exist) so historical orders never hide active ones.
- **Android version & keystore:** `android/app/build.gradle` is at `versionCode 4` / `versionName "1.3"`. `smartrun-hub-release-key` is now explicitly ignored in `.gitignore` and `android/.gitignore`.
- **Build artifacts:** `dist/` and `android/app/src/main/assets/public/` are gitignored compiled outputs.

---

## 8. Verification Commands

Run these after code changes:

```bash
npm run lint     # tsc --noEmit
npm test         # tsx --test src/utils/orderHelpers.test.ts (23 tests)
npm run build    # vite build
```
