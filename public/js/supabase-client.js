/* Petros Curious Mind — Supabase browser client.
   Only the publishable key belongs in browser code. Never add a service_role key here. */
(function () {
  const config = {
    url: "https://lysfuszocmawivdlijqy.supabase.co",
    publishableKey: "sb_publishable_cElo0TKdntMQ25tb9UqwqA_OZXzMqz2"
  };

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("Supabase SDK did not load. Check the CDN connection.");
    return;
  }

  window.PCM = window.PCM || {};
  window.PCM.supabase = window.supabase.createClient(
    config.url,
    config.publishableKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );

  // RLS decides which settings this session can read: public settings for
  // visitors, plus admin-only settings for accounts with the existing admin role.
  window.PCM.siteSettings = {};
  window.PCM.isAdmin = false;
  window.PCM.hasFeature = function (featureKey) {
    const key = String(featureKey || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(key)) return false;
    return window.PCM.isAdmin === true || window.PCM.siteSettings["features." + key] === true;
  };
  window.PCM.siteSettingsReady = (async () => {
    try {
      const { data: { user } } = await window.PCM.supabase.auth.getUser();
      if (user) {
        const { data: roles, error: roleError } = await window.PCM.supabase
          .from("user_roles").select("role").eq("user_id", user.id);
        window.PCM.isAdmin = !roleError && Array.isArray(roles) && roles.some((item) => item.role === "admin");
      }
      // Do not filter is_public here. RLS already limits non-admin sessions
      // to public rows and permits the verified admin to read private previews.
      const { data, error } = await window.PCM.supabase
        .from("site_settings").select("setting_key,setting_value");
      if (!error && Array.isArray(data)) {
        data.forEach((item) => { window.PCM.siteSettings[item.setting_key] = item.setting_value; });
      }
    } catch (error) {
      console.warn("Site feature settings could not be loaded; unreleased features remain disabled for visitors.", error);
    }
    return window.PCM.siteSettings;
  })();
})();