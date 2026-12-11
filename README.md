# Home Rentals

A rent-collection app for a small rental property. Tenants see their rent, pay by UPI or cash, and raise repair requests. The owner tracks rooms, charges, billing, and activity. Built from the Figma file "WebsiteDesign" (11 frames: 6 tenant, 5 admin).

**Stack:** React + Vite (frontend) · Express (API) · SQLite via better-sqlite3 (storage)

## Project layout

```
home-rentals/
├── index.html              Loads Google Fonts used in the design
├── vite.config.js          React plugin + /api proxy to :3001
├── .env.example            Environment variables (copy to .env)
├── server/
│   ├── index.js            Express routes (auth, tenant, admin)
│   └── db.js               Schema, helpers, first-run seed data
└── src/
    ├── main.jsx · App.jsx  Entry point and routes
    ├── api.js · hooks.js   Fetch wrapper, session storage, formatting, data hook
    ├── styles.css          Design tokens and component styles from Figma
    ├── components/         Icon, headers, bottom nav, status pill, route guard
    └── pages/              One file per Figma frame
        ├── Login.jsx                  1. Login
        ├── InviteActivation.jsx       2. Invite Code Activation
        ├── TenantHome.jsx             3. Tenant Home
        ├── TenantPayment.jsx          4. Tenant Payment
        ├── TenantBills.jsx            5. Tenant Bills
        ├── TenantNotices.jsx          6. Tenant Notices
        ├── AdminDashboard.jsx         7. Admin Dashboard
        ├── AdminRoomDetail.jsx        8. Admin Room Detail
        ├── AdminAddTenant.jsx         9. Admin Add Tenant
        ├── AdminBilling.jsx          10. Admin Billing
        └── AdminActivity.jsx         11. Admin Activity
```

## Run locally

Requirements: Node.js 18.18 or newer.

```bash
cd home-rentals
npm install
cp .env.example .env        # then edit OWNER_PHONE and OWNER_PIN
npm run dev                 # API on http://localhost:3001, app on http://localhost:5173
```

The database is created automatically at `server/data.db` on first run, with sample data that matches the Figma mock (12 rooms, 8 paid, 2 due, 1 overdue, 1 vacant).

**Demo sign-ins (seed data only, change before real use):**
- Tenant (Room 7, Karthik Menon): phone `+91 98450 72310`, PIN `1234`
- Owner: `OWNER_PHONE` / `OWNER_PIN` from `.env`

To reset the sample data, stop the server and delete `server/data.db`.

## Build and run in production

```bash
npm run build               # outputs dist/
npm start                   # serves the API and dist/ on PORT (default 3001)
```

## Deploy to Vercel

Vercel runs the frontend as a static site. The Express API needs a Node host with a persistent disk, because SQLite cannot run on Vercel's serverless functions. Two options:

**Option A (recommended for a small property): one Node host (Render, Railway, Fly.io, or a VPS)**
1. Push the repo to GitHub.
2. Create a web service with build command `npm install && npm run build` and start command `npm start`.
3. Add the variables from `.env.example`, and mount a persistent disk at `server/` (or set `DATABASE_PATH` to a mounted path).
4. Point your domain at it. Vercel is not needed in this setup.

**Option B: Vercel for the frontend, separate API host**
1. Deploy the API from Option A to its own host.
2. Import the repo into Vercel. Build command `npm run build`, output directory `dist`.
3. Add a `vercel.json` rewrite so `/api/*` goes to your API host:
   ```json
   { "rewrites": [{ "source": "/api/:path*", "destination": "https://YOUR-API-HOST/api/:path*" }] }
   ```
4. Note: the signed-in session is stored in the browser and sent as a bearer token, so this works across hosts without cookies.

## Security notes before going live

- Change `OWNER_PIN` and remove the demo tenant PIN (`1234`) from the seed in `server/db.js`.
- Put the app behind HTTPS (Vercel and most Node hosts provide this).
- Tenant PINs are hashed with scrypt. Login locks a phone after 5 wrong PINs.
- Sessions are stored in SQLite and removed when a tenant is suspended or removed.

## Open items from the Figma file

These are marked `TODO: confirm from Figma` in the code:
- **Profile** tab in the tenant nav: the frame does not exist, so the tab is shown but not linked.
- **Notices** tab in the admin nav: no admin notices frame, so it is shown but not linked.
- **Admin sign-in tab**: no separate frame; it uses the same phone + PIN form.
- **Raise a request**: the frame has no submit button. A minimal "Send request" button is included.
- **Photo upload** on repair requests: the file is picked in the UI but not stored yet.
- **Add charge** quick action on the dashboard: the frame does not say which room it targets. It opens the first occupied room.

## Figma assets to replace

The design uses only icon glyphs from the Material Symbols font, which the app loads from Google Fonts. No image files need replacing. If you export custom logos or illustrations later, add them to `public/` and reference them from the page that uses them.
