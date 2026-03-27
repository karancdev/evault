// api/cron/record-odds.js
export default async function handler(req, res) {
  const r = await fetch(
    'https://mhsbszeeepiqfypyejys.supabase.co/functions/v1/record-odds',
    { method: 'POST', headers: { 'Content-Type': 'application/json' } }
  );
  const data = await r.json();
  return res.status(200).json(data);
}
