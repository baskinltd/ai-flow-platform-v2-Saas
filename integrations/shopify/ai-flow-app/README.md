# AI FLOW — Shopify Theme App Embed

This directory contains the production-ready Shopify Theme App Extension that lets merchants add the AI FLOW chat and booking widget to any Shopify Online Store 2.0 theme without editing `theme.liquid`.

## Structure

```text
integrations/shopify/ai-flow-app/
├── shopify.app.toml
└── extensions/
    └── ai-flow-embed/
        ├── shopify.extension.toml
        └── blocks/
            └── ai-flow-widget.liquid
```

## Prerequisites

1. A [Shopify Partner account](https://partners.shopify.com/).
2. Node.js 20+ and the [Shopify CLI](https://shopify.dev/docs/api/shopify-cli):
   ```bash
   npm install -g @shopify/cli @shopify/app
   ```

## Step 1: Register the App in Shopify Partner Dashboard

1. Sign in to the **Shopify Partner Dashboard** and click **Apps → Create app → Create app manually**.
2. Name the app **AI FLOW Chat & Booking**.
3. Set the **App URL** to your live AI FLOW URL (default: `https://www.aiflow.today`).
4. Under **Allowed redirection URL(s)**, add `https://www.aiflow.today/install`.

## Step 2: Link and Deploy with Shopify CLI

From this directory (`integrations/shopify/ai-flow-app`):

```bash
shopify app config link
shopify app deploy
```

- `shopify app config link` connects `shopify.app.toml` to the `client_id` of your Partner Dashboard app.
- `shopify app deploy` builds and publishes a new app version containing the `AI FLOW Chat Widget` Theme App Embed extension.

## Step 3: Test in a Development Store

1. In the Partner Dashboard, install the app on a Shopify development store.
2. In the store admin, open **Online Store → Themes → Customize**.
3. Click **App embeds** in the left sidebar.
4. Toggle **AI FLOW Chat Widget** on.
5. Paste your **AI FLOW Company ID** (and verify **AI FLOW Platform URL**), then click **Save**.
6. Open your storefront and confirm the AI FLOW chat button appears in the bottom-right corner and registers as live on `/install`.

## Step 4: Submit to the Shopify App Store

1. Set pricing to **Free plan available** (`Free Dalmatian`: $0/month with 50 AI replies/month & Powered by AI FLOW badge; paid upgrades `$39/mo` Website Agent and `$99/mo` Connected Sales).
2. Complete the App Store listing in the Partner Dashboard (app icon, screenshots showing the Theme App Embed toggle and live interactive Dalmatian Flo chat widget, privacy policy URL `https://www.aiflow.today/privacy`, and support email `baskinltd@yahoo.com`).
3. Confirm that **Theme App Extensions** is used (no Asset API / `theme.liquid` edits) and that no unnecessary API scopes are requested (`scopes = ""`).
4. Verify the extension works on Dawn (Shopify's default reference theme) with zero console errors.
5. Click **Submit app for review** in the Partner Dashboard.
