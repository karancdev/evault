const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY'; // Make sure your key is here!

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).end();

  const { subscription, packIds, alertOnEv, alertOnBuyback, evThreshold, alertType, userId } = req.body;

  if (!subscription || !subscription.endpoint || !userId) {
    return res.status(400).json({ error: 'Missing endpoint or userId' });
  }

  const headers = {
    'Content-Type': 'application/json',
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
  };

  // 1. Check how many devices this user already has
  const checkReq = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?user_id=eq.${userId}&select=endpoint,updated_at&order=updated_at.asc`, { headers });
  const existingDevices = await checkReq.json();

  // 2. The Bouncer: If they have 2 or more devices, delete the oldest one
  if (existingDevices && existingDevices.length >= 2) {
    const oldestDevice = existingDevices[0].endpoint;
    await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(oldestDevice)}`, {
      method: 'DELETE',
      headers
    });
  }

  // 3. Save the new device
  const payload = {
    endpoint: subscription.endpoint,
    p256dh: subscription.keys?.p256dh,
    auth: subscription.keys?.auth,
    user_id: userId, // Locks this device to this specific user!
    pack_ids: packIds || [],
    alert_on_ev: alertOnEv ?? true,
    alert_on_buyback: alertOnBuyback ?? true,
    ev_threshold: evThreshold ?? 1.0,
    alert_type: alertType ?? 'all',
    updated_at: new Date().toISOString()
  };

  const response = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?on_conflict=endpoint`, {
    method: 'POST',
    headers: { ...headers, 'Prefer': 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) return res.status(500).json({ error: 'Failed to save device' });

  return res.status(200).json({ success: true, message: 'Device locked and loaded.' });
}
