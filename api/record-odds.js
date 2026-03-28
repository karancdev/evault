export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // 1. Fetch Main List (This usually works)
    const listReq = await fetch('https://api.courtyard.io/vending-machines', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    
    if (!listReq.ok) return res.status(200).json({ error: "Main list blocked" });
    
    const listData = await listReq.json();
    const firstPack = listData.vendingMachines?.[0];

    if (!firstPack) return res.status(200).json({ error: "No packs found" });

    // 2. Fetch ONE pack to capture the exact Cloudflare Block message
    const packReq = await fetch(`https://api.courtyard.io/vending-machine/${firstPack.id}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      }
    });

    const status = packReq.status;
    const responseText = await packReq.text(); // Get the raw HTML/JSON

    // 3. Output the exact block reason to your screen
    if (!packReq.ok) {
      return res.status(200).json({
        status: "HARD_BLOCKED",
        http_code: status,
        error_message: responseText.slice(0, 300) // Show the first 300 characters of the block
      });
    }

    return res.status(200).json({
      status: "SUCCESS! WE GOT IN.",
      data_preview: responseText.slice(0, 200)
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
