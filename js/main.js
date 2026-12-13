document.addEventListener("DOMContentLoaded", () => {
  // Animate the credit when it first enters view, not while visitors are at the top.
  document.querySelectorAll(".dsquare-branding").forEach((branding) => {
    branding.classList.add("dsquare-waiting");
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          branding.classList.remove("dsquare-waiting");
          branding.classList.add("dsquare-enter");
          observer.disconnect();
        }
      }, { threshold: 0.2 });
      observer.observe(branding);
    } else {
      branding.classList.remove("dsquare-waiting");
      branding.classList.add("dsquare-enter");
    }
    branding.addEventListener("animationend", (event) => {
      if (event.target === branding && event.animationName === "dsquare-arrive") {
        branding.classList.remove("dsquare-enter");
      }
    });
  });

  // Split the wordmark into accessible character spans for the glass-shatter effect.
  document.querySelectorAll(".dsquare-wordmark").forEach((wordmark) => {
    const label = wordmark.textContent.trim();
    wordmark.setAttribute("aria-label", "Replay Dsquare glass animation");
    wordmark.replaceChildren(...Array.from(label).map((character, index) => {
      const letter = document.createElement("span");
      letter.className = "dsquare-letter";
      letter.textContent = character;
      letter.dataset.char = character;
      letter.style.setProperty("--letter-index", index);
      letter.setAttribute("aria-hidden", "true");
      return letter;
    }));

    wordmark.addEventListener("click", () => {
      wordmark.classList.remove("dsquare-shattering");
      void wordmark.offsetWidth;
      wordmark.classList.add("dsquare-shattering");
    });
    wordmark.addEventListener("animationend", (event) => {
      const letters = wordmark.querySelectorAll(".dsquare-letter");
      if (event.animationName === "dsquare-letter-hide" && event.target === letters[letters.length - 1]) {
        wordmark.classList.remove("dsquare-shattering");
      }
    });
  });

  const menuToggle = document.getElementById("menuToggle");
  const navigation = document.getElementById("navigation");

  if (menuToggle && navigation) {
    const closeMenu = (restoreFocus = false) => {
      const wasOpen = navigation.classList.contains("is-open");
      navigation.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Open navigation");
      menuToggle.textContent = "☰";
      if (restoreFocus && wasOpen) menuToggle.focus();
    };

    menuToggle.addEventListener("click", () => {
      const isOpen = navigation.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
      menuToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
      menuToggle.textContent = isOpen ? "×" : "☰";
    });

    // Delegate clicks so links and account controls added later by auth.js
    // also close the mobile menu after selection.
    navigation.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      if (target && target.closest("a, button")) closeMenu();
    });

    document.addEventListener("click", (event) => {
      if (!navigation.contains(event.target) && !menuToggle.contains(event.target)) closeMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenu(true);
    });
  }

  document.querySelectorAll("#currentYear, #current-year, #adminYear").forEach((element) => {
    element.textContent = new Date().getFullYear();
  });

  const header = document.querySelector(".site-header");
  const updateHeaderShadow = () => {
    if (header) header.classList.toggle("header-scrolled", window.scrollY > 10);
  };
  updateHeaderShadow();
  window.addEventListener("scroll", updateHeaderShadow, { passive: true });
});
/* =========================================
   VISITOR PERSONALISATION AND BACK-TO-TOP
========================================= */
(function () {
  const STORAGE_KEY = "pcm-visitor-preferences";
  const palettes = {
    olive: "#68734b",
    forest: "#526b45",
    terracotta: "#a65e42",
    wine: "#7b4657",
    charcoal: "#4a4a43"
  };

  function readPreferences() {
    const settings = window.PCM && window.PCM.siteSettings ? window.PCM.siteSettings : {};
    const defaults = {
      mode: settings["appearance.default_mode"] === "dark" ? "dark" : "light",
      theme: palettes[settings["appearance.default_theme"]] ? settings["appearance.default_theme"] : "olive"
    };
    if (!window.PCMCookieConsent || !window.PCMCookieConsent.has("preferences")) return defaults;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        mode: saved.mode === "dark" || saved.mode === "light" ? saved.mode : defaults.mode,
        theme: palettes[saved.theme] ? saved.theme : defaults.theme
      };
    } catch (error) {
      return defaults;
    }
  }

  function applyPreferences(preferences) {
    document.documentElement.dataset.pcmMode = preferences.mode;
    document.documentElement.dataset.pcmTheme = preferences.theme;
    try {
      if (window.PCMCookieConsent && window.PCMCookieConsent.has("preferences")) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (error) {}
    document.querySelectorAll("[data-pcm-mode-choice]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.pcmModeChoice === preferences.mode));
    });
    document.querySelectorAll("[data-pcm-theme-choice]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.pcmThemeChoice === preferences.theme));
    });
  }

  async function addPersonalisationControls() {
    if (window.PCM && window.PCM.siteSettingsReady) await window.PCM.siteSettingsReady;
    const settings = window.PCM && window.PCM.siteSettings ? window.PCM.siteSettings : {};
    const initialPreferences = readPreferences();
    applyPreferences(initialPreferences);
    if (settings["features.personalisation"] === false) return;
    const header = document.querySelector(".site-header");
    if (!header || document.getElementById("personaliseTrigger")) return;

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.id = "personaliseTrigger";
    trigger.className = "personalise-trigger";
    trigger.textContent = "⚙ Personalise";
    trigger.setAttribute("aria-label", "Personalise appearance and colour theme");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", "personalisePanel");

    const panel = document.createElement("section");
    panel.id = "personalisePanel";
    panel.className = "personalise-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Appearance and colour settings");
    panel.innerHTML = `
      <h2>Personalise your experience</h2>
      <h3>APPEARANCE</h3>
      <div class="personalise-mode-row">
        <button type="button" class="personalise-choice" data-pcm-mode-choice="light" aria-pressed="true">☀ Light</button>
        <button type="button" class="personalise-choice" data-pcm-mode-choice="dark" aria-pressed="false">☾ Dark</button>
      </div>
      <h3>COLOUR THEME</h3>
      <div class="personalise-colours">
        <button type="button" class="personalise-colour" data-pcm-theme-choice="olive" aria-pressed="true"><span class="personalise-swatch" style="background:#68734b"></span>Olive</button>
        <button type="button" class="personalise-colour" data-pcm-theme-choice="forest" aria-pressed="false"><span class="personalise-swatch" style="background:#526b45"></span>Forest</button>
        <button type="button" class="personalise-colour" data-pcm-theme-choice="terracotta" aria-pressed="false"><span class="personalise-swatch" style="background:#a65e42"></span>Clay</button>
        <button type="button" class="personalise-colour" data-pcm-theme-choice="wine" aria-pressed="false"><span class="personalise-swatch" style="background:#7b4657"></span>Wine</button>
        <button type="button" class="personalise-colour" data-pcm-theme-choice="charcoal" aria-pressed="false"><span class="personalise-swatch" style="background:#4a4a43"></span>Charcoal</button>
      </div>
      <button type="button" class="personalise-reset" id="personaliseReset">Reset to original settings</button>
    `;

    header.appendChild(trigger);
    document.body.appendChild(panel);

    let preferences = initialPreferences;

    trigger.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      trigger.setAttribute("aria-expanded", String(!panel.hidden));
    });

    panel.querySelectorAll("[data-pcm-mode-choice]").forEach((button) => {
      button.addEventListener("click", () => {
        preferences.mode = button.dataset.pcmModeChoice;
        applyPreferences(preferences);
      });
    });
    panel.querySelectorAll("[data-pcm-theme-choice]").forEach((button) => {
      button.addEventListener("click", () => {
        preferences.theme = button.dataset.pcmThemeChoice;
        applyPreferences(preferences);
      });
    });
    document.getElementById("personaliseReset").addEventListener("click", () => {
      preferences = { mode: "light", theme: "olive" };
      applyPreferences(preferences);
    });

    document.addEventListener("click", (event) => {
      if (!panel.contains(event.target) && !trigger.contains(event.target)) {
        panel.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        panel.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
        trigger.focus();
      }
    });
  }

  function addBackToTop() {
    const settings = window.PCM && window.PCM.siteSettings ? window.PCM.siteSettings : {};
    if (settings["features.back_to_top"] === false) return;
    if (document.getElementById("backToTop")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.id = "backToTop";
    button.className = "back-to-top";
    button.textContent = "↑";
    button.setAttribute("aria-label", "Back to top");
    button.title = "Back to top";
    document.body.appendChild(button);

    const updateVisibility = () => button.classList.toggle("is-visible", window.scrollY > 300);
    window.addEventListener("scroll", updateVisibility, { passive: true });
    updateVisibility();
    button.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  function applyPublicSiteSettings() {
    const settings = window.PCM && window.PCM.siteSettings ? window.PCM.siteSettings : {};
    const announcement = settings["site.announcement"];
    if (typeof announcement === "string" && announcement.trim() && !document.getElementById("siteAnnouncement")) {
      const banner = document.createElement("aside");
      banner.id = "siteAnnouncement";
      banner.setAttribute("role", "status");
      banner.textContent = announcement.trim();
      banner.style.cssText = "padding:10px 16px;text-align:center;background:var(--theme-accent);color:#fff;font-weight:600;";
      const header = document.querySelector(".site-header");
      if (header) header.insertAdjacentElement("afterend", banner);
    }
    const tagline = settings["site.footer_tagline"];
    if (typeof tagline === "string" && tagline.trim()) {
      document.querySelectorAll(".footer-tagline").forEach((node) => { node.textContent = tagline.trim(); });
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    if (window.PCM && window.PCM.siteSettingsReady) await window.PCM.siteSettingsReady;
    applyPublicSiteSettings();
    addPersonalisationControls();
    addBackToTop();
  });
})();

/* Cookie choices: this preference panel does not itself load analytics or advertising scripts. */
(function () {
  const KEY = "pcm-cookie-consent-v1";
  const defaults = { necessary: true, preferences: false, analytics: false, advertising: false };
  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!value || typeof value !== "object") return null;
      return { necessary: true, preferences: value.preferences === true, analytics: false, advertising: false, updatedAt: value.updatedAt || null };
    } catch (error) { return null; }
  }
  function save(value) {
    const consent = { necessary: true, preferences: value.preferences === true, analytics: false, advertising: false, updatedAt: new Date().toISOString() };
    try {
      localStorage.setItem(KEY, JSON.stringify(consent));
      if (!consent.preferences) localStorage.removeItem("pcm-visitor-preferences");
    } catch (error) {}
    if (consent.preferences) {
      const root = document.documentElement;
      try {
        localStorage.setItem("pcm-visitor-preferences", JSON.stringify({
          mode: root.dataset.pcmMode === "dark" ? "dark" : "light",
          theme: ["olive", "forest", "terracotta", "wine", "charcoal"].includes(root.dataset.pcmTheme) ? root.dataset.pcmTheme : "olive"
        }));
      } catch (error) {}
    }
    window.dispatchEvent(new CustomEvent("pcm:consent-changed", { detail: consent }));
    return consent;
  }
  window.PCMCookieConsent = {
    has(category) { const value = read(); return category === "necessary" || Boolean(value && value[category] === true); },
    get() { return read() || { ...defaults }; },
    open() { const panel = document.getElementById("pcmCookieSettings"); if (panel) { panel.hidden = false; const banner = document.getElementById("pcmCookieBanner"); if (banner) banner.hidden = true; } }
  };
  function init() {
    if (document.getElementById("pcmCookieBanner")) return;
    const saved = read();
    const banner = document.createElement("section");
    banner.id = "pcmCookieBanner";
    banner.className = "cookie-consent-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Cookie choices");
    banner.hidden = Boolean(saved);
    banner.innerHTML = '<h2>Your privacy choices</h2><p>We use necessary browser storage for core site functions and optional storage to remember appearance preferences. Analytics and advertising are not active. These settings do not enable third-party services or replace a required consent platform. Read our <a href="/cookies.html">Cookie Policy</a> and <a href="/privacy.html">Privacy Policy</a>.</p><div class="cookie-consent-actions"><button type="button" class="cookie-primary" data-cookie-accept>Accept preferences</button><button type="button" class="cookie-secondary" data-cookie-reject>Reject optional</button><button type="button" class="cookie-secondary" data-cookie-customise>Customise</button></div>';
    const manage = document.createElement("button");
    manage.type = "button";
    manage.id = "pcmCookieManage";
    manage.className = "cookie-manage-button";
    manage.textContent = "Cookie settings";
    manage.setAttribute("aria-label", "Manage cookie settings");
    manage.hidden = !saved;

    const panel = document.createElement("section");
    panel.id = "pcmCookieSettings";
    panel.className = "cookie-settings-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "pcmCookieSettingsTitle");
    panel.innerHTML = '<h2 id="pcmCookieSettingsTitle">Cookie settings</h2><p>Necessary storage is always on. Choose whether appearance preferences may be remembered. Analytics and advertising are currently inactive and cannot be enabled here. Your choice can be changed later from the Cookie Policy page.</p><div class="cookie-setting-row"><div><strong>Necessary</strong><small>Required for security, sign-in and saving your consent choice.</small></div><input type="checkbox" checked disabled aria-label="Necessary storage always enabled"></div><div class="cookie-setting-row"><div><strong>Preferences</strong><small>Remembers choices such as appearance and colour theme.</small></div><input type="checkbox" id="pcmConsentPreferences"></div><div class="cookie-setting-row"><div><strong>Analytics (not active)</strong><small>No analytics service is currently enabled.</small></div><input type="checkbox" id="pcmConsentAnalytics" disabled></div><div class="cookie-setting-row"><div><strong>Advertising (not active)</strong><small>No advertising service is currently enabled.</small></div><input type="checkbox" id="pcmConsentAdvertising" disabled></div><div class="cookie-consent-actions"><button type="button" class="cookie-primary" data-cookie-save>Save choices</button><button type="button" class="cookie-secondary" data-cookie-accept-all>Accept preferences</button><button type="button" class="cookie-secondary" data-cookie-cancel>Cancel</button></div>';
    document.body.append(banner, panel, manage);
    const pref = panel.querySelector("#pcmConsentPreferences");
    const analytics = panel.querySelector("#pcmConsentAnalytics");
    const advertising = panel.querySelector("#pcmConsentAdvertising");
    function fill(value) { pref.checked = value.preferences; analytics.checked = value.analytics; advertising.checked = value.advertising; }
    function showSettings() { fill(read() || defaults); panel.hidden = false; banner.hidden = true; manage.hidden = true; pref.focus(); }
    function hideSettings() { panel.hidden = true; if (!read()) banner.hidden = false; else manage.hidden = false; }
    function complete(value) { save(value); banner.hidden = true; panel.hidden = true; manage.hidden = false; }
    banner.querySelector("[data-cookie-accept]").addEventListener("click", () => complete({ preferences: true }));
    banner.querySelector("[data-cookie-reject]").addEventListener("click", () => complete(defaults));
    banner.querySelector("[data-cookie-customise]").addEventListener("click", showSettings);
    manage.addEventListener("click", showSettings);
    panel.querySelector("[data-cookie-save]").addEventListener("click", () => complete({ preferences: pref.checked }));
    panel.querySelector("[data-cookie-accept-all]").addEventListener("click", () => complete({ preferences: true }));
    panel.querySelector("[data-cookie-cancel]").addEventListener("click", hideSettings);
    document.querySelectorAll("[data-open-cookie-settings]").forEach(button => button.addEventListener("click", showSettings));
    if (!saved) banner.hidden = false;
    else fill(saved);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
