export default async function handler(req, res) {
  try {
    const r = await fetch(
      'https://mhsbszeeepiqfypyejys.supabase.co/functions/v1/record-odds',
      { 
        method: 'POST', 
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.CRON_SECRET}` 
        } 
      }
    );
    
    if (!r.ok) {
      const errorText = await r.text();
      throw new Error(`Supabase Edge Function failed: ${errorText}`);
    }

    const data = await r.json();
    return res.status(200).json(data);
  } catch (error) {
    console.error("Odds recording failed:", error);
    return res.status(500).json({ error: error.message });
  }
}
