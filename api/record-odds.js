export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    // We are using the EXACT URL and ID from your working browser screenshot
    const packId = "pkmn-pro-pack";
    const pullReq = await fetch(`https://api.courtyard.io/recent-pulls?limit=10&vendingMachineIds=${packId}`, {
        headers: { 
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'Referer': 'https://courtyard.io/',
            'Accept': 'application/json'
        }
    });
    
    if (!pullReq.ok) {
        const errText = await pullReq.text();
        return res.status(pullReq.status).json({ 
            error: "Still blocked or not found", 
            status: pullReq.status,
            raw_response: errText.slice(0, 200) 
        });
    }

    const pullData = await pullReq.json();

    return res.status(200).json({
      message: `🔥 SUCCESS: Captured the last 10 pulls for ${packId} 🔥`,
      raw_data: pullData
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
