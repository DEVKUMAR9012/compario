<div align="center">

# Compario

### Know the price. Make the smarter choice.

Compare Indian retailer listings, track observed prices, and get notified when a deal reaches your target.

[![React](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Express](https://img.shields.io/badge/Express-5-111827?logo=express&logoColor=white)](https://expressjs.com/)
[![Mongoose](https://img.shields.io/badge/Mongoose-9-880000?logo=mongoose&logoColor=white)](https://mongoosejs.com/)

<br />

<img src="screenshots/home.png" alt="Compario home screen with product search and price tracking features" width="100%" />

</div>

## Compare with confidence

Compario brings product discovery and price tracking into one place. Search for a product or paste a retailer link, compare available offers, then keep an eye on prices as new checks are recorded.

| Find a deal | Follow price changes | Stay in control |
| --- | --- | --- |
| Search products and compare available Indian store listings side by side. | View recorded price history, store spreads, and qualifying price drops. | Set price alerts, save products to a wishlist, and manage tracked items from your dashboard. |

Other parts of the app include product side-by-side comparison and food basket comparisons across supported delivery platforms.

## Interface previews

These screenshots show the product interface. Listing names and prices visible in the captures are presentation examples and may not match current retailer offers.

<div align="center">
  <h3>Price history</h3>
  <img src="screenshots/price-history.png" alt="Compario price history with best price and store comparison views" width="100%" />
  <br />
  <h3>Compare store listings</h3>
  <img src="screenshots/store-comparison.png" alt="Compario marketplace comparison with prices, savings, availability, and deal links" width="100%" />
</div>

## How the data works

- Shopping search uses Serper.dev when `SERPER_API_KEY` is configured. Available retailer adapters can also look up store pages directly.
- Prices shown are observed listings. A new product starts with its first recorded observation; historical trends and price drops need observations across multiple days.
- The background price monitor checks tracked listings every six hours by default. Configure `PRICE_CHECK_INTERVAL_MINUTES` to change the interval.
- Local development can use the file-backed store when MongoDB is unavailable. A production deployment should use a working MongoDB connection.

## Run locally

### Requirements

- Node.js and npm
- MongoDB for persistent shared storage (offline development can use the JSON fallback)
- A Serper.dev API key for Google Shopping search (optional for launching the app)

### Setup

```bash
git clone https://github.com/DEVKUMAR9012/compario.git
cd compario
npm ci
cp server/.env.example server/.env
```

Open `server/.env` and set `JWT_SECRET` to a private random value. Set `MONGODB_URI` to your local MongoDB or Atlas connection string. Add `SERPER_API_KEY` to enable live shopping search.

Start the API and web app in separate terminals:

```bash
npm run server
```

```bash
npm run dev
```

The web app uses Vite's local development server; the API listens on port `5001` by default. Set `PORT` or `CLIENT_URL` in `server/.env` if your local setup uses different values.

## Configuration

Copy the example file and keep real credentials in `server/.env`. Never commit that file or expose server secrets in frontend code.

| Variable | Needed for | Notes |
| --- | --- | --- |
| `MONGODB_URI` | Persistent product, user, and alert storage | Defaults to local MongoDB at `127.0.0.1:27017/compario`. |
| `JWT_SECRET` | Signing authentication tokens | Replace the example value with a long, private secret. |
| `SERPER_MONITOR_MAX_LOOKUPS` | Optional fallback for blocked price checks | Defaults to `0`. Set a per-cycle search limit between 1 and 50 to opt in. |
| `SERPER_API_KEY` | Live shopping and food platform discovery | Get a key from [Serper.dev](https://serper.dev/). |
| `PORT` | API server | Defaults to `5001`. |
| `CLIENT_URL` | API CORS allowlist | Defaults to `http://localhost:5173`. |
| `GOOGLE_CLIENT_ID` | Google sign-in | Optional; configure an OAuth web client. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Verification email over HTTPS | Set both on Render Free with a verified sender. Signup, OTP login and password resets use this pair when configured. |
| `EMAIL_SERVICE`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS` | Email delivery | Optional; use provider credentials or an app password. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | Telegram price alerts | Optional; create and configure a Telegram bot. |
| `PHONE_REVIEWER_ID`, `WHATSAPP_REVIEW_PHONE` | Manual phone verification | Set the account ID and WhatsApp inbox for one trusted reviewer. |
| `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` or Twilio/CallMeBot settings | WhatsApp alerts | Optional; configure one supported provider. |
| `PRICE_CHECK_INTERVAL_MINUTES` | Background price checks | Defaults to `360` minutes (six hours). |
| `CRON_SECRET` | External price-check scheduler | Optional; protects `POST /api/cron/price-check` via the `x-cron-secret` header. |
| `SERPAPI_KEY`, affiliate IDs | Optional search fallback and affiliate links | Only needed if you enable those integrations. |

Check the server health response at `http://localhost:5001/api/health`. It reports API status, database connectivity, uptime, the last price-check time, and whether Serper is configured.

### Signup, phone verification and alerts

1. Configure the Google web client with your frontend origins, including the Vercel origin. For password signup, set up verification email using the HTTPS or SMTP settings above. Account creation requires a valid emailed code or a verified Google identity.
2. Sign in as the reviewer. Copy **Dashboard → Account ID** into `PHONE_REVIEWER_ID`. Set `WHATSAPP_REVIEW_PHONE` to the receiving WhatsApp number with its country code. The number is visible in the chat link. Use a strong private `JWT_SECRET`. Restart the API after changing backend variables. Use the reviewer ID from the correct database for each environment.
3. A different signed-in user selects **Dashboard → Request verification → Open WhatsApp** and sends the prepared message from their own number. The reviewer checks the actual sender in WhatsApp contact info, pastes that number and the message into **Dashboard → Review WhatsApp requests**, then approves or rejects. Never approve forwarded messages. Requests expire in 24 hours. Users can cancel a request or remove a verified number. Approval verifies a phone on an existing account and does not enable phone login or automated WhatsApp messages.
4. For Telegram, create a bot with **@BotFather**, set its token and username on the server, then restart. Each user opens **Alerts**, starts the linked bot, saves their Telegram chat ID and enables Telegram on their price alert. Use **Send Test Notification** to test configured channels. For sleeping hosts, schedule the protected price-check endpoint above.
5. WhatsApp share buttons open a chat draft. The user chooses the recipient and sends it. Sharing and manual verification need no WhatsApp API keys. Leave automated WhatsApp providers unconfigured for this setup.

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite frontend. |
| `npm run server` | Start the Express API. |
| `npm run build` | Build the frontend for production. |
| `npm run preview` | Preview the production frontend build locally. |
| `npm run lint` | Run Oxlint across the project. |
| `npm run sync:catalog` | Fetch and save live results for configured category searches. |

## Verification

Run `node --test server/tests/*.test.js`, `npx tsc -p tsconfig.app.json --noEmit`, `npx tsc -p tsconfig.node.json --noEmit`, `npm run lint` and `npm run build`. After building, `node scripts/check-bundle.mjs` checks the 400 kB limit for each JavaScript file. CI runs these checks on pushes and pull requests. The extension tests load the shipped content scripts in manifest order against saved HTML in `server/tests/fixtures`.

## Production notes

- Run both builds from the repository root so the API and frontend can import `shared/`. Vercel installs development dependencies to build the static frontend. Render can use `npm ci --omit=dev` and `node server/index.js` with environment variables set on the service.
- With `SERPER_API_KEY` and a positive monitor budget, a blocked scrape can trigger one shopping search per product. The monitor accepts a newer observation only when the offer identity, retailer, variant and price checks pass. Logs record Serper calls, cache hits, coalesced requests and provider-reported credits. Missing credit counts stay unknown.
- The live search endpoint can show a labelled cached result for up to 30 minutes during provider failures. That fallback never updates prices or triggers alerts. In-memory caches disappear on restart.


Deploy the frontend and API with the correct public client origin, a production MongoDB connection, and private server-side credentials. The API applies Helmet security headers and exposes `/api/health` for monitoring. Sleeping hosts can use an external scheduler to call `POST /api/cron/price-check` with the configured `x-cron-secret` header.

---

<div align="center">

Built for more informed shopping in India.

</div>
