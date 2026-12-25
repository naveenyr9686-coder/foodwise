# FoodWise – Project Inspection & Supabase Integration Plan

A technical inspection of the existing FoodWise web application paired with a zero-rebuild integration blueprint to transition from local JSON persistence and custom tokens to Supabase PostgreSQL, Supabase Auth, Supabase Storage, and seeded SQL data.

## User Review & Critical Decisions

> [!IMPORTANT]
> Connecting live Supabase services requires adding your Supabase project keys (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) to the workspace Secrets/environment settings and executing the schema & seed SQL in your Supabase project before runtime verification.

- **Database & Auth Hosting (Confirmed)**: Connect an external Supabase project via environment keys rather than an isolated local database.
- **Image Storage Scope (Confirmed)**: Add Supabase Storage uploads and previews for both **food item photos** (inventory items) and **profile avatars** (user account & sidebar badge).
- **Initial Seed Data (Confirmed)**: Provide an idempotent SQL seed script so new environments immediately include a ready-to-explore demo household pantry, curated Indian & regional charities, and sample rescue history.
- **Zero-Rebuild Guarantee**: All existing FoodWise views, animations, charts, Eco Light / Forest Night themes, collapsible navigation, and Indian Rupee (`₹`) pricing remain intact.

---

## 1. Overview & Core Concept

### Existing Project Technical Inspection

- **Framework & Stack Compatibility**: FoodWise is a modern **React 19 + TypeScript + Vite 8** single-page application styled with **Tailwind CSS v4**, paired with a lightweight **Express (Node/TSX)** backend server on port 3000. Its modular React UI uses **Lucide** icons, **Motion** transitions, **Recharts** interactive visualizations, **HTML5-QRCode** camera scanning, and the official **Google GenAI SDK** on the server. This architecture is 100% compatible with Supabase without rewriting any frontend components.
- **Views, Navigation & Interactive Surfaces**:
  - **Authentication Gate**: Dedicated Login/Register screens with one-click Customer and Admin demo access.
  - **Workspace Shell**: Collapsible desktop sidebar, mobile bottom navigation bar, global real-time search bar, Light/Dark theme toggle, multilingual switcher (`en`, `kn`, `hi`), and read/unread notification dropdown.
  - **Core Pages**: Overview Dashboard (8 live KPI cards, expiry alert ribbon, animated monthly savings & category breakdown charts with timeframe/category filters), Pantry Inventory (CRUD modal, search, storage location & freshness filters, barcode camera/manual lookup, CSV/JSON export, consume/waste/donate actions), Expiry Calendar (monthly timeline grid & urgency grouping), AI Recipe Studio (zero-waste meal suggestions from soon-to-expire ingredients), Surplus Donations (charity directory, pickup scheduling, safety status guard), Profile & Household Settings (dietary preference, household size, waste target, currency/alerts), and Admin Console (charity verification, expiry sweep trigger, audit logs).
- **What Currently Works vs. Transitional Gaps**:
  - **Working End-to-End Today**: Dashboard statistics and Recharts datasets are **not hardcoded**—they are dynamically computed by the Express server from stored pantry and donation records. Barcode lookup hits the real **Open Food Facts API** (with catalog fallback), AI Recipe Studio invokes **Gemini AI** server-side (with deterministic fallback), expiry sweeps generate live notifications, and charity donations enforce food-safety blocks on expired items.
  - **Transitional Gaps Addressed by Supabase**: All application records currently persist to a local flat JSON file, sessions rely on custom PBKDF2 + HMAC-SHA256 bearer tokens, there is no binary media storage for item photos or avatars, and the starter SQL migration lacks newer household profile fields, `image_url`/`avatar_url`, `estimated_value` on donations, `notifications`, `system_runs`, and `INR` currency defaults.

### What It Achieves & Target Audience

- **Target Audience**: Environmentally conscious households tracking groceries, spoilage risk, and Indian Rupee savings, alongside food-rescue charity coordinators and platform administrators.
- **Key Value**: Migrates FoodWise from single-node local persistence to multi-device cloud PostgreSQL with database-enforced Row-Level Security (RLS), production-grade JWT authentication, and cloud-hosted food & avatar imagery while preserving every existing UI interaction.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Authenticated Onboarding**: Users sign up or log in through the existing glassmorphic Auth screen backed by Supabase Auth; first-time signups automatically provision a linked household profile row via database trigger with `INR` defaults. One-click demo buttons authenticate directly into seeded Customer and Admin accounts.
  2. **Pantry Item Photo Flow**: Inside the existing Add/Edit Food Item dialog, users can optionally attach or capture a photo of their grocery item. Selecting a file displays an instant cropped thumbnail preview before uploading to Supabase Storage; inventory rows and expiry cards cleanly render the photo or fall back to a soft category emblem when absent.
  3. **Profile Avatar Flow**: Inside Profile & Household Settings, users can upload or replace a square profile avatar with instant circular preview, updating both the Settings header and the persistent sidebar/header user badge.
  4. **Seamless Data Lifecycle**: Creating, editing, consuming, wasting, or donating food items immediately persists to PostgreSQL, updates live dashboard metrics and Recharts visuals, logs admin audit events, and issues in-app expiry notifications.
- **Visual Identity & Theme (Preserved)**:
  - *Aesthetic Direction*: Calm, organic precision blending frosted glassmorphism with crisp telemetry density.
  - *Color Palette & Mood*: **Eco Light** (warm parchment beige canvas `--background: #F4F1EA` / `#EBE6DA`, forest green primary `#2D5A3D`, soft sage accents `#749B7C`) and **Forest Night** dark theme (`#0F1914` canvas, deep emerald glass surfaces `#17261E`, luminous sage highlights). Semantic amber/crimson reserved strictly for near-expiry and expired alerts.
  - *Typography & Hierarchy*: **Plus Jakarta Sans** for clean editorial hierarchy paired with **JetBrains Mono** (`tabular-nums`) for all `₹` Rupee prices, weights (`kg`), expiry countdowns, and dashboard metrics.
  - *Component Styling & Layout*: Frosted translucent cards, structured whitespace, zero-pill clutter (restrained status badges only), collapsible sidebar, and responsive bottom navigation on mobile viewports.
- **Interactive Feedback & Motion**: Preserved **Motion** page/card reveals, animated numeric counters, interactive chart tooltips, skeleton loading placeholders during Supabase fetches, crisp empty states, and non-blocking inline toast confirmations for uploads and mutations.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Request-Scoped Express API Gateway vs. Direct Client-Only Supabase Calls**
  - *Chosen Approach*: Retain the Express server as an authenticated API gateway using a **request-scoped Supabase client** (`Authorization: Bearer <supabase_jwt>`) for user operations, plus a server-only service-role client solely for admin charity verification, audit logging, and scheduled expiry sweeps.
  - *Why*: Protects `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` on the server, preserves server-side dashboard/telemetry aggregations, enforces food-safety blocks on expired donations before writes occur, proxies Open Food Facts lookups cleanly, and ensures PostgreSQL **Row-Level Security (`auth.uid() = user_id`)** remains enforced on every user query.
  - *Alternatives Considered*: Calling Supabase directly from the React frontend. Passed over because AI recipe generation, Open Food Facts fallback, multi-step donation transactions, and admin verification still require trusted server execution—avoiding a split data-fetching architecture keeps the existing UI service layer clean.

- **Decision 2: Supabase Auth JWT Verification vs. Custom HMAC Sessions**
  - *Chosen Approach*: Replace custom PBKDF2 hashing and HMAC tokens with **Supabase Auth** (`signUp`, `signInWithPassword`, `getUser(token)` on Express middleware).
  - *Why*: Eliminates custom credential management, supports token refresh and standard PostgreSQL `auth.uid()` RLS integration out of the box, and cleanly links `auth.users` to the application `profiles` table.
  - *Alternatives Considered*: Keeping custom password tables in Postgres. Passed over because Supabase Storage and PostgreSQL RLS policies natively rely on Supabase Auth JWT claims (`auth.uid()`).

- **Decision 3: Supabase Storage Buckets with User-Scoped Path Policies**
  - *Chosen Approach*: Provision two storage buckets—`pantry-items` and `avatars`—enforcing folder-level ownership policies (`(storage.foldername(name))[1] = auth.uid()::text`) and file-type/size limits (images up to 5 MB), routed via signed upload URLs or Express multipart upload.
  - *Why*: Prevents one household from overwriting or deleting another user's photos while keeping gallery rendering fast and resilient.
  - *Alternatives Considered*: Storing base64 strings inside PostgreSQL rows. Passed over because binary blobs bloat database tables and slow down inventory list queries.

- **Decision 4: Idempotent Schema Upgrade & SQL Seed Script**
  - *Chosen Approach*: Upgrade the existing initial SQL migration into a complete schema covering `profiles`, `food_items`, `charities`, `donations`, `notifications`, `audit_logs`, and `system_runs` with `INR` defaults, accompanied by an idempotent SQL seed script populating verified charities and a rich demo household pantry.
  - *Why*: Ensures every new Supabase instance boots immediately with realistic Indian Rupee pantry data, ready charities, and admin audit history.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture & Data Flow

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                     React 19 + Tailwind v4 Frontend SPA                    │
│  ┌──────────────┐  ┌──────────────────┐  ┌──────────────┐  ┌────────────┐  │
│  │ Auth Screen  │  │ Dashboard &      │  │ Pantry CRUD  │  │ Settings & │  │
│  │ (Supabase    │  │ Recharts /       │  │ + Photo      │  │ Avatar     │  │
│  │  Session)    │  │ Recipe Studio    │  │ Uploader     │  │ Uploader   │  │
│  └──────┬───────┘  └────────┬─────────┘  └──────┬───────┘  └─────┬──────┘  │
└─────────┼───────────────────┼───────────────────┼────────────────┼─────────┘
          │ Bearer JWT        │ API Requests      │ Multipart /    │ Multipart /
          │                   │ + Bearer JWT      │ Image File     │ Avatar File
          ▼                   ▼                   ▼                ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                     Express Backend Gateway (Port 3000)                    │
│  ┌──────────────────────────┐    ┌──────────────────────────────────────┐  │
│  │ Auth & Role Middleware   │    │ Business Logic & External Proxies    │  │
│  │ supabase.auth.getUser()  │───▶│ • Dashboard KPIs & Monthly Rollups   │  │
│  │ Customer / Admin Guard   │    │ • Donation Food-Safety Guard         │  │
│  └──────────────┬───────────┘    │ • Gemini AI Recipes (Server Key)     │  │
│                 │                │ • Open Food Facts Barcode Proxy      │  │
│                 │                │ • Image Validation & Storage Upload  │  │
│                 ▼                └──────────────────┬───────────────────┘  │
│  ┌──────────────────────────────────────────────────┴───────────────────┐  │
│  │ Request-Scoped Supabase Client (RLS Enforced) + Service Role (Admin) │  │
│  └──────────────┬───────────────────────────────────────┬───────────────┘  │
└─────────────────┼───────────────────────────────────────┼──────────────────┘
                  ▼                                       ▼
┌───────────────────────────────────────┐   ┌────────────────────────────────┐
│   Supabase PostgreSQL + Auth + RLS    │   │   Supabase Storage Buckets     │
│  • auth.users ──▶ profiles (trigger)  │   │  • avatars/{user_id}/...       │
│  • food_items (image_url, INR value)  │   │  • pantry-items/{user_id}/...  │
│  • charities & donations              │   │  • Folder-owner RLS policies   │
│  • notifications, audit_logs, runs    │   └────────────────────────────────┘
└───────────────────────────────────────┘
```

### Data Model, RLS Security & Storage Strategy

- **`profiles`** (1:1 linked to `auth.users.id` via signup trigger): Stores `full_name`, `role` (`customer` | `admin`), `avatar_url`, `household_name`, `household_size`, `dietary_preference`, `default_storage_location`, `weekly_waste_target_kg`, `bio`, `preferred_language` (`en` | `kn` | `hi`), `preferred_currency` (default `INR`), `expiry_alert_days`, `email_alerts_enabled`.
  - *RLS*: Users read/update only their own row (`auth.uid() = id`); role escalation prevented by restricting client/user updates away from `role`.
- **`food_items`**: References `profiles.id` (`user_id`), adds `image_url` alongside `name`, `category`, `quantity`, `unit`, `weight_kg`, `estimated_value` (INR), `expiry_date`, `storage_location`, `barcode`, `status` (`active` | `consumed` | `wasted` | `donated`), `resolved_at`.
  - *RLS*: Strict household isolation (`auth.uid() = user_id`) for `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
- **`charities` & `donations`**: Charities store `name`, `neighborhood`, `address`, coordinates, `accepted_categories`, hours, contacts, and moderation `status` (`pending` | `approved` | `rejected`). Donations reference `user_id`, `charity_id`, `item_id`, plus `estimated_value`, `weight_kg`, `pickup_window`, `notes`, and fulfillment `status`.
  - *RLS*: Public/authenticated users read approved charities; customers manage only their own donations (`auth.uid() = user_id`); admins moderate charities and donation states via service role after JWT + admin role verification.
- **`notifications`, `audit_logs` & `system_runs`**: Persists per-user expiry/donation alerts (`user_id`, `is_read`, `type`, `related_entity_id`), immutable admin audit trail entries, and last expiry-sweep execution metadata.
- **Storage Buckets (`avatars`, `pantry-items`)**: Public read URLs (or signed URLs) for fast UI display paired with authenticated `INSERT`/`UPDATE`/`DELETE` RLS restricted strictly to path prefix `{auth.uid()}/...` and image MIME validation (`image/jpeg`, `image/png`, `image/webp`).

### Interactive Component & State Mapping

- **Auth Screen**: Submits credentials to Supabase Auth -> stores live session token -> triggers `/api/auth/me` profile hydration -> switches seamlessly into Workspace Shell.
- **Pantry Add/Edit Modal & Table**: Validates positive quantities/INR values and optional image file -> uploads image to `pantry-items/{user_id}/{itemId}` -> saves returned URL on `food_items` -> refreshes inventory list, dashboard KPIs, and expiry calendar.
- **Donation Dialog**: Pre-filters active, non-expired items -> Express safety guard verifies `expiry_date >= today` before inserting `donations` and updating `food_items.status = 'donated'` -> creates user notification & audit log.
- **Profile & Household Settings**: Accepts avatar upload + household configuration edits -> uploads avatar to `avatars/{user_id}/avatar` -> updates `profiles` -> updates global header/sidebar user avatar and INR/language preferences immediately.
- **Admin Console**: Verifies `role === 'admin'` on Express middleware -> allows approving/rejecting charities, triggering live expiry notification sweeps across households, and reviewing `audit_logs`.

### Phased Implementation Roadmap

1. **Phase 1 — Database Schema, RLS & Seed SQL**: Finalize production PostgreSQL migration SQL (extending `profiles`, `food_items`, `donations`, `notifications`, `system_runs`, INR defaults, signup trigger, RLS policies, and Storage bucket policies) plus an idempotent SQL seed script.
2. **Phase 2 — Supabase Auth & Express Persistence Layer**: Install Supabase JS SDK and upload middleware; replace flat-file JSON store and custom HMAC auth with Supabase Auth JWT validation and request-scoped PostgreSQL queries while keeping all API response shapes identical for the frontend.
3. **Phase 3 — Photo & Avatar Uploads + Frontend Session Sync**: Wire frontend Supabase Auth session sync, add image upload/preview controls to the Pantry modal, table thumbnails, and Profile Settings avatar widget, and verify end-to-end compilation, lint, and live database round-trips.
