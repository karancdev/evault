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

    const eventType = body.event_type;
    const clerkUserId = body.data?.custom_data?.clerkUserId;
    const subId = body.data?.id; // The actual Subscription ID from Paddle!

    if (!clerkUserId) {
        console.log("No Clerk ID found. Skipping.");
        return res.status(200).send('OK');
    }

    // 2. UPGRADE LOGIC (New Subscription or Renewal)
    if (eventType === 'subscription.created' || eventType === 'subscription.updated' || eventType === 'subscription.activated') {
      const subStatus = body.data?.status;

      // Only upgrade if Paddle says their payment is actually active
      if (subStatus === 'active' || subStatus === 'trialing') {
        console.log(`Unlocking Pro for: ${clerkUserId}`);
        
        // UPDATE SUPABASE (Store the subId so Telegram knows they are Pro!)
        const { error: dbError } = await supabase
          .from('users')
          .update({ plan: 'pro', sub_status: 'active', ls_subscription_id: subId })
          .eq('clerk_user_id', clerkUserId);

        if (dbError) throw dbError;

        // UPDATE CLERK (Unlocks the website instantly)
        const clerkRes = await fetch(`https://api.clerk.com/v1/users/${clerkUserId}/metadata`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}`
          },
          body: JSON.stringify({ public_metadata: { plan: 'pro' } })
        });

        if (!clerkRes.ok) console.error("Clerk upgrade failed");
      }
    } 
    
    // 3. DOWNGRADE LOGIC (Canceled or Payment Failed)
    else if (eventType === 'subscription.canceled' || eventType === 'subscription.past_due') {
      console.log(`Downgrading to Free for: ${clerkUserId}`);
      
      // UPDATE SUPABASE (Wipe the subId so Telegram moves them back to Free!)
      const { error: dbError } = await supabase
        .from('users')
        .update({ plan: 'free', sub_status: 'inactive', ls_subscription_id: null })
        .eq('clerk_user_id', clerkUserId);

      if (dbError) throw dbError;

      // UPDATE CLERK (Blurs the website instantly)
      const clerkRes = await fetch(`https://api.clerk.com/v1/users/${clerkUserId}/metadata`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}`
        },
        body: JSON.stringify({ public_metadata: { plan: 'free' } })
      });

      if (!clerkRes.ok) console.error("Clerk downgrade failed");
    }

    return res.status(200).send('OK');
  } catch (err) {
    console.error("Webhook Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
