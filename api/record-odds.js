export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    // Notice I removed the specific pack ID so we can see the global feed of ALL pulls!
    const pullReq = await fetch('https://api.courtyard.io/recent-pulls?limit=5', {
        headers: { 
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'Referer': 'https://courtyard.io/'
        }
    });
    
    if (!pullReq.ok) {
        return res.status(pullReq.status).json({ error: "Courtyard blocked the firehose request." });
    }

    const pullData = await pullReq.json();

    return res.status(200).json({
      message: "🔥 FIREHOSE X-RAY SUCCESSFUL 🔥",
      raw_data: pullData
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
