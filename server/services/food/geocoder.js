import axios from 'axios';
import { getCached, geoCache, setCached } from './foodCache.js';
import { normalizeSpace } from './foodParsers.js';

export async function reverseGeocodeCoords(
  lat,
  lng,
  { axiosImpl = axios, timeoutMs = 5000 } = {}
) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return '';
  if (typeof axiosImpl?.get !== 'function') return '';

  const key = `${latNum.toFixed(3)}::${lngNum.toFixed(3)}`;
  const cached = getCached(geoCache, key);
  if (cached !== null) return cached;

  try {
    const res = await axiosImpl.get('https://nominatim.openstreetmap.org/reverse', {
      params: { format: 'jsonv2', lat: latNum, lon: lngNum, zoom: 14, addressdetails: 1 },
      headers: {
        'User-Agent': 'ComparioApp/1.0 (+https://compario-nine.vercel.app)',
        'Accept-Language': 'en-IN,en',
      },
      timeout: timeoutMs,
    });
    const addr = res?.data?.address || {};
    const locality = normalizeSpace(
      addr.suburb ||
      addr.neighbourhood ||
      addr.city_district ||
      addr.quarter ||
      addr.town ||
      ''
    );
    const city = normalizeSpace(addr.city || addr.state_district || addr.state || '');
    const resolved = [locality, city]
      .filter(Boolean)
      .filter((part, idx, arr) => arr.findIndex((p) => p.toLowerCase() === part.toLowerCase()) === idx)
      .join(', ');
    if (resolved) {
      setCached(geoCache, key, resolved);
      return resolved;
    }
  } catch {
    // Fall through to BigDataCloud backup reverse geocoder when using live HTTP client
  }

  if (axiosImpl === axios && process.env.NODE_ENV !== 'test') {
    try {
      const bdcRes = await axiosImpl.get(
        'https://api.bigdatacloud.net/data/reverse-geocode-client',
        {
          params: { latitude: latNum, longitude: lngNum, localityLanguage: 'en' },
          timeout: timeoutMs,
        }
      );
      const bdcLocality = normalizeSpace(bdcRes?.data?.locality || '');
      const bdcCity = normalizeSpace(
        bdcRes?.data?.city || bdcRes?.data?.principalSubdivision || ''
      );
      const resolved = [bdcLocality, bdcCity]
        .filter(Boolean)
        .filter((part, idx, arr) => arr.findIndex((p) => p.toLowerCase() === part.toLowerCase()) === idx)
        .join(', ');
      if (resolved) {
        setCached(geoCache, key, resolved);
        return resolved;
      }
    } catch {
      return '';
    }
  }

  return '';
}

export function coordinates(lat, lng) {
  const numeric = v => (typeof v === 'number' || (typeof v === 'string' && v.trim())) && Number.isFinite(Number(v));
  if (!numeric(lat) || !numeric(lng) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) return null;
  return { lat: Number(lat), lng: Number(lng) };
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  if (!coordinates(lat1, lng1) || !coordinates(lat2, lng2)) return null;
  const values = [lat1, lng1, lat2, lng2].map(Number);
  if (values.some((n) => !Number.isFinite(n))) return null;
  const [aLat, aLng, bLat, bLng] = values;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * sinLng * sinLng;
  const km = 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(km * 10) / 10;
}
