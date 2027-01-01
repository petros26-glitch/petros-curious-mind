/* Petros Curious Mind — role-aware feature asset loader.
   Admins can preview registered features. Visitors receive only publicly released features. */
(function () {
  "use strict";
  const FEATURE_ASSETS = [
    {
      key: "reader_auto_scroll",
      selector: "#storyDetail .story-detail-content",
      css: "/css/story-auto-scroll.css?v=20270102-feature-gate",
      js: "/js/story-auto-scroll.js?v=20270102-feature-gate"
    }
  ];

  function loadStyle(url, id) {
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = url;
    document.head.appendChild(link);
  }

  function loadScript(url, id) {
    if (document.getElementById(id)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.id = id;
      script.src = url;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Feature script could not be loaded."));
      document.body.appendChild(script);
    });
  }

  function whenAvailable(selector, callback) {
    if (document.querySelector(selector)) return callback();
    const observer = new MutationObserver(() => {
      if (!document.querySelector(selector)) return;
      observer.disconnect();
      callback();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  async function init() {
    const pcm = window.PCM;
    if (!pcm || !pcm.siteSettingsReady || typeof pcm.hasFeature !== "function") return;
    await pcm.siteSettingsReady;
    FEATURE_ASSETS.forEach((feature) => {
      if (!pcm.hasFeature(feature.key)) return;
      whenAvailable(feature.selector, () => {
        loadStyle(feature.css, "pcm-feature-style-" + feature.key);
        loadScript(feature.js, "pcm-feature-script-" + feature.key)
          .catch((error) => console.error("Could not activate feature " + feature.key + ":", error));
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();