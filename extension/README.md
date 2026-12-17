# Compario Chrome Extension (Manifest V3)

Real **BuyHatke-style** floating price tracker and live Zomato/Swiggy/Magicpin food cart comparator inside your browser tab.

## Features
- **Shopping Sites (`Amazon.in`, `Flipkart`, `Croma`, `Reliance Digital`, `Myntra`, `Ajio`, `Tata Cliq`, `Nykaa`):**
  Reads live product title, price, and URL from the active page, checks cheaper Indian retailers + 90-day average/low via Compario's backend, and lets you open full charts & alerts in one click.
- **Food Delivery Sites (`Zomato`, `Swiggy`, `Magicpin`, `EatSure`):**
  Reads visible menu dishes, restaurant name, and live cart fees (`Delivery`, `Packaging`, `Platform Fee`, `GST`, `Coupons`, `To Pay`), aligns dish names across Zomato & Swiggy, calculates exact rupee savings, and syncs live carts to `/food`.

## Install Locally in Chrome / Edge
1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn ON **Developer mode** (top-right).
3. Click **Load unpacked** and select `C:\Compario\extension`.
4. Click the Compario extension icon to toggle between **Live Cloud (Render)** and **Localhost (:5001)**.
