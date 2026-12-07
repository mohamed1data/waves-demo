# Waves Cafe — standalone Vercel sales demo

ابدأ من **DEPLOY-AR.md**: نشر مشروع جديد منفصل عن لوزة وخطوات العرض من موبايل واحد.

## Included
- Waves Arabic responsive branding, supplied banner/logo, 36 selected products, six product categories, original five menu images, supplied social links and contact details.
- Existing customer cart/customization, table sessions, join codes, private guest orders, cashier acceptance/preparation/settlement, manager dashboard, optional customer contact and loyalty flows.
- Static frontend and build-generated `public/catalog.json`; Node.js Vercel function; shared PostgreSQL state. No SQLite or fake local order-success fallback.
- Independent `waves_` tables, cookies and browser-storage keys; separate secrets and preferably a separate database per venue.

No menu-management functionality was added. Product/price/image CRUD is future work, not a hidden existing feature.

## Deploy
Use Node 22 or 24. Import the whole project into a new Vercel project (Other framework), build `npm run build`, output `public`.

Set `DATABASE_URL`, `SESSION_SECRET` (new random value, at least 32 characters), `CASHIER_PIN` and `MANAGER_PIN` (distinct private values, at least 6 characters). Optional `PUBLIC_URL` sets the stable QR destination. Redeploy after environment changes. Schema is initialized automatically with a small PostgreSQL pool; the database role needs schema/table creation permissions. Preserve provider SSL settings and use pooled connections when available.

Do not commit secrets. `.env.example` contains placeholders only. No deployment to the user's account is claimed.

## Local use
```sh
npm ci
# Copy .env.example to .env and replace all placeholders.
npm run dev
```
Open `http://localhost:3000`, `/cashier`, `/manager.html`, `/setup`. `PORT` can override 3000. Vercel additionally rewrites `/manager` to `/manager.html`.

## Checks
```sh
npm run build
npm test
# Optional integration test, only against a dedicated local PostgreSQL database:
TEST_ALLOW_DATABASE=1 npm test
```

The opt-in integration test refuses non-local database URLs and requires table 6 to have no active session. It deletes its synthetic session/order/participant records. Do not run tests against restaurant production data.

Waves checks completed locally: build and four automated tests passed; browser tests passed for 36 product cards and their image URLs, five menu pages, customer join/order, cashier acceptance/ready/settlement, manager login and mobile width. No browser exceptions in the exercised flow. Test session/order/participant records were removed. These checks are not a cloud deployment or a guarantee of production reliability.

## Content and limits
Selected prices were transcribed from supplied menu images; the tiny breakfast image was not reliably transcribed. Some supplied product photos are reused for related products; the berry smoothie photo is AI-generated. Social URLs were supplied by the user, not independently verified. Loyalty copy uses a tea reward after three qualifying paid sessions; that is a proposed demo policy, not a confirmed Waves offer.

No real electronic payments, POS integration, OTP, verified phone accounts, stock control, comprehensive staff roles, tax accounting, production monitoring or backup policy. Browser cookies identify guests; clearing/changing browsers loses identity. Table codes do not prove physical presence. Polling is approximately every three seconds while visible and consumes quotas. Manager and cashier PINs are demonstration access controls, not full business IAM.

Inherited functionality remains intentionally unchanged apart from branding/menu/data namespace. Known reviewed limitations include manager logout absence, creation-time report semantics, gift-count wording and browser-identity/optional-profile edge cases. No new functional fixes were requested in this build. Latest-history lists are not a complete accounting archive. Agree privacy/retention, loyalty, access control, backup, rate limiting, accounting and operating requirements before commercial use. Shared database infrastructure still shares limits and outage risk even with independent tables.
