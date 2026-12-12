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
    async function loadUpdates() {
      const target = $("updateList"); target.textContent = "Loading updates…";
      const { data, error } = await db.from("site_updates").select("id,title,summary,category,status,created_at,updated_at,publish_commit_sha").order("updated_at", { ascending: false }).limit(100);
      if (error) { target.textContent = error.message; return; }
      target.replaceChildren();
      if (!data.length) { target.textContent = "No updates yet. Create your first draft."; return; }
      data.forEach(item => {
        const row = document.createElement("article"); row.className = "update-row";
        const info = document.createElement("div");
        info.append(safeText("strong", item.title), safeText("small", item.category + " · Updated " + new Date(item.updated_at).toLocaleString()));
        const stateLabel = safeText("span", item.status.replaceAll("_"," "), "update-status"); info.append(stateLabel);
        const actions = document.createElement("div"); actions.className = "update-row-actions";
        actions.append(button("Open", () => openUpdate(item.id)));
        if (["published","recovery_pending"].includes(item.status)) {
          actions.append(button("Restore Previous Version", async () => {
            if (!confirm("Restore the website files and settings that were in place before this update?")) return;
            const {data,error}=await db.functions.invoke("site-update-publisher",{body:{action:"recover",update_id:item.id}});
            if(error) alert("Recovery request failed: "+error.message);
            else alert(data?.message||"Recovery request completed.");
            await loadUpdates();
            if(state.update?.id===item.id) await openUpdate(item.id);
          }, true));
        }
        if (item.status === "draft" || item.status === "ready") {
          actions.append(button("Cancel", async () => {
            if (!confirm("Cancel this update draft? Its history will be retained.")) return;
            const { error: e } = await db.from("site_updates").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",item.id);
            if (e) alert(e.message); else { if(state.update?.id===item.id) state.update=null; await loadUpdates(); }
          }, true));
        }
        row.append(info,actions); target.append(row);
      });
    }
    async function openUpdate(id) {
      const {data,error}=await db.from("site_updates").select("*").eq("id",id).single();
      if(error){status("updateDetailsMessage",error.message,true);return;}
      state.update=data;
      $("updateTitle").value=data.title; $("updateSummary").value=data.summary||""; $("updateCategory").value=data.category;
      await Promise.all([loadFiles(),loadSettings()]);
      status("updateDetailsMessage","Opened: "+data.title);
      showTab("content");
    }
    async function createUpdate() {
      const title=prompt("Give this website update a short title:");
      if(!title || !title.trim()) return;
      const {data:{user}}=await db.auth.getUser();
      let baselineSha=null;
      try {
        const response=await fetch("https://api.github.com/repos/petros26-glitch/petros-curious-mind/git/ref/heads/main",{headers:{Accept:"application/vnd.github+json"}});
        if(response.ok){const ref=await response.json();baselineSha=ref?.object?.sha||null;}
      } catch (_) {}
      const {data,error}=await db.from("site_updates").insert({title:title.trim(),created_by:user?.id||null,category:"mixed",status:"draft",base_commit_sha:baselineSha}).select("*").single();
      if(error){alert("Could not create update: "+error.message);return;}
      state.update=data; state.files=[]; state.settings=[];
      $("updateTitle").value=data.title; $("updateSummary").value=""; $("updateCategory").value="mixed";
      renderFiles(); renderSettings(); await loadUpdates(); showTab("content");
    }
    async function saveDetails() {
      if(!state.update) return status("updateDetailsMessage","Create or open an update first.",true);
      const title=$("updateTitle").value.trim();
      if(!title) return status("updateDetailsMessage","Enter an update title.",true);
      if(!["draft","ready","failed"].includes(state.update.status)) return status("updateDetailsMessage","Published or recovered updates are locked. Create a new update to make further changes.",true);
      const patch={title,summary:$("updateSummary").value.trim(),category:$("updateCategory").value,status:"draft",updated_at:new Date().toISOString()};
      const {data,error}=await db.from("site_updates").update(patch).eq("id",state.update.id).select("*").single();
      if(error) return status("updateDetailsMessage",error.message,true);
      state.update=data; status("updateDetailsMessage","Update details saved as a private draft."); await loadUpdates();
    }
    function validPath(path) {
      if (!/^[A-Za-z0-9._/-]+$/.test(path) || path.length > 240 || path.startsWith("/") ||
        /(^|\/)\.\.?($|\/)/.test(path) || /(^|\/)\.git(\/|$)/i.test(path) ||
        /(^|\/)\.env($|\.)/i.test(path) || path.includes("\\")) return false;
      if (/^(supabase|\.github|scripts|share-service|node_modules)(\/|$)/i.test(path)) return false;
      if (/^(package\.json|package-lock\.json|render\.yaml)$/i.test(path)) return false;
      const extension = path.split(".").pop().toLowerCase();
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
      if(!validPath(path)) return status("updateFileMessage","Enter a supported static-site file path. Supabase, GitHub workflow, build-script, secret, and binary-file paths are blocked.",true);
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
      if(!state.update){target.textContent="Create or open an update to preview it.";return;}
      const heading=safeText("h4",state.update.title);target.append(heading,safeText("p",state.update.summary||"No description supplied."));
      const filesBlock=document.createElement("div");filesBlock.className="update-preview-block";filesBlock.append(safeText("strong","File changes ("+state.files.length+")"));
      if(!state.files.length)filesBlock.append(safeText("p","No file changes."));
      state.files.forEach(file=>{const item=document.createElement("div");item.append(safeText("strong",file.operation.toUpperCase()+" · "+file.path));if(file.content){const pre=safeText("pre",file.content);item.append(pre);}filesBlock.append(item);});
      const settingsBlock=document.createElement("div");settingsBlock.className="update-preview-block";settingsBlock.append(safeText("strong","Setting changes ("+state.settings.length+")"));
      if(!state.settings.length)settingsBlock.append(safeText("p","No setting changes."));
      state.settings.forEach(item=>settingsBlock.append(safeText("pre",item.setting_key+" = "+JSON.stringify(item.setting_value,null,2))));
      target.append(filesBlock,settingsBlock);
      $("updatePublishButton").disabled=state.update.status!=="ready" || (!state.files.length&&!state.settings.length);
    }
    async function markReady() {
      if(!state.update)return status("updatePublishMessage","Create or open an update first.",true);
      if(!["draft","ready","failed"].includes(state.update.status)) return status("updatePublishMessage","Only an unpublished draft can be validated.",true);
      await Promise.all([loadFiles(),loadSettings()]);
      if(!state.files.length&&!state.settings.length)return status("updatePublishMessage","Add at least one file or setting change before validation.",true);
      if(!state.update.base_commit_sha){
        try {
          const response=await fetch("https://api.github.com/repos/petros26-glitch/petros-curious-mind/git/ref/heads/main",{headers:{Accept:"application/vnd.github+json"}});
          if(!response.ok) throw new Error("GitHub could not provide the current production version.");
          const ref=await response.json(); const sha=ref?.object?.sha;
          if(!sha) throw new Error("Production version could not be identified.");
          const saved=await db.from("site_updates").update({base_commit_sha:sha,updated_at:new Date().toISOString()}).eq("id",state.update.id);
          if(saved.error) throw saved.error;
          state.update.base_commit_sha=sha;
        } catch(error) { return status("updatePublishMessage","Cannot mark this draft ready until its production baseline is captured: "+(error.message||"Unknown error"),true); }
      }
      const {error}=await db.from("site_updates").update({status:"ready",updated_at:new Date().toISOString()}).eq("id",state.update.id);
      if(error)return status("updatePublishMessage",error.message,true);
      state.update.status="ready";status("updatePublishMessage","Validation passed. This update is ready for publishing.");await renderPreview();await loadUpdates();
    }
    async function publish() {
      if(!state.update||state.update.status!=="ready")return;
      if(!confirm("Publish this update to the live website? This will create one commit on the production main branch and start the Render deployment."))return;
      $("updatePublishButton").disabled=true;status("updatePublishMessage","Submitting update to the secure publishing service…");
      const {data,error}=await db.functions.invoke("site-update-publisher",{body:{action:"publish",update_id:state.update.id}});
      if(error){$("updatePublishButton").disabled=false;return status("updatePublishMessage",error.message||"Publishing service is unavailable.",true);}
      status("updatePublishMessage",data?.message||"Publishing request accepted.");
      await openUpdate(state.update.id);await loadUpdates();await loadHistory();
    }
    async function loadHistory() {
      const target=$("updateHistory");target.textContent="Loading history…";
      if(!state.update){target.textContent="Select an update to view its history.";return;}
      const {data,error}=await db.from("site_update_history").select("id,event_type,status,commit_sha,render_deploy_id,details,created_at").eq("update_id",state.update.id).order("created_at",{ascending:false}).limit(100);
      if(error){target.textContent=error.message;return;}
      target.replaceChildren();if(!data.length){target.textContent="No publishing or recovery events have been recorded yet.";return;}
      data.forEach(event=>{
        const row=document.createElement("article");row.className="update-row";
        const info=document.createElement("div");info.append(safeText("strong",event.event_type.replaceAll("_"," ")),safeText("small",new Date(event.created_at).toLocaleString()+(event.status?" · "+event.status:"")));
        if(event.commit_sha)info.append(safeText("small","Commit: "+event.commit_sha));
        if(event.render_deploy_id)info.append(safeText("small","Render deploy: "+event.render_deploy_id));
        if(event.details?.message)info.append(safeText("small",event.details.message));
        row.append(info);target.append(row);
      });
    }
    $("updateNewButton").addEventListener("click",createUpdate);
    $("updateRefreshButton").addEventListener("click",loadUpdates);
    $("updateSaveButton").addEventListener("click",saveDetails);
    $("updateFileSaveButton").addEventListener("click",saveFile);
    $("updateSettingSaveButton").addEventListener("click",saveSetting);
    $("updateReadyButton").addEventListener("click",markReady);
    $("updatePublishButton").addEventListener("click",publish);
    loadUpdates();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();
