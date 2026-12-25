# FoodWise – Food Waste Reduction & Expiry Management System

FoodWise is a production-oriented, full-stack web application engineered to help households eliminate food waste, monitor item shelf-life with automated expiry reminders, discover AI-tailored zero-waste rescue recipes, and donate eligible surplus groceries to verified local charities and food banks.

---

## 🌟 Key Features

1. **Secure Authentication & Role-Based Access Control (RBAC)**
   - Salted PBKDF2 password hashing with secure HMAC session tokens.
   - Dual application roles:
     - **Customer**: Manage personal pantry inventory, expiry dates, recipes, donations, personal analytics, and privacy settings.
     - **Administrator**: Summary statistics, charity application approvals/rejections, donation moderation, manual cron triggers, and audit logs.
   - One-click instant demo logins for Customer and Administrator testing.

2. **Customer Dashboard (8 Required Real-Time Metrics)**
   - **Total Food Items** (active pantry inventory).
   - **Expiring Today** (urgent immediate action indicator).
   - **Expiring Soon** (proactive 3-day warning).
   - **Expired Items** (passed recorded shelf-life).
   - **Food Saved** (items consumed or donated before spoilage).
   - **Food Wasted** (items explicitly recorded as discarded).
   - **Money Saved** (measured financial recovery from saved groceries).
   - **Waste Reduction Percentage** (ratio of saved vs discarded food).

3. **Food Inventory CRUD & Barcode Scanning**
   - Full CRUD operations with 11 food categories (Fruits, Vegetables, Dairy, Bakery, Grains, etc.).
   - Camera barcode scanner using HTML5 video stream and Open Food Facts online API lookup.
   - Manual barcode input fallback and custom food item creator.
   - Days remaining countdown with urgency color highlighting.

4. **Expiry Timeline & Calendar**
   - Interactive monthly calendar highlighting days with impending expiries.
   - Timeline list view with quick filters: Today, 3-Day, 7-Day, and Expired.
   - Quick one-click consumption, disposal, and donation triggers.

5. **AI Smart Food Suggestions & Zero-Waste Recipes**
   - Powered by `@google/genai` with model `gemini-3.8-flash`.
   - Prioritizes pantry items nearest to expiry.
   - Generates prep/cook times, step-by-step instructions, and chef waste-reduction tips.
   - Built-in deterministic culinary fallback when offline.

6. **Surplus Food Donation & Charity Matching**
   - Donation lifecycle: Requested → Accepted → Collected → Completed.
   - Strict food safety guard: expired foods cannot be listed for donation.
   - Google Maps Platform discovery with charity profiles, accepted categories, and direction links.

7. **Multilingual Localization**
   - Complete translations in **English (EN)**, **Kannada (ಕನ್ನಡ)**, and **Hindi (हिंदी)**.
   - Locale-aware currency, numbers, and dates.

8. **Audits, Analytics & PDF/CSV Export**
   - Monthly trend charts via Recharts (kilograms of food saved vs wasted).
   - Real-time downloadable CSV inventory export.
   - Printable PDF audit report with household zero-waste scorecard.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS, Recharts, Lucide React, Motion.
- **Backend**: Express.js running with Vite middlewares (`tsx server.ts`).
- **Database**: 
  - Real-time disk persistence with ACID transactions (`data/foodwise.json`).
  - Production Supabase PostgreSQL schema with Row-Level Security (RLS) located in `database/migrations/001_initial_schema.sql`.
- **AI Engine**: `@google/genai` (`gemini-3.8-flash`).
- **Product Lookup**: Open Food Facts public API.

---

## 🚀 Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in necessary keys:
```bash
cp .env.example .env
```

### 3. Start Development Server
```bash
npm run dev
```
The application will launch at `http://localhost:3000`.

### 4. Default Demo Accounts
- **Customer**: `customer@foodwise.org` / `password123`
- **Administrator**: `admin@foodwise.org` / `admin123`
*(Or click "Try Customer Demo" / "Try Admin Demo" on the login screen for instant one-click evaluation)*

---

## 🔒 Security & Data Isolation
- Tokens are verified on every protected API route.
- Customers can only access and modify their own records.
- Administrative endpoints are strictly guarded by `requireAdmin` middleware.
