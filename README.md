# Compario

Compario compares live product listings from Indian retailers, tracks prices over time, and sends price alerts. Product results come from live retailer search or URLs users choose to track; the app does not ship with a sample product catalog.

## Live data

- Live shopping search uses Serper.dev when `SERPER_API_KEY` is set in `server/.env`.
- Store adapters can also search retailer pages directly when available.
- A tracked product starts with its first observed prices. Price trends and drops are shown after price checks have recorded observations on multiple days.
- The price monitor checks tracked listings every six hours by default.
- `npm run sync:catalog` fetches and saves current results for the configured category searches.

## Run locally

1. Install dependencies with `npm install`.
2. Copy `server/.env.example` to `server/.env` and set your MongoDB URI, a private JWT secret, and a Serper API key for live shopping search.
3. Start the API in one terminal with `npm run server`.
4. Start the web app in another terminal with `npm run dev`.

Google sign-in and email delivery need their corresponding credentials in `server/.env`. Local product tracking can use the development file store when MongoDB is unavailable; production requires a working MongoDB connection.

## Useful commands

- `npm run build` — build the web app
- `npm run lint` — lint project files
- `npm run sync:catalog` — fetch live category listings and store them for browsing
