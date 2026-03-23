import { Webhook } from 'svix';

const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const CLERK_WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const svix_id = req.headers['svix-id'];
  const svix_timestamp = req.headers['svix-timestamp'];
  const svix_signature = req.headers['svix-signature'];

  if (!svix_id || !svix_timestamp || !svix_signature) {
    return res.status(401).json({ error: 'Missing svix headers' });
  }

  const payload = JSON.stringify(req.body);
  const wh = new Webhook(CLERK_WEBHOOK_SECRET);

  let evt;
  try {
    evt = wh.verify(payload, {
      'svix-id': svix_id,
      'svix-timestamp': svix_timestamp,
      'svix-signature': svix_signature,
    });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  const { type, data } = evt;
  const headers = {
    'Content-Type': 'application/json',
    'apikey': SUPABASE_SERVICE_KEY,
    'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
  };

  if (type === 'user.created' || type === 'user.updated') {
    const email = data.email_addresses?.[0]?.email_address ?? null;
    
    try {
      const supabaseRes = await fetch(`${SUPABASE_URL}/rest/v1/users?on_conflict=clerk_user_id`, {
        method: 'POST',
        headers: { ...headers, 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          clerk_user_id: data.id,
          email,
          updated_at: new Date().toISOString(),
        }),
      });

      if (!supabaseRes.ok) {
         const errorText = await supabaseRes.text();
         console.error('Supabase Insert Error:', errorText);
         return res.status(500).json({ error: 'Database insert failed', details: errorText });
      }
    } catch (error) {
       console.error('Network Error:', error);
       return res.status(500).json({ error: 'Network request to Supabase failed', details: error.message });
    }
  }

  if (type === 'user.deleted') {
    try {
      const supabaseRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?clerk_user_id=eq.${encodeURIComponent(data.id)}`,
        { method: 'DELETE', headers }
      );
      
      if (!supabaseRes.ok) {
         const errorText = await supabaseRes.text();
         console.error('Supabase Delete Error:', errorText);
         return res.status(500).json({ error: 'Database delete failed', details: errorText });
      }
    } catch (error) {
       console.error('Network Error:', error);
       return res.status(500).json({ error: 'Network request to Supabase failed', details: error.message });
    }
  }

  return res.status(200).json({ received: true });
}