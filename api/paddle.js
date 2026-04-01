import { createClient } from '@supabase/supabase-js';

// We need raw body parsing to read Paddle's data correctly
export const config = { api: { bodyParser: false } };

const supabase = createClient(
  process.env.SUPABASE_URL, 
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  try {
    // 1. Get the raw data from Paddle
    const chunks = [];
    for await (const chunk of req) { chunks.push(chunk); }
    const body = JSON.parse(Buffer.concat(chunks).toString());

    console.log("Webhook received:", body.event_type);

    // 2. Only act if it's a successful subscription
    if (body.event_type === 'subscription.created' || body.event_type === 'subscription.updated') {
      const clerkUserId = body.data.custom_data?.clerkUserId;

      if (clerkUserId) {
        console.log(`Unlocking Pro for: ${clerkUserId}`);
        
        // UPDATE SUPABASE
        const { error: dbError } = await supabase
          .from('users')
          .update({ plan: 'pro', sub_status: 'active' })
          .eq('clerk_user_id', clerkUserId);

        if (dbError) throw dbError;

        // UPDATE CLERK (So the UI unlocks instantly)
        const clerkRes = await fetch(`https://api.clerk.com/v1/users/${clerkUserId}/metadata`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}`
          },
          body: JSON.stringify({ public_metadata: { plan: 'pro' } })
        });

        if (!clerkRes.ok) console.error("Clerk update failed");
      }
    }

    return res.status(200).send('OK');
  } catch (err) {
    console.error("Webhook Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
