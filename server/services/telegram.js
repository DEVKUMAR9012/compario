function formatInr(amount) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

export function getTelegramBotToken() {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  return token && !token.startsWith('your_') ? token : '';
}

export function getTelegramBotUsername() {
  return (process.env.TELEGRAM_BOT_USERNAME || 'ComparioPriceBot').trim().replace(/^@/, '');
}

export function isTelegramConfigured() {
  return Boolean(getTelegramBotToken());
}

/**
 * Send a message via Telegram Bot API if TELEGRAM_BOT_TOKEN is configured.
 */
export async function sendPriceDropTelegram({
  chatId,
  productTitle,
  productUrl,
  comparionUrl,
  targetPrice,
  currentPrice,
  avgPrice90D = 0,
  store = 'Online Store',
  fetchImpl = globalThis.fetch,
}) {
  const cleanChatId = String(chatId || '').trim();
  if (!cleanChatId) {
    return { sent: false, simulated: true, reason: 'No Telegram chat ID configured' };
  }

  const token = getTelegramBotToken();
  const detailsUrl = comparionUrl || productUrl || '';
  const dealUrl = productUrl || detailsUrl;
  const diffTarget = targetPrice > 0 ? Number(targetPrice) - Number(currentPrice) : 0;
  const diffAvg = avgPrice90D > 0 ? Number(avgPrice90D) - Number(currentPrice) : 0;

  const lines = [
    `⚡ *PRICE DROP ALERT!*`,
    ``,
    `*${productTitle}* is now *${formatInr(currentPrice)}* on *${store}*`,
    targetPrice > 0
      ? `🎯 Target Price: ${formatInr(targetPrice)}${diffTarget > 0 ? ` (Below target by ${formatInr(diffTarget)})` : ''}`
      : '',
    diffAvg > 0 ? `📉 Drop: -${formatInr(diffAvg)} vs 90-day avg (${formatInr(avgPrice90D)})` : '',
    `🏪 Store: ${store} • Best Price`,
    dealUrl ? `🔗 Deal: ${dealUrl}` : '',
    detailsUrl && detailsUrl !== dealUrl ? `📊 History: ${detailsUrl}` : '',
  ].filter(Boolean);

  if (!token) {
    console.log(`🤖 [telegram:simulated] -> chat ${cleanChatId}: ${productTitle} (${formatInr(currentPrice)})`);
    return { sent: false, simulated: true, text: lines.join('\n') };
  }

  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: cleanChatId,
      text: lines.join('\n'),
      parse_mode: 'Markdown',
      disable_web_page_preview: false,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Telegram API HTTP ${res.status}: ${errText}`);
  }

  return { sent: true, simulated: false };
}
