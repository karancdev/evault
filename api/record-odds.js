export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const packId = "pkmn-pro-pack";
  const query = `?limit=5&vendingMachineIds=${packId}`;
  
  // We will test both the API subdomain and the Main domain's API folder
  const targets = [
    `https://api.courtyard.io/recent-pulls${query}`,
    `https://courtyard.io/api/recent-pulls${query}`
  ];

  const results = [];

  for (const url of targets) {
    try {
      const response = await fetch(url, {
        headers: { 
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'Referer': 'https://courtyard.io/',
            'Accept': 'application/json'
        }
      });
      
      const status = response.status;
      let data = null;
      if (status === 200) data = await response.json();

      results.push({ url, status, data: data ? "SUCCESS: DATA CAPTURED" : "FAILED" });
      if (data) break; // If we find it, stop searching
    } catch (e) {
      results.push({ url, error: e.message });
    }
  }

  return res.status(200).json({
    message: "🔍 PATH FINDER RESULTS",
    results: results
  });
}
