import { NextResponse } from "next/server";

/**
 * Served to any customer website (WordPress, Shopify, Wix, Webflow, Tilda, HTML).
 * Renders the interactive animated Dalmatian mascot (Flo) above a floating chat
 * launcher button and opens the multilingual voice + chat iframe on demand.
 */
const SOURCE = String.raw`
(function () {
  if (window.__aiFlowWidgetLoaded) return;
  var tag =
    document.currentScript ||
    document.querySelector('script[data-company-id][src*="widget.js"]') ||
    document.querySelector('script[src*="widget.js"]');
  if (!tag) return;
  var company = (tag.getAttribute("data-company-id") || "").trim();
  if (!company) {
    var slug = (location.hostname || "site")
      .toLowerCase()
      .replace(/^www\./, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "site";
    company = "site-" + slug;
  }
  var siteName = (tag.getAttribute("data-site-name") || "").trim().slice(0, 60);
  window.__aiFlowWidgetLoaded = true;

  var origin = new URL(tag.src, location.href).origin;
  var side = (tag.getAttribute("data-position") || "right").toLowerCase() === "left" ? "left" : "right";
  var otherSide = side === "left" ? "right" : "left";

  // Report live installation so /install turns green automatically
  fetch(origin + "/api/widget/ping", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ companyId: company, host: location.host })
  }).catch(function () {});

  function mount() {
    if (document.getElementById("aiflow-flo-root")) return;

    var style = document.createElement("style");
    style.id = "aiflow-flo-style";
    style.textContent = [
      "@keyframes aiflowBob{0%,100%{transform:translateY(0) rotate(0deg)}50%{transform:translateY(-4px) rotate(-1deg)}}",
      "@keyframes aiflowPop{from{opacity:0;transform:translateY(10px) scale(.95)}to{opacity:1;transform:none}}",
      "#aiflow-flo-root{position:fixed;" + side + ":20px;bottom:20px;z-index:2147483000;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;}",
      "#aiflow-flo-mascot{position:absolute;" + side + ":-6px;bottom:52px;width:78px;height:108px;cursor:pointer;border:0;padding:0;background:transparent;filter:drop-shadow(0 12px 22px rgba(0,0,0,.38));animation:aiflowBob 3.2s ease-in-out infinite;transition:transform .2s ease,opacity .2s ease;}",
      "#aiflow-flo-mascot:hover{transform:translateY(-7px) rotate(-3deg) scale(1.05);}",
      "#aiflow-flo-mascot img{width:100%;height:100%;object-fit:contain;object-position:bottom center;display:block;pointer-events:none;user-select:none;}",
      "#aiflow-flo-root[data-open='1'] #aiflow-flo-mascot{opacity:0;pointer-events:none;transform:scale(.85);}",
      "#aiflow-flo-btn{width:58px;height:58px;border:0;border-radius:999px;background:linear-gradient(103deg,#c3f53c 4%,#3ecfb2 96%);color:#06140f;display:grid;place-items:center;cursor:pointer;box-shadow:0 14px 34px rgba(0,0,0,.32);transition:transform .18s ease,box-shadow .18s ease;}",
      "#aiflow-flo-btn:hover{transform:translateY(-2px) scale(1.05);box-shadow:0 18px 40px rgba(0,0,0,.38);}",
      "#aiflow-flo-teaser{position:absolute;" + side + ":82px;bottom:6px;max-width:220px;padding:10px 14px;border-radius:14px;background:#0e1b18;color:#eef6f3;border:1px solid rgba(255,255,255,.14);font-size:13px;line-height:1.4;text-align:left;cursor:pointer;box-shadow:0 14px 34px rgba(0,0,0,.38);animation:aiflowPop .28s ease both;white-space:normal;}",
      "#aiflow-flo-frame{position:fixed;" + side + ":20px;" + otherSide + ":auto;bottom:88px;z-index:2147483000;width:min(390px,calc(100vw - 24px));height:min(580px,calc(100dvh - 116px));border:1px solid rgba(255,255,255,.12);border-radius:18px;box-shadow:0 24px 64px rgba(0,0,0,.45);background:#0b1613;display:none;animation:aiflowPop .24s ease both;}",
      "@media(max-width:560px){#aiflow-flo-root{" + side + ":12px;bottom:12px;}#aiflow-flo-frame{" + side + ":12px;bottom:78px;width:calc(100vw - 24px);height:min(540px,calc(100dvh - 100px));}#aiflow-flo-mascot{width:64px;height:90px;bottom:48px;}#aiflow-flo-teaser{" + side + ":72px;max-width:190px;font-size:12.5px;}}"
    ].join("");
    document.head.appendChild(style);

    var root = document.createElement("div");
    root.id = "aiflow-flo-root";
    root.setAttribute("data-open", "0");

    var open = false;
    var frame = null;
    var teaser = null;

    var mascot = document.createElement("button");
    mascot.id = "aiflow-flo-mascot";
    mascot.type = "button";
    mascot.setAttribute("aria-label", "Chat with Flo");
    var img = document.createElement("img");
    img.src = origin + "/flo/flo.png";
    img.alt = "Flo AI assistant";
    img.onerror = function () { mascot.style.display = "none"; };
    mascot.appendChild(img);

    var chatSvg = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
    var closeSvg = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

    var button = document.createElement("button");
    button.id = "aiflow-flo-btn";
    button.type = "button";
    button.setAttribute("aria-label", "Chat with Flo");
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = chatSvg;

    function toggle() {
      open = !open;
      root.setAttribute("data-open", open ? "1" : "0");
      button.setAttribute("aria-expanded", open ? "true" : "false");
      button.setAttribute("aria-label", open ? "Close chat" : "Chat with Flo");
      button.innerHTML = open ? closeSvg : chatSvg;
      if (teaser) {
        teaser.remove();
        teaser = null;
      }
      if (!frame) {
        frame = document.createElement("iframe");
        frame.id = "aiflow-flo-frame";
        frame.src =
          origin +
          "/embed?company=" +
          encodeURIComponent(company) +
          (siteName ? "&site=" + encodeURIComponent(siteName) : "");
        frame.title = "AI FLOW Chat";
        frame.allow = "microphone; autoplay";
        document.body.appendChild(frame);
      }
      frame.style.display = open ? "block" : "none";
    }

    mascot.addEventListener("click", toggle);
    button.addEventListener("click", toggle);

    root.appendChild(mascot);
    root.appendChild(button);
    document.body.appendChild(root);

    // Friendly one-time corner nudge after 4 seconds
    try {
      var seenKey = "aiflow_teaser_" + company;
      if (!sessionStorage.getItem(seenKey)) {
        window.setTimeout(function () {
          if (open || document.getElementById("aiflow-flo-teaser")) return;
          sessionStorage.setItem(seenKey, "1");
          teaser = document.createElement("button");
          teaser.id = "aiflow-flo-teaser";
          teaser.type = "button";
          teaser.textContent = "Hi! Got a question? Ask Flo.";
          teaser.addEventListener("click", toggle);
          root.appendChild(teaser);
        }, 4000);
      }
    } catch (e) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
`;

export async function GET() {
  return new NextResponse(SOURCE, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
