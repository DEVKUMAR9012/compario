import { timingSafeEqual } from 'node:crypto';
import express from 'express';
import { runPriceCheckCycle } from '../services/priceMonitor.js';

export function createCronRouter({ runCycle = runPriceCheckCycle } = {}) {
  const router = express.Router();

  router.post('/price-check', async (req, res) => {
    const expectedSecret = String(process.env.CRON_SECRET || '').trim();
    if (!expectedSecret) {
      return res.status(503).json({ error: 'Cron price checks are not configured.' });
    }

    const providedSecret = String(req.get('x-cron-secret') || '');
    const expected = Buffer.from(expectedSecret);
    const provided = Buffer.from(providedSecret);
    const authorized =
      provided.length === expected.length && timingSafeEqual(provided, expected);
    if (!authorized) {
      return res.status(401).json({ error: 'Unauthorized.' });
    }

    try {
      const result = await runCycle();
      return res.json({ status: 'ok', result });
    } catch (err) {
      console.error('[cron:price-check]', err);
      return res.status(500).json({ error: 'Price check cycle failed.' });
    }
  });

  return router;
}

export default createCronRouter();
