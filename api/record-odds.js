export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const targetUrl = 'https://api.courtyard.io/index/query/recent-pulls?limit=3&vendingMachineIds=pkmn-pro-pack';
    
    const pullReq = await fetch(targetUrl, {
        headers: { 
            // The Disguise: Copied exactly from your Screenshot 301
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
            'Referer': 'https://courtyard.io/',
            'Accept': 'application/json',
            'Cy-Client-Id': 'f5608a42-4a7c-4a47-b0a4-50ac0578fb7f', // The Golden Ticket
            'Sec-Ch-Ua-Platform': '"Windows"'
        }
    });
    
    if (!pullReq.ok) {
        const errText = await pullReq.text();
        return res.status(pullReq.status).json({ 
            error: "The bouncer still caught us.", 
            status: pullReq.status,
            details: errText.slice(0, 100)
        });
    }

    const pullData = await pullReq.json();

    return res.status(200).json({
      message: "🔥 FIREHOSE UNLOCKED 🔥",
      data: pullData
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
