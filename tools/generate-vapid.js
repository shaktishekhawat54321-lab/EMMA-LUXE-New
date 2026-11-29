#!/usr/bin/env node
'use strict';
/**
 * Generate a VAPID key pair for Web Push.
 *     npm run vapid
 * Paste the two values into Netlify → Environment variables.
 */

const { generateVAPIDKeys } = require('../netlify/functions/lib/webpush');

const keys = generateVAPIDKeys();

console.log(`
┌──────────────────────────────────────────────────────────────────────┐
│  VAPID keys for Bhumi Track push notifications                       │
└──────────────────────────────────────────────────────────────────────┘

Add these in Netlify → Site configuration → Environment variables,
then redeploy the site.

VAPID_PUBLIC_KEY
${keys.publicKey}

VAPID_PRIVATE_KEY
${keys.privateKey}

VAPID_SUBJECT
mailto:your-email@example.com      (change this to a real address)

⚠  Keep the private key secret. If you ever change these keys, every
   phone has to turn notifications on again.
`);
