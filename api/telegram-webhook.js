import { createClient } from '@supabase/supabase-js';

// Your existing Supabase keys
const SB = 'https://mhsbszeeepiqfypyejys.supabase.co';
const AK = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';

export default async function handler(req, res) {
  // Telegram strictly requires POST requests for webhooks
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  try {
    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    const { message } = req.body;
    
    // If it's not a text message, ignore it safely
    if (!message || !message.text) return res.status(200).send('OK');

    const chatId = message.chat.id;
    const text = message.text.trim();

    // The user will click a link on your dashboard that looks like:
    // https://t.me/YourBotName?start=user_2bXYZ123
    // Telegram secretly converts this to: "/start user_2bXYZ123"
    
    if (text.startsWith('/start ')) {
      const clerkUserId = text.split(' ')[1]; // Grabs their unique Clerk ID from your app

      // 1. Save their Telegram Chat ID to your Supabase users table
      const supabase = createClient(SB, AK);
      const { error } = await supabase
        .from('users')
        .update({ telegram_chat_id: chatId.toString() })
        .eq('clerk_user_id', clerkUserId);

      if (error) throw error;

      // 2. Send them a success message on their phone
      await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: "✅ *PackPulse Account Linked!*\n\nYour sniper is officially online. Make sure you leave notifications ON for this chat. I will alert you the second a pack flips into profit.",
          parse_mode: 'Markdown'
        })
      });
    } else if (text === '/start') {
      // If they just search the bot manually without clicking your dashboard link
      await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: "⚠️ Please link your account through the PackPulse dashboard first!"
        })
      });
    }

    // Always return 200 OK so Telegram knows we received the message
    return res.status(200).send('OK');
  } catch (e) {
    console.error("Webhook Error:", e);
    // Still return 200 so Telegram doesn't keep retrying the broken message
    return res.status(200).send('OK');
  }
}
