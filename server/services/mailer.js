import nodemailer from 'nodemailer';

export function isEmailConfigured() {
  const user = (process.env.EMAIL_USER || '').trim();
  const pass = (process.env.EMAIL_PASS || '').trim();
  return Boolean(user && pass && !user.startsWith('your_') && !pass.startsWith('your_'));
}

function isResendConfigured() {
  return [process.env.RESEND_API_KEY, process.env.EMAIL_FROM].every(value =>
    Boolean(value?.trim() && !value.trim().startsWith('your_'))
  );
}

export function isOtpEmailConfigured() {
  return isResendConfigured() || isEmailConfigured();
}

// Create reusable transporter
const createTransporter = () => {
  const port = parseInt(process.env.EMAIL_PORT || '587', 10);
  return nodemailer.createTransport({
    service: process.env.EMAIL_SERVICE || 'gmail',
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
};

/**
 * Send OTP email to user
 * @param {string} email - Recipient email
 * @param {string} otp - 6-digit OTP code
 * @param {string} name - Optional user name
 */
export async function sendOTPEmail(email, otp, name = '', purpose = 'login') {
  const action = purpose === 'signup' ? 'create your Compario account'
    : purpose === 'reset' ? 'reset your Compario password' : 'sign in to Compario';

  const mailOptions = {
    from: `"Compario" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: purpose === 'signup' ? 'Verify your email for Compario' : 'Your Compario verification code',
    text: `Use ${otp} to ${action}. This code expires in 10 minutes. Do not share it.`,
    html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#0f1117;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f1117;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="520" cellpadding="0" cellspacing="0" style="background:#1a1d2e;border-radius:16px;overflow:hidden;border:1px solid #2a2d3e;">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#059669,#10b981);padding:32px 40px;text-align:center;">
              <div style="display:inline-flex;align-items:center;gap:10px;">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M7 16V4m0 0L3 8m4-4 4 4"/>
                  <path d="M17 8v12m0 0 4-4m-4 4-4-4"/>
                </svg>
                <span style="color:white;font-size:24px;font-weight:700;letter-spacing:-0.5px;">Compario</span>
              </div>
              <p style="color:rgba(255,255,255,0.7);margin:8px 0 0;font-size:14px;">Smart Price Comparison</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:40px;">
              <h2 style="color:#f1f5f9;margin:0 0 8px;font-size:22px;font-weight:600;">
                ${name ? `Hi ${escapeHtml(name)}! 👋` : 'Verify your email 👋'}
              </h2>
              <p style="color:#94a3b8;margin:0 0 32px;font-size:15px;line-height:1.6;">
                Use the code below to ${action}. This code expires in <strong style="color:#f1f5f9;">10 minutes</strong>.
              </p>

              <!-- OTP Box -->
              <div style="background:#0f1117;border:2px solid #059669;border-radius:12px;padding:28px;text-align:center;margin-bottom:32px;">
                <p style="color:#94a3b8;font-size:12px;text-transform:uppercase;letter-spacing:2px;margin:0 0 12px;">Your One-Time Password</p>
                <div style="letter-spacing:16px;font-size:40px;font-weight:700;color:#059669;font-family:'Courier New',monospace;">${otp}</div>
              </div>

              <p style="color:#64748b;font-size:13px;line-height:1.6;margin:0;">
                🔒 This OTP was requested for <strong style="color:#94a3b8;">${escapeHtml(email)}</strong>. If you didn't request this, you can safely ignore this email.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="border-top:1px solid #2a2d3e;padding:20px 40px;text-align:center;">
              <p style="color:#475569;font-size:12px;margin:0;">© ${new Date().getFullYear()} Compario. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `,
  };

  // Free hosts can block SMTP ports. Keep the HTTPS option scoped to auth email.
  if (isResendConfigured()) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...mailOptions, from: process.env.EMAIL_FROM.trim() }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok || !(await response.json()).id) throw new Error('Verification email rejected');
    return;
  }
  await createTransporter().sendMail(mailOptions);
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

/**
 * Send a price-drop alert email to a user when a tracked product hits their target price.
 */
export async function sendPriceDropAlertEmail({
  to,
  productTitle,
  productUrl,
  comparionUrl,
  comparisonUrl,
  targetPrice,
  currentPrice,
  store,
  image,
}) {
  const detailsUrl = comparionUrl || comparisonUrl || productUrl || '';
  const dealUrl = productUrl || detailsUrl;
  const savings = Math.max(0, Number(targetPrice || 0) - Number(currentPrice || 0));
  const storeName = store || 'Online Store';

  if (!isEmailConfigured()) {
    console.log(
      `🔔 [mailer:simulated] Price drop alert for ${to}: ${productTitle} is now ${formatInr(currentPrice)} on ${storeName} (target: ${formatInr(targetPrice)}, deal: ${dealUrl})`
    );
    return { sent: false, simulated: true };
  }

  const transporter = createTransporter();
  const safeTitle = escapeHtml(productTitle);
  const safeStore = escapeHtml(storeName);
  const safeDealUrl = escapeHtml(dealUrl);
  const safeDetailsUrl = escapeHtml(detailsUrl);
  const safeImage = image && /^https?:\/\//i.test(image) ? escapeHtml(image) : '';

  const textBody = [
    `Price Drop Alert from Compario`,
    ``,
    `${productTitle}`,
    `Current Price: ${formatInr(currentPrice)} on ${storeName}`,
    `Your Target Price: ${formatInr(targetPrice)}`,
    savings > 0 ? `Extra Savings Below Target: ${formatInr(savings)}` : '',
    ``,
    dealUrl ? `View Deal: ${dealUrl}` : '',
    detailsUrl && detailsUrl !== dealUrl ? `Compare History on Compario: ${detailsUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const mailOptions = {
    from: `"Compario Alerts" <${process.env.EMAIL_USER}>`,
    to,
    subject: `📉 Price Drop: ${productTitle} is now ${formatInr(currentPrice)} on ${storeName}`,
    text: textBody,
    html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#f0f4f3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4f3;padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="540" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:#047857;padding:24px 32px;color:#ffffff;">
              <div style="font-size:20px;font-weight:700;letter-spacing:-0.3px;">Compario Price Alert</div>
              <div style="font-size:13px;opacity:0.85;margin-top:4px;">A product you track just hit your target price</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              ${safeImage ? `<div style="text-align:center;margin-bottom:20px;"><img src="${safeImage}" alt="${safeTitle}" style="max-height:160px;max-width:100%;object-fit:contain;" /></div>` : ''}
              <h2 style="margin:0 0 16px;font-size:18px;line-height:1.4;color:#0f172a;">${safeTitle}</h2>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:24px;">
                <tr>
                  <td style="padding:16px;border-right:1px solid #e2e8f0;">
                    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;">Current Price (${safeStore})</div>
                    <div style="font-size:24px;font-weight:700;color:#047857;margin-top:4px;">${formatInr(currentPrice)}</div>
                  </td>
                  <td style="padding:16px;">
                    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;">Your Target Price</div>
                    <div style="font-size:18px;font-weight:600;color:#334155;margin-top:4px;">${formatInr(targetPrice)}</div>
                    ${savings > 0 ? `<div style="font-size:12px;color:#059669;margin-top:2px;">Save ${formatInr(savings)} extra</div>` : ''}
                  </td>
                </tr>
              </table>
              <div style="text-align:center;">
                <a href="${safeDealUrl}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 28px;border-radius:999px;">View Deal on ${safeStore}</a>
                ${safeDetailsUrl && safeDetailsUrl !== safeDealUrl ? `<div style="margin-top:12px;"><a href="${safeDetailsUrl}" style="font-size:13px;color:#047857;text-decoration:underline;">View Price History on Compario</a></div>` : ''}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `,
  };

  const info = await transporter.sendMail(mailOptions);
  console.log(`✉️  Price drop alert sent to ${to} (${productTitle})`);
  return { sent: true, simulated: false, messageId: info?.messageId };
}
