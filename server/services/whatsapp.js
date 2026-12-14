function formatInr(amount) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

export function normalizeWhatsAppPhone(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0') && /^0[6-9]\d{9}$/.test(digits)) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return '';
}

function getEnvTrim(name) {
  const val = String(process.env[name] || '').trim();
  return val && !val.startsWith('your_') ? val : '';
}

export function getWhatsAppServerProvider() {
  if (getEnvTrim('WHATSAPP_CLOUD_TOKEN') && getEnvTrim('WHATSAPP_PHONE_NUMBER_ID')) {
    return 'meta_cloud';
  }
  if (
    getEnvTrim('TWILIO_ACCOUNT_SID') &&
    getEnvTrim('TWILIO_AUTH_TOKEN') &&
    getEnvTrim('TWILIO_WHATSAPP_FROM')
  ) {
    return 'twilio';
  }
  if (getEnvTrim('CALLMEBOT_API_KEY')) {
    return 'callmebot_env';
  }
  return null;
}

export function getWhatsAppProviderMode(userApiKey = '') {
  const serverProvider = getWhatsAppServerProvider();
  if (serverProvider) return serverProvider;
  if (String(userApiKey || '').trim()) return 'callmebot';
  return null;
}

export function buildWhatsAppAlertText({
  productTitle,
  productUrl,
  comparionUrl,
  targetPrice,
  currentPrice,
  avgPrice90D = 0,
  store = 'Online Store',
}) {
  const detailsUrl = comparionUrl || productUrl || '';
  const dealUrl = productUrl || detailsUrl;
  const diffTarget = targetPrice > 0 ? Number(targetPrice) - Number(currentPrice) : 0;
  const diffAvg = avgPrice90D > 0 ? Number(avgPrice90D) - Number(currentPrice) : 0;

  return [
    `🔥 *Compario Price Drop Alert!*`,
    ``,
    `*${productTitle}* is now *${formatInr(currentPrice)}* on *${store}*`,
    targetPrice > 0
      ? `🎯 Target Price: ${formatInr(targetPrice)}${diffTarget > 0 ? ` (Saved ${formatInr(diffTarget)} extra)` : ''}`
      : '',
    diffAvg > 0 ? `📉 ${formatInr(diffAvg)} below tracked avg (${formatInr(avgPrice90D)})` : '',
    dealUrl ? `🛒 Buy Deal: ${dealUrl}` : '',
    detailsUrl && detailsUrl !== dealUrl ? `📊 Price History: ${detailsUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Dispatch a WhatsApp price-drop notification via Meta Cloud API, Twilio, or CallMeBot.
 * Gracefully simulates without throwing when credentials are not configured.
 */
export async function sendPriceDropWhatsApp({
  phone,
  apiKey = '',
  productTitle,
  productUrl,
  comparionUrl,
  targetPrice,
  currentPrice,
  avgPrice90D = 0,
  store = 'Online Store',
  fetchImpl = globalThis.fetch,
}) {
  const normalizedPhone = normalizeWhatsAppPhone(phone);
  if (!normalizedPhone) {
    return {
      sent: false,
      simulated: true,
      provider: 'none',
      reason: 'No valid WhatsApp number configured',
    };
  }

  const text = buildWhatsAppAlertText({
    productTitle,
    productUrl,
    comparionUrl,
    targetPrice,
    currentPrice,
    avgPrice90D,
    store,
  });
  const waMeUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(text)}`;
  const cleanApiKey = String(apiKey || '').trim() || getEnvTrim('CALLMEBOT_API_KEY');
  const provider = getWhatsAppServerProvider();

  if (provider === 'meta_cloud') {
    const token = getEnvTrim('WHATSAPP_CLOUD_TOKEN');
    const phoneNumberId = getEnvTrim('WHATSAPP_PHONE_NUMBER_ID');
    const res = await fetchImpl(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizedPhone,
        type: 'text',
        text: { preview_url: true, body: text },
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`WhatsApp Cloud API HTTP ${res.status}: ${errText}`);
    }
    return { sent: true, simulated: false, provider: 'meta_cloud', waMeUrl };
  }

  if (provider === 'twilio') {
    const sid = getEnvTrim('TWILIO_ACCOUNT_SID');
    const auth = getEnvTrim('TWILIO_AUTH_TOKEN');
    const from = getEnvTrim('TWILIO_WHATSAPP_FROM');
    const form = new URLSearchParams({
      From: from.startsWith('whatsapp:') ? from : `whatsapp:${from}`,
      To: `whatsapp:+${normalizedPhone}`,
      Body: text,
    });
    const credentials = Buffer.from(`${sid}:${auth}`).toString('base64');
    const res = await fetchImpl(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Twilio WhatsApp HTTP ${res.status}: ${errText}`);
    }
    return { sent: true, simulated: false, provider: 'twilio', waMeUrl };
  }

  if (cleanApiKey) {
    const endpoint = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(normalizedPhone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(cleanApiKey)}`;
    const res = await fetchImpl(endpoint, { method: 'GET' });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`CallMeBot WhatsApp HTTP ${res.status}: ${errText}`);
    }
    return { sent: true, simulated: false, provider: 'callmebot', waMeUrl };
  }

  console.log(
    `💬 [whatsapp:simulated] -> +${normalizedPhone}: ${productTitle} (${formatInr(currentPrice)})`
  );
  return {
    sent: false,
    simulated: true,
    provider: 'simulated',
    text,
    waMeUrl,
  };
}
