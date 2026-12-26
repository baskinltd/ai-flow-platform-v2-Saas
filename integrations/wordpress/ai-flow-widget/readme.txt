=== AI FLOW Chat & Booking Widget ===
Contributors: enimi25
Tags: ai chat, live chat, lead capture, appointment booking, customer support
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.0.0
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

1. Download `ai-flow-wordpress-plugin.zip` from your AI FLOW dashboard (`/install`).
2. In your WordPress admin, go to **Plugins → Add New → Upload Plugin**.
3. Choose the downloaded ZIP file, click **Install Now**, and then click **Activate Plugin**.
4. Open **Settings → AI FLOW**.
5. Paste your **Company ID** from your AI FLOW workspace (found on the Install or Settings page).
6. Click **Save Changes** and open your site — the AI FLOW chat button will appear in the bottom-right corner.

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

= 1.0.0 =
* Initial release with Settings → AI FLOW admin configuration, secure sanitization/escaping, and deferred frontend widget loading.
