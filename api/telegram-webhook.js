import { createClient } from '@supabase/supabase-js';
import { clerkClient } from '@clerk/clerk-sdk-node';

// Your existing Supabase keys
const SB = 'https://mhsbszeeepiqfypeyjs.supabase.co';
// Ensure this is your full Supabase Service Role Key to bypass RLS policies for backend updates
const AK = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'; 
const supabase = createClient(SB, AK);

const tgToken = process.env.TELEGRAM_BOT_TOKEN;

// Helper function to send Telegram messages
async function sendTgMessage(chatId, text) {
  await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [[{ text: "🖥 Open PackPulse", url: "https://packpulse.app" }]]
      }
    })
  });
}

export default async function handler(req, res) {
  // Telegram strictly requires POST requests for webhooks
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  try {
    const { message } = req.body;

    // If it's not a text message, ignore it safely
    if (!message || !message.text) return res.status(200).send('OK');

    const chatId = message.chat.id;
    const text = message.text;

    // Listen for "/start {clerkUserId}" which comes from our frontend button
    if (text.startsWith('/start')) {
      const parts = text.split(' ');
      const clerkId = parts.length > 1 ? parts[1] : null;

      // If they just search the bot and hit start without the app link
      if (!clerkId) {
        await sendTgMessage(chatId, "⚠️ Please link your account by clicking the Telegram button inside the PackPulse app: https://packpulse.app");
        return res.status(200).send('OK');
      }

      // 1. Check user tier from Clerk
      let isPro = false;
      try {
         const user = await clerkClient.users.getUser(clerkId);
         // If they have a plan and it's not free, they are Pro
         isPro = user.publicMetadata?.plan && user.publicMetadata.plan !== 'free';
      } catch (e) {
         console.error("Clerk fetch error:", e);
      }

      // 2. Update EXACTLY your existing 'users' table in Supabase
      // Assuming your primary key column for the user is 'id' or 'clerk_user_id'. Adjust 'id' below if your column is named differently.
      const { error } = await supabase
        .from('users')
        .update({ telegram_chat_id: chatId.toString() })
        .eq('id', clerkId); // Change 'id' to 'clerk_user_id' if that's what your table uses!

      if (error) {
          console.error("Supabase Save Error:", error);
      }

      // 3. Send the Free vs Pro Welcome Message
      const welcomeText = `
🎯 <b>Welcome to PackPulse Sniper!</b>

Your account is successfully linked. We monitor Courtyard.io 24/7 for +EV packs, fresh restocks, and market inefficiencies.

<b>Your Status:</b> ${isPro ? '🟢 PRO' : '⚪️ FREE'}

${isPro 
  ? `✅ <b>Pro Active:</b> You will receive INSTANT alerts the millisecond a pack crosses into high-profit territory. You have the ultimate advantage.` 
  : `⏳ <b>Free Tier:</b> You will receive <i>delayed</i> alerts. By the time you see them, the best packs may already be depleted by Pro users.\n\n⚡ <a href="https://packpulse.app/?upgrade=1">Upgrade to PRO for Instant Alerts</a>`}
      `;

      await sendTgMessage(chatId, welcomeText);
      return res.status(200).send('OK');
    }

    return res.status(200).send('OK');
  } catch (err) {
    console.error("Webhook Error:", err);
    return res.status(500).send('Error');
  }
}
