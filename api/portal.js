// api/portal.js
// Returns the Paddle customer portal URL for managing subscription

const PADDLE_API_KEY       = process.env.PADDLE_API_KEY;
const SUPABASE_URL         = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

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

  const { clerkUserId } = req.body || {};
  if (!clerkUserId) return res.status(401).json({ error: 'Not authenticated' });

  const headers = {
    'Content-Type': 'application/json',
    'apikey': SUPABASE_SERVICE_KEY,
    'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
  };

  // Get paddle_customer_id from Supabase
  const userRes = await fetch(
    `${SUPABASE_URL}/rest/v1/users?clerk_user_id=eq.${encodeURIComponent(clerkUserId)}&select=paddle_subscription_id,paddle_customer_id`,
    { headers }
  );
  const users = await userRes.json();
  const user  = users?.[0];

  if (!user?.paddle_customer_id && !user?.paddle_subscription_id) {
    return res.status(400).json({ error: 'No active subscription found' });
  }

  // Get customer portal URL from Paddle
  const customerId = user.paddle_customer_id;
  if (!customerId) {
    return res.status(400).json({ error: 'No Paddle customer ID found' });
  }

  const portalRes = await fetch(
    `${PADDLE_BASE_URL}/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${PADDLE_API_KEY}`,
      },
    }
  );

  if (!portalRes.ok) {
    return res.status(500).json({ error: 'Could not create portal session', detail: await portalRes.text() });
  }

  const portalData = await portalRes.json();
  // Paddle portal sessions response: data.urls.general.overview or data.url
  const portalUrl = portalData.data?.urls?.general?.overview ?? portalData.data?.url;

  if (!portalUrl) return res.status(500).json({ error: 'Could not get portal URL' });

  return res.status(200).json({ url: portalUrl });
}
