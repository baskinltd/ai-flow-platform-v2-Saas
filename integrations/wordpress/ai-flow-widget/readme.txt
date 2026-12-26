=== AI FLOW Chat & Booking Widget ===
Contributors: enimi25
Tags: ai chat, live chat, lead capture, appointment booking, customer support
Requires at least: 6.3
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Add your free AI FLOW 24/7 talking Dalmatian assistant (Flo) for sales, lead capture, and booking in every world language — no theme edits.

== Description ==

AI FLOW puts **Flo**, an interactive talking Dalmatian AI sales and support assistant, on your WordPress website that answers customer questions in seconds, understands voice and text in **every language in the world**, captures leads automatically, and books appointments against your real opening hours.

**Free Forever Plan Included:**

* **Free Dalmatian ($0/month):** 50 AI replies/month free forever, no credit card required, all world languages, lead capture, and a subtle "Powered by AI FLOW" link inside the widget.
* **Paid Upgrades ($39/month & $99/month):** Up to 12,000 AI replies/month, removes the "Powered by AI FLOW" badge, unlocks Flo's studio neural voice, calendar booking, WhatsApp/Instagram/Facebook Messenger, and the AI content factory.

**Features:**

* **Zero theme edits:** Survives theme switches and updates cleanly.
* **Fast & lightweight:** Loads asynchronously with `defer` in the page footer so it never blocks your site's rendering.
* **Voice & text in all world languages:** Visitors can type or tap the microphone to talk to Flo in any language.
* **Automatic lead capture:** Names, emails, and phone numbers shared in chat are saved directly to your AI FLOW workspace.
* **Real appointment booking:** Offers only real open slots based on your configured business hours and Google Calendar.

**External Service Notice:**

This plugin connects your WordPress site to the AI FLOW platform (default: `https://www.aiflow.today`, configurable under Settings → AI FLOW) to load `widget.js` and power the interactive chat and booking iframe. Visitor chat messages and contact details submitted in the widget are transmitted to your AI FLOW workspace in accordance with the AI FLOW Privacy Policy (`https://www.aiflow.today/privacy`) and Terms of Service (`https://www.aiflow.today/terms`).

== Installation ==

1. Install **AI FLOW Chat & Booking Widget** from **Plugins → Add New** (or upload `ai-flow-wordpress-plugin.zip`).
2. Click **Activate Plugin** — a unique Company ID is generated automatically and **Flo goes live on your site immediately with zero setup**.
3. *(Optional)* Open **Settings → AI FLOW** and click **Connect AI FLOW Account (1 click)** to sync leads, bookings, and Stripe payment links to your dashboard.

== Frequently Asked Questions ==

= Where do I find my Company ID? =

Sign in to your AI FLOW workspace and open either the **Install** page or the **Settings** page. Your workspace Company ID is displayed there.

= Does this plugin modify my WordPress theme? =

No. The widget script is enqueued cleanly via WordPress hooks (`wp_enqueue_scripts`) and loads in the footer with `defer`. You can deactivate or uninstall the plugin at any time with zero leftovers.

= Can I use a custom AI FLOW domain? =

Yes. Under **Settings → AI FLOW**, update the **Platform URL** field to your custom AI FLOW origin (for example `https://aiflow.today`).

= Does it slow down my site? =

No. Only a tiny deferred script is loaded in the footer, and the chat iframe is created on demand only when a visitor clicks the chat button.

== Changelog ==

= 1.1.0 =
* Zero-config activation: automatically generates a unique Company ID upon activation so Flo goes live immediately without manual copy-pasting.
* Added 1-click "Connect AI FLOW Account" button under Settings → AI FLOW to link your workspace automatically.

= 1.0.0 =
* Initial release with Settings → AI FLOW admin configuration, secure sanitization/escaping, and deferred frontend widget loading.
