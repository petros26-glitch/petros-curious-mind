/* Petros Curious Mind — Website Update Manager draft workspace. */
(() => {
  "use strict";
  const boot = () => {
    const workspace = document.getElementById("adminWorkspace");
    const root = document.getElementById("view-updates");
    const client = window.PCM && window.PCM.supabase;
    if (!workspace || !root || !client || root.dataset.initialized === "true") return;
    const init = () => {
      if (workspace.hidden || root.dataset.initialized === "true") return;
      root.dataset.initialized = "true";
      startManager(client, root);
    };
    if (!workspace.hidden) init();
    const observer = new MutationObserver(init);
    observer.observe(workspace, { attributes: true, attributeFilter: ["hidden"] });
  };
  function startManager(db, root) {
    const $ = (id) => document.getElementById(id);
    const state = { update: null, files: [], settings: [], busy: false };
    const status = (id, message, error = false) => {
      const el = $(id); if (!el) return;
      el.textContent = message; el.className = error ? "admin-message is-error" : "admin-message is-success";
    };
    const safeText = (tag, value, className) => {
      const el = document.createElement(tag); el.textContent = value ?? "";
      if (className) el.className = className; return el;
    };
    const button = (label, action, danger = false) => {
      const b = document.createElement("button"); b.type = "button";
      b.className = danger ? "button button-danger" : "button button-outline";
      b.textContent = label; b.addEventListener("click", action); return b;
    };
    function showTab(name) {
      root.querySelectorAll("[data-update-tab]").forEach(b => b.classList.toggle("active", b.dataset.updateTab === name));
      root.querySelectorAll(".update-tab-panel").forEach(p => p.hidden = p.id !== "update-tab-" + name);
      if (name === "preview") renderPreview();
      if (name === "history") loadHistory();
    }
    root.querySelectorAll("[data-update-tab]").forEach(b => b.addEventListener("click", () => showTab(b.dataset.updateTab)));
    function showUpdateListTab(name) {
      root.querySelectorAll("[data-update-list-tab]").forEach(tab => {
        const active = tab.dataset.updateListTab === name;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
      });
      root.querySelectorAll(".update-list-panel").forEach(panel => {
        panel.hidden = panel.id !== "update-list-" + name;
      });
    }
    root.querySelectorAll("[data-update-list-tab]").forEach(tab => {
      tab.addEventListener("click", () => showUpdateListTab(tab.dataset.updateListTab));
    });
    async function loadUpdates() {
      const publishedTarget = $("updatePublishedList");
      const unpublishedTarget = $("updateUnpublishedList");
      const archivedTarget = $("updateArchivedList");
      [publishedTarget, unpublishedTarget, archivedTarget].forEach(target => {
        target.textContent = "Loading updates…";
      });
      const columns = "id,title,summary,category,status,created_at,updated_at,publish_commit_sha,archived_at";
      const [publishedResult, pendingResult, archivedResult] = await Promise.all([
        db.from("site_updates").select(columns).in("status", ["published", "recovery_pending"])
          .is("archived_at", null).order("updated_at", { ascending: false }).limit(100),
        db.from("site_updates").select(columns).in("status", ["draft", "ready", "failed", "rolled_back", "publishing"])
          .order("updated_at", { ascending: false }).limit(100),
        db.from("site_updates").select(columns).eq("status", "published")
          .not("archived_at", "is", null).order("archived_at", { ascending: false }).limit(100)
      ]);
      const firstError = publishedResult.error || pendingResult.error || archivedResult.error;
      if (firstError) {
        [publishedTarget, unpublishedTarget, archivedTarget].forEach(target => {
          target.textContent = "Could not load updates: " + firstError.message;
        });
        return;
      }
      const published = publishedResult.data || [];
      const pending = pendingResult.data || [];
      const archived = archivedResult.data || [];
      [publishedTarget, unpublishedTarget, archivedTarget].forEach(target => target.replaceChildren());
      $("publishedUpdateCount").textContent = String(published.length);
      $("unpublishedUpdateCount").textContent = String(pending.length);
      $("archivedUpdateCount").textContent = String(archived.length);
      const categoryNames = {content:"Story or page content",design:"Website design",settings:"Website settings",feature:"New feature",mixed:"Website changes"};
      const statusNames = {draft:"Draft",ready:"Ready to publish",publishing:"Publishing",published:"Published",failed:"Needs attention",recovery_pending:"Unpublishing",rolled_back:"Inactive · ready to reactivate"};
      const addRow = (item, target, section) => {
        const row = document.createElement("article"); row.className = "update-row";
        const info = document.createElement("div");
        info.append(
          safeText("strong", item.title),
          safeText("small", (categoryNames[item.category] || "Website changes") + " · " + new Date(item.updated_at).toLocaleString()),
          safeText("span", statusNames[item.status] || "In progress", "update-status")
        );
        const actions = document.createElement("div"); actions.className = "update-row-actions";
        actions.append(button("Review", () => openUpdate(item.id)));
        if (section === "published" && item.status === "published") {
          actions.append(button("Archive", async () => {
            if (!confirm("Move this update to Archive? It will stay live on your website. Nothing will be unpublished or deleted.")) return;
            const { data, error } = await db.from("site_updates")
              .update({archived_at:new Date().toISOString(),updated_at:new Date().toISOString()})
              .eq("id", item.id).eq("status", "published").is("archived_at", null).select("id").maybeSingle();
            if (error) return alert("Could not archive this update: " + error.message);
            if (!data) return alert("This update could not be archived because its status changed. Refresh the list and try again.");
            await loadUpdates();
          }));
        }
        if (section === "archive") {
          actions.append(button("Restore to Published", async () => {
            if (!confirm("Restore this update to Published? Its existing live website changes will stay as they are.")) return;
            const { data, error } = await db.from("site_updates")
              .update({archived_at:null,updated_at:new Date().toISOString()})
              .eq("id", item.id).eq("status", "published").not("archived_at", "is", null).select("id").maybeSingle();
            if (error) return alert("Could not restore this update: " + error.message);
            if (!data) return alert("This update could not be restored because its status changed. Refresh the list and try again.");
            await loadUpdates();
            showUpdateListTab("published");
          }));
        }
        if (section === "published" && ["published", "recovery_pending"].includes(item.status)) {
          actions.append(button("Unpublish", async () => {
            if (!confirm("Unpublish this update? Its changes will be removed from the live website and the previous version will be restored.")) return;
            const {data,error}=await db.functions.invoke("site-update-publisher",{body:{action:"recover",update_id:item.id}});
            if(error) alert("Could not unpublish this update: "+error.message);
            else alert(data?.message||"Unpublish request received. The previous version is being restored.");
            await loadUpdates();
            if(state.update?.id===item.id) await openUpdate(item.id);
          }, true));
        }
        if (section === "pending" && item.status === "rolled_back") {
          actions.append(button("Reactivate", async () => {
            await openUpdate(item.id);
            showTab("preview");
            status("updatePublishMessage","This update is inactive. Review it, then choose Reactivate to publish the saved changes again.");
          }));
        }
        if (section === "pending" && ["draft", "ready"].includes(item.status)) {
          actions.append(button("Remove Draft", async () => {
            if (!confirm("Cancel this update draft? Its history will be retained.")) return;
            const { error } = await db.from("site_updates").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",item.id);
            if (error) alert(error.message);
            else { if(state.update?.id===item.id) state.update=null; await loadUpdates(); }
          }, true));
        }
        row.append(info, actions); target.append(row);
      };
      published.forEach(item => addRow(item, publishedTarget, "published"));
      pending.forEach(item => addRow(item, unpublishedTarget, "pending"));
      archived.forEach(item => addRow(item, archivedTarget, "archive"));
      if (!published.length) publishedTarget.textContent = "No published updates.";
      if (!pending.length) unpublishedTarget.textContent = "No updates waiting to be published.";
      if (!archived.length) archivedTarget.textContent = "Your Archive is empty.";
    }
    async function openUpdate(id) {
      const {data,error}=await db.from("site_updates").select("*").eq("id",id).single();
      if(error){status("updateDetailsMessage",error.message,true);return;}
      state.update=data;
      $("updateTitle").value=data.title; $("updateSummary").value=data.summary||""; $("updateCategory").value=data.category;
      await Promise.all([loadFiles(),loadSettings()]);
      status("updateDetailsMessage","Update opened.");
      showTab("preview");
    }
    async function createUpdate() {
      const title=prompt("Give this website update a short title:");
      if(!title || !title.trim()) return;
      const {data:{user}}=await db.auth.getUser();
      const {data,error}=await db.from("site_updates").insert({title:title.trim(),created_by:user?.id||null,category:"mixed",status:"draft",base_commit_sha:null}).select("*").single();
      if(error){alert("Could not create update: "+error.message);return;}
      state.update=data; state.files=[]; state.settings=[];
      $("updateTitle").value=data.title; $("updateSummary").value=""; $("updateCategory").value="mixed";
      renderFiles(); renderSettings(); await loadUpdates(); showTab("content");
    }
    async function saveDetails() {
      if(!state.update) return status("updateDetailsMessage","Create or open an update first.",true);
      const title=$("updateTitle").value.trim();
      if(!title) return status("updateDetailsMessage","Enter an update title.",true);
      if(!["draft","ready"].includes(state.update.status)) return status("updateDetailsMessage","Published or recovered updates are locked. Create a new update to make further changes.",true);
      const patch={title,summary:$("updateSummary").value.trim(),category:$("updateCategory").value,status:"draft",updated_at:new Date().toISOString()};
      const {data,error}=await db.from("site_updates").update(patch).eq("id",state.update.id).select("*").single();
      if(error) return status("updateDetailsMessage",error.message,true);
      state.update=data; status("updateDetailsMessage","Update details saved as a private draft."); await loadUpdates();
    }
    function validPath(path) {
      if (!/^[A-Za-z0-9._/-]+$/.test(path) || path.length > 240 || path.startsWith("/") || path.startsWith("public/") ||
        /(^|\/)\.\.?($|\/)/.test(path) || /(^|\/)\.git(\/|$)/i.test(path) ||
        /(^|\/)\.env($|\.)/i.test(path) || path.includes("\\")) return false;
      if (/^(supabase|\.github|scripts|share-service|node_modules)(\/|$)/i.test(path)) return false;
      if (/^(package\.json|package-lock\.json|render\.yaml)$/i.test(path)) return false;
      const extension = path.split(".").pop()?.toLowerCase() || "";
      return ["html","css","js","mjs","json","txt","xml","md","svg","webmanifest"].includes(extension);
    }
    async function loadFiles() {
      if(!state.update) return;
      const {data,error}=await db.from("site_update_files").select("*").eq("update_id",state.update.id).order("path");
      if(error){status("updateFileMessage",error.message,true);return;}
      state.files=data||[]; renderFiles();
    }
    function renderFiles() {
      const target=$("updateFilesList"); target.replaceChildren();
      if(!state.update){target.textContent="Select or create an update to manage its files.";return;}
      if(!state.files.length){target.textContent="No file changes in this draft yet.";return;}
      state.files.forEach(file=>{
        const row=document.createElement("article");row.className="update-row";
        const info=document.createElement("div");info.append(safeText("strong",file.path),safeText("small",file.operation==="delete"?"File will be deleted":"File will be created or replaced"));
        const actions=document.createElement("div");actions.className="update-row-actions";
        const canEdit=["draft","ready","failed"].includes(state.update.status);
        if(file.operation==="upsert" && canEdit) actions.append(button("Edit",()=>{$("updateFilePath").value=file.path;$("updateFileOperation").value=file.operation;$("updateFileContent").value=file.content;}));
        if(canEdit) actions.append(button("Remove change",async()=>{
          const {error}=await db.from("site_update_files").delete().eq("id",file.id);
          if(error) status("updateFileMessage",error.message,true); else {await loadFiles();renderPreview();}
        },true));
        row.append(info,actions);target.append(row);
      });
    }
    async function saveFile() {
      if(!state.update) return status("updateFileMessage","Create or open an update first.",true);
      if(!["draft","ready","failed"].includes(state.update.status)) return status("updateFileMessage","This update is locked. Create a new draft to change website files.",true);
      const path=$("updateFilePath").value.trim(), operation=$("updateFileOperation").value, content=$("updateFileContent").value;
      if(!validPath(path)) return status("updateFileMessage","Enter a safe repository-relative file path. Paths cannot include traversal, .git, or .env files.",true);
      if(operation==="upsert" && !content.trim()) return status("updateFileMessage","Paste the complete file content, or choose Delete file.",true);
      if(operation==="upsert" && content.length>300000) return status("updateFileMessage","This file exceeds the 300 KB draft limit.",true);
      const row={update_id:state.update.id,path,operation,content:operation==="delete"?null:content,updated_at:new Date().toISOString()};
      const {error}=await db.from("site_update_files").upsert(row,{onConflict:"update_id,path"});
      if(error) return status("updateFileMessage",error.message,true);
      $("updateFilePath").value="";$("updateFileContent").value="";$("updateFileOperation").value="upsert";
      status("updateFileMessage","File change saved to this draft.");await loadFiles();renderPreview();
    }
    async function loadSettings() {
      if(!state.update)return;
      const {data,error}=await db.from("site_update_settings").select("*").eq("update_id",state.update.id).order("setting_key");
      if(error){status("updateSettingMessage",error.message,true);return;}
      state.settings=data||[];renderSettings();
    }
    function renderSettings() {
      const target=$("updateSettingsList");target.replaceChildren();
      if(!state.update){target.textContent="Select or create an update to manage its settings.";return;}
      if(!state.settings.length){target.textContent="No settings changes in this draft yet.";return;}
      state.settings.forEach(item=>{
        const row=document.createElement("article");row.className="update-row";
        const info=document.createElement("div");info.append(safeText("strong",item.setting_key),safeText("small",JSON.stringify(item.setting_value)+(item.is_public?" · Public":" · Admin-only")));
        const actions=document.createElement("div");actions.className="update-row-actions";
        const canEdit=["draft","ready","failed"].includes(state.update.status);
        if(canEdit) actions.append(button("Edit",()=>{$("updateSettingKey").value=item.setting_key;$("updateSettingValue").value=JSON.stringify(item.setting_value,null,2);$("updateSettingPublic").checked=item.is_public;}));
        if(canEdit) actions.append(button("Remove change",async()=>{const {error}=await db.from("site_update_settings").delete().eq("id",item.id);if(error)status("updateSettingMessage",error.message,true);else{await loadSettings();renderPreview();}},true));
        row.append(info,actions);target.append(row);
      });
    }
    async function saveSetting() {
      if(!state.update)return status("updateSettingMessage","Create or open an update first.",true);
      if(!["draft","ready","failed"].includes(state.update.status)) return status("updateSettingMessage","This update is locked. Create a new draft to change website settings.",true);
      const key=$("updateSettingKey").value.trim().toLowerCase();
      if(!/^[a-z][a-z0-9_.-]{1,99}$/.test(key)||/(secret|password|token|credential|private)/.test(key))
        return status("updateSettingMessage","Use a valid public setting key. Secret or credential-like keys are blocked.",true);
      let value;try{value=JSON.parse($("updateSettingValue").value);}catch(_){return status("updateSettingMessage","Enter a valid JSON value.",true);}
      if(JSON.stringify(value).length>60000)return status("updateSettingMessage","Setting value is too large.",true);
      const row={update_id:state.update.id,setting_key:key,setting_value:value,is_public:$("updateSettingPublic").checked,updated_at:new Date().toISOString()};
      const {error}=await db.from("site_update_settings").upsert(row,{onConflict:"update_id,setting_key"});
      if(error)return status("updateSettingMessage",error.message,true);
      $("updateSettingKey").value="";$("updateSettingValue").value="";
      status("updateSettingMessage","Setting change saved to this draft.");await loadSettings();renderPreview();
    }
    async function renderPreview() {
      const target=$("updatePreview");target.replaceChildren();
      if(!state.update){target.textContent="Choose an update from Your Updates to review it.";return;}
      const heading=safeText("h4",state.update.title);target.append(heading,safeText("p",state.update.summary||"No extra description was added."));
      const filesBlock=document.createElement("div");filesBlock.className="update-preview-block";filesBlock.append(safeText("strong","Website parts being changed ("+state.files.length+")"));
      if(!state.files.length)filesBlock.append(safeText("p","No website files are changing."));
      state.files.forEach(file=>{const item=document.createElement("div");const actionName=file.operation==="delete"?"Remove":"Add or update";item.append(safeText("strong",actionName+" · "+file.path));filesBlock.append(item);});
      const settingsBlock=document.createElement("div");settingsBlock.className="update-preview-block";settingsBlock.append(safeText("strong","Website settings being changed ("+state.settings.length+")"));
      if(!state.settings.length)settingsBlock.append(safeText("p","No website settings are changing."));
      const settingNames={"appearance.default_mode":"Default light or dark mode","appearance.default_theme":"Default colour theme","site.announcement":"Website announcement","site.footer_tagline":"Footer message","features.back_to_top":"Back-to-top button","features.personalisation":"Personalisation options","features.reader_auto_scroll":"Reader Auto Scroll access"};
      state.settings.forEach(item=>settingsBlock.append(safeText("p",(settingNames[item.setting_key]||"Website setting")+": "+JSON.stringify(item.setting_value))));
      target.append(filesBlock,settingsBlock);
      const canPublish=["draft","ready","failed","rolled_back"].includes(state.update.status);
      $("updatePublishButton").textContent=state.update.status==="rolled_back"?"Reactivate":"Publish";
      $("updatePublishButton").disabled=!canPublish || (!state.files.length&&!state.settings.length);
      const help=target.parentElement?.querySelector(".update-help");
      if(help && state.update.status==="rolled_back") help.textContent="This update is inactive. Its saved files and settings are preserved. Choose Reactivate to apply them again; a fresh recovery snapshot will be captured first.";
      else if(help) help.textContent="Read what will change. Your live website stays the same until you choose Publish.";
    }
    async function markReady() {
      if(!state.update)return status("updatePublishMessage","Create or open an update first.",true);
      if(!["draft","ready","failed","rolled_back"].includes(state.update.status)) return status("updatePublishMessage","This update cannot be checked while publishing or unpublishing is in progress.",true);
      await Promise.all([loadFiles(),loadSettings()]);
      if(!state.files.length&&!state.settings.length)return status("updatePublishMessage","Add at least one file or setting change before validation.",true);
      try {
        const {data:baseline,error:baselineError}=await db.functions.invoke("site-update-publisher",{body:{action:"prepare"}});
        if(baselineError) throw baselineError;
        const sha=baseline?.base_commit_sha;
        if(!sha) throw new Error(baseline?.error||"The current website version could not be identified.");
        const saved=await db.from("site_updates").update({base_commit_sha:sha,updated_at:new Date().toISOString()}).eq("id",state.update.id);
        if(saved.error) throw saved.error;
        state.update.base_commit_sha=sha;
      } catch(error) { return status("updatePublishMessage","Could not check the current website version: "+(error.message||"Please try again."),true); }
      const {error}=await db.from("site_updates").update({status:"ready",updated_at:new Date().toISOString()}).eq("id",state.update.id);
      if(error)return status("updatePublishMessage",error.message,true);
      state.update.status="ready";status("updatePublishMessage","Checks passed. You can now publish this update.");await renderPreview();await loadUpdates();
    }
    async function publish() {
      if(!state.update)return;
      if(!["ready","draft","failed","rolled_back"].includes(state.update.status))return;
      const actionLabel=state.update.status==="rolled_back"?"Reactivate":"Publish";
      if(!confirm(actionLabel+" these saved changes on your live website now? A fresh recovery snapshot will be captured before the update is applied."))return;
      $("updatePublishButton").disabled=true;
      if(state.update.status!=="ready") {
        await markReady();
        if(state.update.status!=="ready") { $("updatePublishButton").disabled=false; return; }
      }
      status("updatePublishMessage","Publishing your website changes. Please wait…");
      const {data,error}=await db.functions.invoke("site-update-publisher",{body:{action:"publish",update_id:state.update.id}});
      if(error){$("updatePublishButton").disabled=false;return status("updatePublishMessage","The changes could not be published: "+(error.message||"Please try again later."),true);}
      status("updatePublishMessage",data?.message||"Your changes have been sent for publishing.");
      await openUpdate(state.update.id);await loadUpdates();await loadHistory();
    }
    async function loadHistory() {
      const target=$("updateHistory");target.textContent="Loading history…";
      if(!state.update){target.textContent="Select an update to view its history.";return;}
      const {data,error}=await db.from("site_update_history").select("id,event_type,status,commit_sha,render_deploy_id,details,created_at").eq("update_id",state.update.id).order("created_at",{ascending:false}).limit(100);
      if(error){target.textContent=error.message;return;}
      target.replaceChildren();if(!data.length){target.textContent="There is no past publishing or restore activity for this update yet.";return;}
      data.forEach(event=>{
        const row=document.createElement("article");row.className="update-row";
        const info=document.createElement("div");const eventNames={created:"Update prepared",edited:"Update changed",validated:"Update checked",publish_requested:"Publishing requested",commit_created:"Website changes saved",checks_passed:"Checks passed",deploy_started:"Website update started",deploy_verified:"Website update confirmed",publish_failed:"Publishing failed",recovery_started:"Restore started",recovery_completed:"Previous version restored",recovery_failed:"Restore needs attention",cancelled:"Draft removed"};
        info.append(safeText("strong",eventNames[event.event_type]||"Website update activity"),safeText("small",new Date(event.created_at).toLocaleString()+(event.status?" · "+event.status:"")));
        
        
        if(event.details?.message)info.append(safeText("small",event.details.message));
        row.append(info);target.append(row);
      });
    }
    $("updateNewButton").addEventListener("click",createUpdate);
    $("updateRefreshButton").addEventListener("click",loadUpdates);
    $("updateSaveButton").addEventListener("click",saveDetails);
    $("updateFileSaveButton").addEventListener("click",saveFile);
    $("updateSettingSaveButton").addEventListener("click",saveSetting);
    
    $("updatePublishButton").addEventListener("click",publish);
    loadUpdates();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();
