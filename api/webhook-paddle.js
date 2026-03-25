// api/webhook-paddle.js
// Handles Paddle subscription events
// Fires when user pays, cancels, or subscription renews

const SUPABASE_URL           = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_SERVICE_KEY   = process.env.SUPABASE_SERVICE_ROLE_KEY;
const CLERK_SECRET_KEY       = process.env.CLERK_SECRET_KEY;
const PADDLE_WEBHOOK_SECRET  = process.env.PADDLE_WEBHOOK_SECRET;

import crypto from 'crypto';

function verifyPaddleSignature(rawBody, signatureHeader, secret) {
  // Paddle sends: ts=timestamp;h1=hmac_hash
  const parts = Object.fromEntries(
    signatureHeader.split(';').map(p => p.split('='))
  );
  const ts   = parts['ts'];
  const h1   = parts['h1'];
  if (!ts || !h1) return false;

  const signed = `${ts}:${rawBody}`;
  const hash   = crypto.createHmac('sha256', secret).update(signed).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(h1));
}

async function updateClerkPlan(clerkUserId, plan) {
  await fetch(`https://api.clerk.com/v1/users/${clerkUserId}/metadata`, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${CLERK_SECRET_KEY}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify({ public_metadata: { plan } }),
  });
}

async function updateUser(clerkUserId, updates) {
  const headers = {
    'Content-Type':  'application/json',
    'apikey':        SUPABASE_SERVICE_KEY,
    'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
    'Prefer':        'return=minimal',
  };
  await fetch(
    `${SUPABASE_URL}/rest/v1/users?clerk_user_id=eq.${encodeURIComponent(clerkUserId)}`,
    { method: 'PATCH', headers, body: JSON.stringify(updates) }
  );
}

function determinePlanFromItems(items) {
  if (!items?.length) return 'standard';
  // Match by price or product name
  for (const item of items) {
    const name = (item.price?.name ?? item.product?.name ?? '').toLowerCase();
    if (name.includes('early')) return 'early';
    if (name.includes('growth')) return 'growth';
  }
  return 'standard';
}

export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  // Read raw body for signature verification
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const rawBody = Buffer.concat(chunks).toString('utf8');

  // Verify Paddle webhook signature
  const signatureHeader = req.headers['paddle-signature'] ?? '';
  if (PADDLE_WEBHOOK_SECRET && !verifyPaddleSignature(rawBody, signatureHeader, PADDLE_WEBHOOK_SECRET)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  const payload        = JSON.parse(rawBody);
  const eventType      = payload.event_type;   // e.g. "subscription.created"
  const data           = payload.data ?? {};
  const customData     = data.custom_data ?? {};

  const clerkUserId      = customData.clerk_user_id;
  const subscriptionId   = String(data.id ?? '');
  const customerId       = String(data.customer_id ?? '');
  const currentPeriodEnd = data.current_billing_period?.ends_at
    ? new Date(data.current_billing_period.ends_at).toISOString()
    : null;

  if (!clerkUserId) {
    console.warn('No clerk_user_id in Paddle webhook payload');
    return res.status(200).json({ received: true });
  }

  // subscription.created — new subscriber
  if (eventType === 'subscription.created') {
    const plan = determinePlanFromItems(data.items);
    await updateClerkPlan(clerkUserId, plan);
    await updateUser(clerkUserId, {
      plan,
      paddle_subscription_id: subscriptionId,
      paddle_customer_id:     customerId,
      sub_status:             'active',
      current_period_end:     currentPeriodEnd,
    });
  }

  // subscription.updated — plan change or renewal
  if (eventType === 'subscription.updated') {
    const plan   = determinePlanFromItems(data.items);
    const status = data.status;
    await updateClerkPlan(clerkUserId, status === 'active' ? plan : 'free');
    await updateUser(clerkUserId, {
      plan:                   status === 'active' ? plan : 'free',
      paddle_subscription_id: subscriptionId,
      paddle_customer_id:     customerId,
      sub_status:             status,
      current_period_end:     currentPeriodEnd,
    });
  }

  // subscription.cancelled — user cancelled; keep subscription ID for historical reference
  if (eventType === 'subscription.cancelled') {
    await updateClerkPlan(clerkUserId, 'free');
    await updateUser(clerkUserId, {
      plan:       'free',
      sub_status: 'canceled',
    });
  }

  // subscription.payment_succeeded — successful renewal
  if (eventType === 'subscription.payment_succeeded') {
    await updateUser(clerkUserId, {
      sub_status:         'active',
      current_period_end: currentPeriodEnd,
    });
  }

  // subscription.payment_failed — payment failure
  if (eventType === 'subscription.payment_failed') {
    await updateUser(clerkUserId, { sub_status: 'past_due' });
  }

  return res.status(200).json({ received: true });
}
