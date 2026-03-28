export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  const cronSecret = process.env.CRON_SECRET || '';
  if (req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // 1. Get the list to find a pack ID
    const listReq = await fetch('https://api.courtyard.io/vending-machines', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    const listData = await listReq.json();
    const firstPackId = listData.vendingMachines[0].id;

    // 2. Fetch the RAW data for that specific pack
    const packReq = await fetch(`https://api.courtyard.io/vending-machines/${firstPackId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    const rawData = await packReq.json();

    // 3. Dump everything to the screen
    return res.status(200).json({
      message: "X-RAY SUCCESSFUL",
      pack_id: firstPackId,
      full_json_structure: rawData
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
