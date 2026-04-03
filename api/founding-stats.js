import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  // Connect to your Supabase database
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  try {
    // Count how many users in the database do NOT have the 'free' plan
    const { count, error } = await supabase
      .from('users')
      .select('*', { count: 'exact', head: true })
      .neq('plan', 'free');

    if (error) throw error;

    // Calculate the math for the landing page
    const paidUsers = count || 0;
    const totalSpots = 100;
    const spotsLeft = Math.max(0, totalSpots - paidUsers);

    // Send the real data to the frontend
    return res.status(200).json({
      spotsLeft: spotsLeft,
      totalSubscribers: paidUsers,
      currentPrice: 29
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
