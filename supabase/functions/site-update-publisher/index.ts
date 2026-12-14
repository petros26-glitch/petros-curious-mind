import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const PROJECT_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GITHUB_TOKEN = Deno.env.get("GITHUB_ACTIONS_TOKEN")!;
const REPO = "petros26-glitch/petros-curious-mind";
const RENDER_ORIGIN = "https://petros-curious-mind-test.onrender.com";
const ALLOWED_ORIGINS = new Set(["https://petroscuriousmind.name.ng","https://www.petroscuriousmind.name.ng","https://petros-curious-mind-test.onrender.com"]);
const cors = {
  "Access-Control-Allow-Origin": "https://petroscuriousmind.name.ng",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
};

function reply(body: Record<string, unknown>, status = 200, origin = "https://petroscuriousmind.name.ng") {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Access-Control-Allow-Origin": origin, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function b64(text: string) { return btoa(unescape(encodeURIComponent(text))); }
function unb64(value: string) { return new TextDecoder().decode(Uint8Array.from(atob(value.replace(/\s/g,"")), c => c.charCodeAt(0))); }
function validPath(path: string) {
  if (typeof path !== "string" || path.length === 0 || path.length > 240 ||
    !/^[A-Za-z0-9._/-]+$/.test(path) || path.startsWith("/") || path.startsWith("public/") ||
    /(^|\/)\.\.?($|\/)/.test(path) || /(^|\/)\.git(\/|$)/i.test(path) ||
    /(^|\/)\.env($|\.)/i.test(path) || path.includes("\\")) return false;
  if (/^(supabase|\.github|scripts|share-service|node_modules)(\/|$)/i.test(path)) return false;
  if (/^(package\.json|package-lock\.json|render\.yaml)$/i.test(path)) return false;
  const extension = path.split(".").pop()?.toLowerCase() || "";
  return ["html","css","js","mjs","json","txt","xml","md","svg","webmanifest"].includes(extension);
}
function containsSecret(value: string) {
  const patterns = [
    /\bsb_secret_[A-Za-z0-9_-]{20,}\b/i,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/i,
    /\bgh[pousr]_[A-Za-z0-9]{20,}\b/i,
    /\b(?:re|sk_live|sk_test)_[A-Za-z0-9]{20,}\b/i,
    /SUPABASE_SERVICE_ROLE_KEY\s*[:=]/i,
    /GITHUB_ACTIONS_TOKEN\s*[:=]/i,
    /RESEND_API_KEY\s*[:=]/i,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,
    /Authorization\s*:\s*Bearer\s+[A-Za-z0-9._-]{20,}/i
  ];
  return patterns.some(pattern => pattern.test(value));
}
async function rest(table: string, query: string, method = "GET", body?: unknown, prefer = "") {
  const response = await fetch(`${PROJECT_URL}/rest/v1/${table}${query ? "?" + query : ""}`, {
    method,
    headers: {
      apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Database request failed (${response.status}): ${text.slice(0,500)}`);
  return text ? JSON.parse(text) : null;
}
async function gh(path: string, method = "GET", body?: unknown) {
  const response = await fetch("https://api.github.com" + path, {
    method,
    headers: {
      Accept: "application/vnd.github+json", Authorization: "Bearer " + GITHUB_TOKEN,
      "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json"
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  if (!response.ok) throw new Error(`GitHub request failed (${response.status}): ${data?.message || text.slice(0,300)}`);
  return data;
}
async function history(updateId: string, eventType: string, status: string, actorId: string, details: Record<string, unknown> = {}, commitSha?: string) {
  await rest("site_update_history", "", "POST", {
    update_id: updateId, event_type: eventType, status, actor_id: actorId,
    details, ...(commitSha ? { commit_sha: commitSha } : {})
  }, "return=minimal");
}
async function head() {
  const ref = await gh(`/repos/${REPO}/git/ref/heads/main`);
  return ref.object.sha as string;
}
async function currentFile(path: string, sha: string): Promise<{exists:boolean;content:string|null;blobSha:string|null}> {
  try {
    const repositoryPath = "public/" + path;
    const file = await gh(`/repos/${REPO}/contents/${repositoryPath.split("/").map(encodeURIComponent).join("/")}?ref=${sha}`);
    if (file.type !== "file" || !file.content) throw new Error("Only regular text files are supported.");
    return { exists:true, content:unb64(file.content), blobSha:file.sha };
  } catch (error) {
    if (String(error).includes("GitHub request failed (404)")) return { exists:false,content:null,blobSha:null };
    throw error;
  }
}
async function makeCommit(parentSha: string, changes: Array<{path:string;operation:string;content:string|null}>, message: string) {
  const parent = await gh(`/repos/${REPO}/git/commits/${parentSha}`);
  const tree: any[] = [];
  for (const change of changes) {
    if (!validPath(change.path)) throw new Error("Unsafe file path rejected: " + change.path);
    if (change.operation === "delete") {
      tree.push({ path:"public/" + change.path, mode:"100644", type:"blob", sha:null });
    } else {
      if (typeof change.content !== "string") throw new Error("Missing file content for " + change.path);
      const blob = await gh(`/repos/${REPO}/git/blobs`, "POST", { content:b64(change.content), encoding:"base64" });
      tree.push({ path:"public/" + change.path, mode:"100644", type:"blob", sha:blob.sha });
    }
  }
  const newTree = await gh(`/repos/${REPO}/git/trees`, "POST", { base_tree:parent.tree.sha, tree });
  const commit = await gh(`/repos/${REPO}/git/commits`, "POST", { message, tree:newTree.sha, parents:[parentSha] });
  await gh(`/repos/${REPO}/git/refs/heads/main`, "PATCH", { sha:commit.sha, force:false });
  return commit.sha as string;
}
async function verifyChanges(changes: Array<{path:string;operation:string;content:string|null}>) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    try {
      // GitHub is the source of truth for whether the intended file state was committed.
      const currentHead = await head();
      let repositoryMatches = true;
      for (const change of changes) {
        const current = await currentFile(change.path,currentHead);
        if (change.operation === "delete") {
          if (current.exists) repositoryMatches = false;
        } else if (!current.exists || current.content !== change.content) {
          repositoryMatches = false;
        }
      }
      if (!repositoryMatches) {
        await new Promise(resolve => setTimeout(resolve,5000));
        continue;
      }

      // Confirm the live site responds. Existing/upserted files must match byte-for-byte.
      // A deleted static file may be served as the site's branded HTML fallback (HTTP 200)
      // rather than a literal 404, so that fallback is accepted only after GitHub confirms absence.
      const home = await fetch(RENDER_ORIGIN + "/?pcm_verify=" + Date.now(),{cache:"no-store"});
      if (!home.ok) throw new Error("Homepage returned " + home.status);
      let liveMatches = true;
      for (const change of changes) {
        const url = RENDER_ORIGIN + "/" + change.path.split("/").map(encodeURIComponent).join("/") + "?pcm_verify=" + Date.now();
        const response = await fetch(url,{cache:"no-store"});
        if (change.operation === "delete") {
          if (response.status === 404) continue;
          if (response.ok && (response.headers.get("content-type") || "").includes("text/html")) {
            const fallback = await response.text();
            if (fallback.includes("Petros Curious Mind")) continue;
          }
          liveMatches = false;
        } else {
          if (!response.ok) { liveMatches = false; continue; }
          const live = await response.text();
          if (live !== change.content) liveMatches = false;
        }
      }
      if (liveMatches) return true;
    } catch (_) { /* retry until the bounded verification window ends */ }
    await new Promise(resolve => setTimeout(resolve,5000));
  }
  return false;
}
async function applySettings(updateId: string, settings: any[], actorId: string) {
  for (const item of settings) {
    const current = await rest("site_settings", "select=setting_key,setting_value,is_public,updated_by,updated_at&setting_key=eq." + encodeURIComponent(item.setting_key));
    await rest("site_update_snapshots", "", "POST", {
      update_id:updateId,snapshot_kind:"setting",target:item.setting_key,
      previous_operation:null,previous_content:null,
      previous_value: current?.length ? current[0].setting_value : null,
      previous_is_public: current?.length ? current[0].is_public : null,
      previous_existed: Boolean(current?.length)
    }, "return=minimal");
    await rest("site_settings", "on_conflict=setting_key", "POST", {
      setting_key:item.setting_key,setting_value:item.setting_value,is_public:item.is_public,
      updated_by:actorId,updated_at:new Date().toISOString()
    }, "resolution=merge-duplicates,return=minimal");
  }
}
async function restoreSettings(updateId: string) {
  const snapshots = await rest("site_update_snapshots", "select=target,previous_value,previous_is_public,previous_existed&update_id=eq."+updateId+"&snapshot_kind=eq.setting");
  for (const snapshot of snapshots || []) {
    if (snapshot.previous_existed === false) {
      await rest("site_settings", "setting_key=eq."+encodeURIComponent(snapshot.target), "DELETE");
    } else {
      await rest("site_settings", "on_conflict=setting_key", "POST", {
        setting_key:snapshot.target,setting_value:snapshot.previous_value,
        is_public:snapshot.previous_is_public ?? true,updated_at:new Date().toISOString()
      }, "resolution=merge-duplicates,return=minimal");
    }
  }
}
async function restoreFiles(updateId: string) {
  const snapshots = await rest("site_update_snapshots", "select=target,previous_operation,previous_content&update_id=eq."+updateId+"&snapshot_kind=eq.file");
  const changes = (snapshots || []).map((s:any)=>({path:s.target,operation:s.previous_operation,content:s.previous_content}));
  return changes;
}
async function assertSafeManualRecovery(update: any) {
  const currentHead = await head();
  const files = await rest("site_update_files","select=path,operation,content&update_id=eq."+update.id);
  const snapshots = await rest("site_update_snapshots","select=target,previous_operation,previous_content,previous_value,previous_is_public,previous_existed,snapshot_kind&update_id=eq."+update.id);
  const fileSnapshots = new Map((snapshots || []).filter((s:any)=>s.snapshot_kind==="file").map((s:any)=>[s.target,s]));
  for (const file of files || []) {
    const live = await currentFile(file.path,currentHead);
    const publishedState = file.operation==="delete" ? !live.exists : live.exists && live.content===file.content;
    const prior:any = fileSnapshots.get(file.path);
    const restoredState = prior ? (prior.previous_operation==="delete" ? !live.exists : live.exists && live.content===prior.previous_content) : false;
    if (!publishedState && !restoredState) {
      throw new Error("Cannot unpublish safely because "+file.path+" has changed since this update. Restore or review the newer change first.");
    }
  }
  const settings = await rest("site_update_settings","select=setting_key,setting_value,is_public&update_id=eq."+update.id);
  for (const item of settings || []) {
    const liveRows = await rest("site_settings","select=setting_value,is_public&setting_key=eq."+encodeURIComponent(item.setting_key));
    const live = liveRows?.[0];
    const publishedState = Boolean(live) && JSON.stringify(live.setting_value)===JSON.stringify(item.setting_value) && live.is_public===item.is_public;
    const prior:any = (snapshots || []).find((s:any)=>s.snapshot_kind==="setting" && s.target===item.setting_key);
    const restoredState = prior ? (prior.previous_existed===false ? !live : Boolean(live) && JSON.stringify(live.setting_value)===JSON.stringify(prior.previous_value) && live.is_public===prior.previous_is_public) : false;
    if (!publishedState && !restoredState) {
      throw new Error("Cannot unpublish safely because the website setting "+item.setting_key+" has changed since this update.");
    }
  }
}
async function recover(update: any, actorId: string, automatic = false) {
  await assertSafeManualRecovery(update);
  await history(update.id,"recovery_started","running",actorId,{automatic});
  const restore = await restoreFiles(update.id);
  let commitSha: string | null = null;
  if (restore.length) {
    const current = await head();
    const requiredChanges: Array<{path:string;operation:string;content:string|null}> = [];
    // Recovery is idempotent: do not create a second delete/restore commit when
    // the repository already has the exact state recorded in the snapshot.
    for (const change of restore) {
      const live = await currentFile(change.path,current);
      const alreadyRestored = change.operation === "delete"
        ? !live.exists
        : live.exists && live.content === change.content;
      if (!alreadyRestored) requiredChanges.push(change);
    }
    if (requiredChanges.length) {
      commitSha = await makeCommit(current,requiredChanges,`Restore website update: ${update.title}`);
    }
    const verified = await verifyChanges(restore);
    if (!verified) throw new Error("The previous website files could not be verified on GitHub and the live website.");
  }
  await restoreSettings(update.id);
  await rest("site_updates","id=eq."+update.id,"PATCH",{
    status:"rolled_back",last_error:null,updated_at:new Date().toISOString()
  },"return=minimal");
  await history(update.id,"recovery_completed","success",actorId,{automatic,message:commitSha ? "Previous file and setting values were restored." : "The previous file state was already restored; no duplicate commit was needed."},commitSha || undefined);
  return commitSha;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return new Response(null,{status:403,headers:cors});
    return new Response(null,{status:204,headers:{...cors,"Access-Control-Allow-Origin":origin}});
  }
  if (req.method !== "POST") return reply({error:"Method not allowed"},405);
  if (!ALLOWED_ORIGINS.has(origin)) return reply({error:"Origin not allowed"},403);
  if (!PROJECT_URL || !ANON_KEY || !SERVICE_KEY || !GITHUB_TOKEN) return reply({error:"Publishing service is not fully configured. Check its server-side secrets."},500,origin);
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply({error:"Sign-in required."},401,origin);
  let actorId: string | null = null;
  let activeUpdateId: string | null = null;
  let activeAction: string | null = null;
  let shouldAutoRecover = false;
  try {
    const auth = await fetch(PROJECT_URL + "/auth/v1/user",{headers:{apikey:ANON_KEY,Authorization:authorization}});
    if (!auth.ok) return reply({error:"Your sign-in session is invalid or expired."},401,origin);
    const user = await auth.json();
    actorId = user.id;
    const roles = await rest("user_roles","select=id&user_id=eq."+user.id+"&role=eq.admin&limit=1");
    if (!roles?.length) return reply({error:"Administrator access required."},403,origin);
    const body = await req.json();
    activeUpdateId = typeof body?.update_id === "string" ? body.update_id : null;
    const action = body?.action;
    activeAction = typeof action === "string" ? action : null;
    if (action === "prepare") {
      const base = await head();
      return reply({success:true,base_commit_sha:base,message:"Draft baseline captured."},200,origin);
    }
    if (!["publish","recover"].includes(action) || typeof body.update_id !== "string") return reply({error:"Invalid request."},400,origin);
    const rows = await rest("site_updates","select=*&id=eq."+body.update_id+"&limit=1");
    const update = rows?.[0];
    if (!update) return reply({error:"Update draft not found."},404,origin);
    if (action === "recover") {
      if (update.status === "rolled_back") {
        return reply({success:true,already_restored:true,message:"This update has already been restored. No additional changes were made."},200,origin);
      }
      if (!["published","recovery_pending"].includes(update.status)) return reply({error:"Only a published update or an update awaiting recovery can be restored."},409,origin);
      const availableSnapshots = await rest("site_update_snapshots","select=id&update_id=eq."+update.id);
      if (!availableSnapshots?.length) return reply({error:"No recovery snapshot exists for this update, so there is nothing safe to restore."},409,origin);
      const sha = await recover(update,user.id,false);
      return reply({success:true,message:"Recovery completed. Previous website files and settings were restored.",commit_sha:sha},200,origin);
    }
    if (update.status !== "ready") return reply({error:"Check the draft and mark it Ready before publishing."},409,origin);
    let repositoryAccess:any;
    try {
      repositoryAccess = await gh(`/repos/${REPO}`);
    } catch (_) {
      return reply({error:"The configured GitHub token cannot access this repository. Check the GITHUB_ACTIONS_TOKEN secret."},403,origin);
    }
    if (!repositoryAccess?.permissions?.push) {
      return reply({error:"The configured GitHub token needs repository Contents: Read and write permission before it can publish updates."},403,origin);
    }
    const claimed = await rest("site_updates","id=eq."+update.id+"&status=eq.ready","PATCH",{status:"publishing",updated_at:new Date().toISOString(),last_error:null},"return=representation");
    if (!claimed?.length) return reply({error:"This update is already being processed or its status has changed. Refresh the dashboard and try again."},409,origin);
    await history(update.id,"publish_requested","running",user.id,{message:"Administrator requested a production publish."});
    const files = await rest("site_update_files","select=id,path,operation,content,base_blob_sha&update_id=eq."+update.id);
    const settings = await rest("site_update_settings","select=id,setting_key,setting_value,is_public&update_id=eq."+update.id);
    if ((!files?.length) && (!settings?.length)) throw new Error("This update contains no changes.");
    for (const f of files || []) {
      if (!validPath(f.path)) throw new Error("This publisher only supports approved static-site text files: "+f.path);
      if (f.operation === "upsert" && containsSecret(f.content || "")) throw new Error("A possible secret or private credential was detected in "+f.path+". Remove it before publishing.");
    }
    for (const item of settings || []) {
      if (containsSecret(JSON.stringify(item.setting_value))) throw new Error("A possible secret or private credential was detected in setting "+item.setting_key+".");
    }
    let currentHead = await head();
    if (update.base_commit_sha && update.base_commit_sha !== currentHead && files?.length) {
      const comparison = await gh(`/repos/${REPO}/compare/${update.base_commit_sha}...${currentHead}`);
      if (!["ahead","identical"].includes(comparison.status) || comparison.too_large) throw new Error("The draft baseline cannot be safely compared with the current production branch.");
      const changed = new Set((comparison.files || []).map((f:any)=>f.filename));
      const conflicts = (files || []).filter((f:any)=>changed.has("public/" + f.path)).map((f:any)=>f.path);
      if (conflicts.length) throw new Error("Publish conflict: these files changed after this draft was created: "+conflicts.join(", ")+". Recreate or refresh the draft before publishing.");
    }
    // Each publish is a fresh cycle. Replace the previous cycle snapshots so
    // repeated Publish / Unpublish actions always restore the immediately prior version.
    await rest("site_update_snapshots","update_id=eq."+update.id,"DELETE");
    const fileSnapshots:any[] = [];
    for (const file of files || []) {
      const previous = await currentFile(file.path,currentHead);
      fileSnapshots.push({
        update_id:update.id,snapshot_kind:"file",target:file.path,
        previous_operation:previous.exists?"upsert":"delete",
        previous_content:previous.content,previous_value:null
      });
    }
    if (fileSnapshots.length) await rest("site_update_snapshots","","POST",fileSnapshots,"return=minimal");
    // Recheck the branch after snapshots are captured. Unrelated commits can
    // be safely included; changes to any target file stop the publish before
    // settings or production files are modified.
    if (files?.length) {
      const latestHead = await head();
      if (latestHead !== currentHead) {
        const comparison = await gh(`/repos/${REPO}/compare/${currentHead}...${latestHead}`);
        if (!["ahead","identical"].includes(comparison.status) || comparison.too_large) {
          throw new Error("The production branch changed in a way that cannot be compared safely. Refresh the draft and try again.");
        }
        const changedPaths = new Set((comparison.files || []).map((f:any)=>f.filename));
        const conflicts = (files || []).filter((f:any)=>changedPaths.has("public/" + f.path)).map((f:any)=>f.path);
        if (conflicts.length) {
          throw new Error("Publish conflict: these files changed while the draft was being prepared: "+conflicts.join(", ")+". Refresh the draft before publishing.");
        }
        currentHead = latestHead;
      }
    }
    if (settings?.length) {
      shouldAutoRecover = true;
      await applySettings(update.id,settings,user.id);
    }
    let commitSha:string|null = null;
    if (files?.length) {
      // From this point a GitHub write may have reached production even if the
      // network fails before a response arrives, so recovery must be available.
      shouldAutoRecover = true;
      commitSha = await makeCommit(currentHead,files.map((f:any)=>({path:f.path,operation:f.operation,content:f.content})),`Website update: ${update.title}`);
      await history(update.id,"commit_created","success",user.id,{message:"One production commit contains all selected file changes."},commitSha);
    }
    const verified = files?.length ? await verifyChanges(files) : true;
    if (!verified) {
      await rest("site_updates","id=eq."+update.id,"PATCH",{status:"recovery_pending",last_error:"Live deployment did not pass verification within the allowed window.",publish_commit_sha:commitSha,updated_at:new Date().toISOString()},"return=minimal");
      if (update.recovery_mode === "automatic_and_manual" || update.recovery_mode === "automatic_only") {
        try {
          const rollbackSha = await recover({...update,status:"recovery_pending"},user.id,true);
          return reply({success:false,recovered:true,message:"The deployment did not pass verification. The previous version was automatically restored.",commit_sha:commitSha,rollback_commit_sha:rollbackSha},502,origin);
        } catch (recoveryError) {
          await history(update.id,"recovery_failed","error",user.id,{message:String(recoveryError).slice(0,500)});
          await rest("site_updates","id=eq."+update.id,"PATCH",{status:"recovery_pending",last_error:"Automatic recovery needs attention: "+String(recoveryError).slice(0,400)},"return=minimal");
          return reply({success:false,recovery_pending:true,message:"Deployment verification failed and automatic recovery needs attention. Use the recovery control or inspect the update history."},502,origin);
        }
      }
      return reply({success:false,recovery_pending:true,message:"Deployment verification failed. Manual recovery is available."},502,origin);
    }
    await rest("site_updates","id=eq."+update.id,"PATCH",{
      status:"published",publish_commit_sha:commitSha,base_commit_sha:currentHead,
      published_at:new Date().toISOString(),updated_at:new Date().toISOString(),last_error:null
    },"return=minimal");
    await history(update.id,"deploy_verified","success",user.id,{message:files?.length?"Live files match the draft and homepage smoke test passed.":"Settings saved successfully."},commitSha || undefined);
    return reply({success:true,message:files?.length?"Update committed and verified on the live website.":"Website settings saved successfully.",commit_sha:commitSha},200,origin);
  } catch (error) {
    const message = String(error).replace(/(gh[pousr]_[A-Za-z0-9_]{20,}|Bearer\\s+\\S+)/g,"[redacted]").slice(0,900);
    console.error("site-update-publisher:",message);
    if (activeAction === "recover" && activeUpdateId && actorId) {
      try {
        const currentRows = await rest("site_updates","select=status&id=eq."+activeUpdateId+"&limit=1");
        const currentStatus = currentRows?.[0]?.status;
        if (currentStatus !== "rolled_back") {
          await rest("site_updates","id=eq."+activeUpdateId,"PATCH",{last_error:message,updated_at:new Date().toISOString()},"return=minimal");
          await history(activeUpdateId,"recovery_failed","error",actorId,{message});
        }
      } catch (_) {}
      return reply({error:"Recovery could not be completed: "+message},500,origin);
    }
    if (activeUpdateId && actorId) {
      try {
        const currentRows = await rest("site_updates","select=*&id=eq."+activeUpdateId+"&limit=1");
        const currentUpdate = currentRows?.[0];
        const snapshots = await rest("site_update_snapshots","select=id&update_id=eq."+activeUpdateId);
        if (currentUpdate?.status === "publishing" && snapshots?.length && shouldAutoRecover &&
            (currentUpdate.recovery_mode === "automatic_and_manual" || currentUpdate.recovery_mode === "automatic_only")) {
          try {
            await recover(currentUpdate,actorId,true);
            return reply({success:false,recovered:true,message:"Publishing encountered an error. The previous website version and settings were automatically restored."},502,origin);
          } catch (recoveryError) {
            await history(activeUpdateId,"recovery_failed","error",actorId,{message:String(recoveryError).slice(0,500)});
            await rest("site_updates","id=eq."+activeUpdateId,"PATCH",{status:"recovery_pending",last_error:"Automatic recovery needs attention: "+String(recoveryError).slice(0,350),updated_at:new Date().toISOString()},"return=minimal");
            return reply({success:false,recovery_pending:true,message:"Publishing failed and automatic recovery needs attention. Use the manual recovery control."},502,origin);
          }
        }
        await rest("site_updates","id=eq."+activeUpdateId,"PATCH",{status:snapshots?.length && shouldAutoRecover?"recovery_pending":"failed",last_error:message,updated_at:new Date().toISOString()},"return=minimal");
        await history(activeUpdateId,"publish_failed","error",actorId,{message});
      } catch (_) {}
    }
    return reply({error:message},500,origin);
  }});
