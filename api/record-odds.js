export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    // USING THE EXACT URL YOU FOUND
    const targetUrl = 'https://api.courtyard.io/index/query/recent-pulls?limit=3&vendingMachineIds=pkmn-pro-pack';
    
    const pullReq = await fetch(targetUrl, {
        headers: { 
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Referer': 'https://courtyard.io/',
            'Accept': 'application/json'
        }
    });
    
    if (!pullReq.ok) {
        return res.status(pullReq.status).json({ error: "Blocked", status: pullReq.status });
    }

    const pullData = await pullReq.json();

    return res.status(200).json({
      message: "🔥 FIREHOSE TAPPED SUCCESSFULLY 🔥",
      data_structure: pullData
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
