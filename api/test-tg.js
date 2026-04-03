export default async function handler(req, res) {
  // Grab the secret token from Vercel
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  
  // PASTE YOUR CHAT ID IN THE QUOTES BELOW
  const chatId = "6060672513"; 

  const message = "🚨 *SYSTEM TEST* 🚨\n\nBro, if you are reading this, the PackPulse Sniper Bot is officially online and ready to hunt.";

  try {
    // Fire the message to Telegram's API
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'Markdown'
      })
    });

    const data = await response.json();

    if (data.ok) {
      return res.status(200).json({ success: true, message: "Check your phone!" });
    } else {
      return res.status(500).json({ error: "Telegram rejected it", details: data });
    }

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
