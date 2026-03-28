export const config = { runtime: 'nodejs' };

const AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const CLIENT_ID = 'f5608a42-4a7c-4a47-b0a4-50ac0578fb7f'; 

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const targetUrl = 'https://api.courtyard.io/index/query/recent-pulls?limit=5';
    
    const pullReq = await fetch(targetUrl, {
      headers: { 
          'User-Agent': AGENT, 
          'Referer': 'https://courtyard.io/', 
          'Accept': 'application/json',
          'Cy-Client-Id': CLIENT_ID, 
          'Sec-Ch-Ua-Platform': '"Windows"'
      }
    });

    const pullData = await pullReq.json();
    const assets = pullData.data?.assets || [];

    // Let's look at the first card and see why the Slug detector is failing
    const testCard = assets[0] || {};
    
    return res.status(200).json({
      success: true,
      total_assets_found: assets.length,
      debug_first_card: {
        title: testCard.title,
        reveal_img: testCard.reveal_state?.sealed_pack_image || "MISSING",
        reveal_anim: testCard.reveal_state?.reveal_animation || "MISSING"
      }
    });

  } catch (err) { return res.status(500).json({ error: err.message }); }
}
