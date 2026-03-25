// api/checkout.js — Paddle checkout
const PADDLE_API_KEY = process.env.PADDLE_API_KEY;
// These env vars should contain Paddle Price IDs (e.g. pri_01abc...), not product IDs
const PRICES = {
  early:    process.env.PADDLE_PRICE_EARLY    || process.env.PADDLE_PRODUCT_EARLY,    // $29/mo — first 100
  growth:   process.env.PADDLE_PRICE_GROWTH   || process.env.PADDLE_PRODUCT_GROWTH,   // $49/mo — users 101-200
  standard: process.env.PADDLE_PRICE_STANDARD || process.env.PADDLE_PRODUCT_STANDARD, // $99/mo — open
};
const SUPABASE_URL         = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APP_URL              = process.env.VITE_APP_URL || 'https://evault-kappa.vercel.app';

// Detect sandbox vs live based on API key prefix
const PADDLE_BASE_URL = PADDLE_API_KEY?.startsWith('test_')
  ? 'https://sandbox-api.paddle.com'
  : 'https://api.paddle.com';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).end();

  const { clerkUserId, email } = req.body || {};
  if (!clerkUserId || !email) return res.status(400).json({ error: 'Missing fields' });

  const dbH = { 'Content-Type':'application/json','apikey':SUPABASE_SERVICE_KEY,'Authorization':`Bearer ${SUPABASE_SERVICE_KEY}` };
  const statsRes = await fetch(`${SUPABASE_URL}/rest/v1/founding_stats`, { headers: dbH });
  const stats    = await statsRes.json();
  const earlyLeft  = Number(stats?.[0]?.founding_remaining ?? 0);
  const totalPaid  = Number(stats?.[0]?.total_paid ?? 0);

  const isEarly  = earlyLeft > 0;
  const isGrowth = !isEarly && totalPaid < 200;
  const tier     = isEarly ? 'early' : isGrowth ? 'growth' : 'standard';
  const priceId  = PRICES[tier];
  const price    = isEarly ? 29 : isGrowth ? 49 : 99;

  if (!priceId) return res.status(500).json({ error: `PADDLE_PRICE_${tier.toUpperCase()} not set` });

  // Create a Paddle transaction (checkout session)
  const paddleRes = await fetch(`${PADDLE_BASE_URL}/transactions`, {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${PADDLE_API_KEY}`,
    },
    body: JSON.stringify({
      items: [{ price_id: priceId, quantity: 1 }],
      customer: { email },
      custom_data: { clerk_user_id: clerkUserId },
      checkout: {
        url: `${APP_URL}/?checkout=success`,
      },
    }),
  });

  if (!paddleRes.ok) return res.status(500).json({ error: 'Paddle checkout failed', detail: await paddleRes.text() });
  const d = await paddleRes.json();
  const url = d.data?.checkout?.url;
  if (!url) return res.status(500).json({ error: 'No checkout URL returned' });
  return res.status(200).json({ url, tier, price, earlyLeft });
}
