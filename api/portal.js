import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL, 
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  try {
    const { clerkUserId } = req.body;
    if (!clerkUserId) return res.status(400).json({ error: "Missing user ID" });

    // 1. Get the user's Paddle info from Supabase
    const { data: user, error } = await supabase
      .from('users')
      .select('ls_subscription_id, ls_customer_id')
      .eq('clerk_user_id', clerkUserId)
      .single();

    if (error || !user) throw new Error("User not found in Supabase");
    
    let customerId = user.ls_customer_id;

    // 🚨 FALLBACK: Because your webhook didn't save customer_id previously, 
    // this code will automatically fetch it from Paddle using the sub_id!
    if (!customerId && user.ls_subscription_id) {
       const subRes = await fetch(`https://api.paddle.com/subscriptions/${user.ls_subscription_id}`, {
           headers: { 'Authorization': `Bearer ${process.env.PADDLE_API_KEY}` }
       });
       if (subRes.ok) {
           const subData = await subRes.json();
           customerId = subData.data.customer_id;
           // Save it to Supabase so we don't have to do this again
           await supabase.from('users').update({ ls_customer_id: customerId }).eq('clerk_user_id', clerkUserId);
       }
    }

    if (!customerId) return res.status(400).json({ error: "No active customer profile found." });

    // 2. Ask Paddle to generate the secure Customer Portal URL
    const portalRes = await fetch(`https://api.paddle.com/customers/${customerId}/portal-sessions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.PADDLE_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        // This forces the portal to open directly to their active subscription
        subscription_ids: user.ls_subscription_id ? [user.ls_subscription_id] : [] 
      })
    });

    if (!portalRes.ok) throw new Error("Failed to generate Paddle portal link");

    const portalData = await portalRes.json();
    
    // Grab the URL Paddle generated
    const url = portalData.data?.urls?.general?.url || portalData.data?.urls?.subscriptions?.[0]?.url;

    return res.status(200).json({ url });
  } catch (e) {
    console.error("Portal Error:", e);
    return res.status(500).json({ error: e.message });
  }
}
