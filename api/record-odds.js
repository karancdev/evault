export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  try {
    // 1. Get the first pack ID
    const listReq = await fetch('https://api.courtyard.io/vending-machines');
    const listData = await listReq.json();
    const packId = listData.vendingMachines[0].id;

    // 2. Test the 3 most likely URLs based on your frontend code
    const urlsToTest = [
      `https://api.courtyard.io/vending-machines/${packId}`, // Plural
      `https://api.courtyard.io/configs/vending-machine/${packId}`, // Configs path
      `https://api.courtyard.io/vending-machine/${packId}/odds` // Direct odds path
    ];

    const results = {};

    for (const url of urlsToTest) {
      const req = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      });
      results[url] = {
        status: req.status,
        response: (await req.text()).slice(0, 100) // First 100 chars
      };
    }

    return res.status(200).json({
      message: "Checking for the correct API spelling...",
      pack_tested: packId,
      results: results
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
