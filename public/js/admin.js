/* Secure, RLS-backed admin dashboard. */
(function () {
  const ready = (fn) => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn();
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  ready(async () => {
    const c = window.PCM && window.PCM.supabase;
    const gate = document.getElementById("adminGate");
    const workspace = document.getElementById("adminWorkspace");
    if (!c || !gate || !workspace) return;
    const { data: { user } } = await c.auth.getUser();
    if (!user) {
      gate.textContent = "Please sign in with your administrator account to continue.";
      const link = document.createElement("a"); link.href = "signin.html"; link.textContent = "Go to Sign In"; gate.appendChild(link);
      return;
    }
    const { data: roles, error: roleError } = await c.from("user_roles").select("role").eq("user_id", user.id);
    if (roleError || !(roles || []).some((r) => r.role === "admin")) {
      gate.textContent = "Access denied. This account does not have administrator permissions.";
      return;
    }
    gate.hidden = true;
    workspace.hidden = false;
    document.getElementById("adminIdentity").textContent = user.email || "Administrator";

    const setStatus = (id, message, isError) => {
      const el = document.getElementById(id);
      if (el) { el.textContent = message; el.className = isError ? "admin-message is-error" : "admin-message is-success"; }
    };
    const count = async (table, filters) => {
      let q = c.from(table).select("*", { count: "exact", head: true });
      (filters || []).forEach(([field, op, value]) => { q = q[op](field, value); });
      const { count: n } = await q;
      return n || 0;
    };
    async function loadOverview() {
      const [stories, published, pending, users] = await Promise.all([
        count("stories", [["deleted_at","is",null]]), count("stories", [["published","eq",true],["deleted_at","is",null]]),
        count("comments", [["status","eq","pending"]]), count("profiles")
      ]);
      document.getElementById("statStories").textContent = stories;
      document.getElementById("statPublished").textContent = published;
      document.getElementById("statPending").textContent = pending;
      document.getElementById("statUsers").textContent = users;
    }
    function makeButton(label, action, className) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.className = className || "button button-outline"; b.addEventListener("click", action); return b;
    }

    // Read-only story reader. It fetches a fresh copy and never enters the edit form.
    const storyReader = document.getElementById("adminStoryReader");
    const storyReaderPanel = storyReader.querySelector(".admin-story-reader-panel");
    const storyReaderClose = document.getElementById("adminStoryReaderClose");
    const storyReaderStatus = document.getElementById("adminStoryReaderStatus");
    const storyReaderTitle = document.getElementById("adminStoryReaderTitle");
    const storyReaderExcerpt = document.getElementById("adminStoryReaderExcerpt");
    const storyReaderContent = document.getElementById("adminStoryReaderContent");
    const storyReaderImage = document.getElementById("adminStoryReaderImage");
    let storyReaderPreviousFocus = null;

    // Reader Auto Scroll. This code is staged in Website Updates and is not live until published.
    const autoScrollPlay = document.getElementById("adminReaderAutoScrollPlay");
    const autoScrollPause = document.getElementById("adminReaderAutoScrollPause");
    const autoScrollNote = document.getElementById("adminReaderAutoScrollNote");
    let autoScrollFrame = 0;
    let autoScrollLastTime = 0;
    let autoScrollRunning = false;
    const AUTO_SCROLL_PIXELS_PER_SECOND = 22;

    function stopAutoScroll(message = "Auto Scroll is paused.") {
      autoScrollRunning = false;
      if (autoScrollFrame) cancelAnimationFrame(autoScrollFrame);
      autoScrollFrame = 0;
      autoScrollLastTime = 0;
      if (autoScrollNote) autoScrollNote.textContent = message;
      if (autoScrollPlay) autoScrollPlay.disabled = false;
      if (autoScrollPause) autoScrollPause.disabled = true;
    }

    function autoScrollStep(timestamp) {
      if (!autoScrollRunning || storyReader.hidden || document.hidden) {
        stopAutoScroll(document.hidden ? "Auto Scroll stopped while the page was hidden." : "Auto Scroll is paused.");
        return;
      }
      if (!autoScrollLastTime) autoScrollLastTime = timestamp;
      const elapsed = Math.min((timestamp - autoScrollLastTime) / 1000, 0.08);
      autoScrollLastTime = timestamp;
      const maximum = Math.max(0, storyReaderPanel.scrollHeight - storyReaderPanel.clientHeight);
      if (storyReaderPanel.scrollTop >= maximum - 2) {
        storyReaderPanel.scrollTop = maximum;
        stopAutoScroll("You have reached the end of this story.");
        return;
      }
      storyReaderPanel.scrollTop = Math.min(maximum, storyReaderPanel.scrollTop + AUTO_SCROLL_PIXELS_PER_SECOND * elapsed);
      autoScrollFrame = requestAnimationFrame(autoScrollStep);
    }

    function startAutoScroll() {
      if (storyReader.hidden || document.hidden) return;
      const maximum = Math.max(0, storyReaderPanel.scrollHeight - storyReaderPanel.clientHeight);
      if (storyReaderPanel.scrollTop >= maximum - 2) storyReaderPanel.scrollTop = 0;
      if (maximum <= 0) {
        stopAutoScroll("There is not enough content to scroll yet.");
        return;
      }
      if (autoScrollFrame) cancelAnimationFrame(autoScrollFrame);
      autoScrollRunning = true;
      autoScrollLastTime = 0;
      if (autoScrollNote) autoScrollNote.textContent = "Auto Scroll is playing. Select Pause whenever you want to stop.";
      if (autoScrollPlay) autoScrollPlay.disabled = true;
      if (autoScrollPause) autoScrollPause.disabled = false;
      autoScrollFrame = requestAnimationFrame(autoScrollStep);
    }

    autoScrollPlay?.addEventListener("click", startAutoScroll);
    autoScrollPause?.addEventListener("click", () => stopAutoScroll("Auto Scroll is paused. Select Play to continue."));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && autoScrollRunning) stopAutoScroll("Auto Scroll stopped while the page was hidden.");
    });

    function closeStoryReader() {
      stopAutoScroll("Auto Scroll stopped because the reader was closed.");
      storyReader.hidden = true;
      document.body.classList.remove("admin-story-reader-open");
      if (storyReaderPreviousFocus && typeof storyReaderPreviousFocus.focus === "function") storyReaderPreviousFocus.focus();
    }
    async function openStoryReader(storyId) {
      stopAutoScroll("Auto Scroll stopped because a different story was opened.");
      storyReaderPreviousFocus = document.activeElement;
      storyReader.hidden = false;
      document.body.classList.add("admin-story-reader-open");
      storyReaderTitle.textContent = "Loading story…";
      storyReaderStatus.textContent = "";
      storyReaderExcerpt.hidden = true;
      storyReaderExcerpt.textContent = "";
      storyReaderContent.textContent = "";
      storyReaderImage.hidden = true;
      storyReaderImage.removeAttribute("src");
      storyReaderPanel.focus();
      const { data, error } = await c.from("stories")
        .select("id,title,excerpt,content,image_path,published,upcoming,deleted_at,created_at,published_at")
        .eq("id", storyId).single();
      if (error || !data) {
        storyReaderTitle.textContent = "Story could not be opened";
        storyReaderContent.textContent = error ? error.message : "The story could not be found.";
        return;
      }
      storyReaderTitle.textContent = data.title || "Untitled story";
      const status = data.deleted_at ? "Recently Deleted" : data.published ? "Published" : data.upcoming ? "Upcoming" : "Draft";
      storyReaderStatus.textContent = status + " · Read-only view";
      if (data.excerpt) {
        storyReaderExcerpt.textContent = data.excerpt;
        storyReaderExcerpt.hidden = false;
      }
      if (data.image_path) {
        try {
          const imageUrl = new URL(data.image_path, location.href);
          if (imageUrl.protocol === "https:" || imageUrl.protocol === "http:") {
            storyReaderImage.src = imageUrl.href;
            storyReaderImage.alt = "Cover image for " + (data.title || "story");
            storyReaderImage.hidden = false;
          }
        } catch (_) { /* Ignore invalid or non-URL image paths in the reader. */ }
      }
      storyReaderContent.textContent = data.content || "This story does not have any content yet.";
    }
    storyReaderClose.addEventListener("click", closeStoryReader);
    storyReader.querySelectorAll("[data-reader-close]").forEach((el) => el.addEventListener("click", closeStoryReader));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !storyReader.hidden) closeStoryReader();
    });

    async function loadStories() {
      const publishedTarget = document.getElementById("adminPublishedStories");
      const upcomingTarget = document.getElementById("adminUpcomingStories");
      const draftTarget = document.getElementById("adminDraftStories");
      publishedTarget.textContent = "Loading published stories…";
      upcomingTarget.textContent = "Loading upcoming stories…";
      draftTarget.textContent = "Loading draft stories…";
      const { data, error } = await c.from("stories").select("id,title,slug,published,upcoming,featured,created_at,published_at")
        .is("deleted_at", null).order("created_at", { ascending: false });
      if (error) {
        publishedTarget.textContent = error.message;
        upcomingTarget.textContent = "Stories could not be loaded.";
        draftTarget.textContent = "Stories could not be loaded.";
        return;
      }
      const publishedStories = (data || []).filter((story) => story.published);
      const upcomingStories = (data || []).filter((story) => !story.published && story.upcoming);
      const draftStories = (data || []).filter((story) => !story.published && !story.upcoming);
      document.getElementById("publishedStoryCount").textContent = publishedStories.length;
      document.getElementById("upcomingStoryCount").textContent = upcomingStories.length;
      document.getElementById("draftStoryCount").textContent = draftStories.length;
      const renderStoryRows = (target, stories, emptyMessage) => {
        target.innerHTML = "";
        if (!stories.length) { target.textContent = emptyMessage; return; }
        stories.forEach((story) => {
          const row = document.createElement("article"); row.className = "admin-list-row";
          const details = document.createElement("div");
          const title = document.createElement("strong"); title.textContent = story.title;
          const meta = document.createElement("small");
          const status = story.published ? "Published" : story.upcoming ? "Upcoming" : "Draft";
          meta.textContent = status + (story.featured ? " · Selected for Popular Stories" : "");
          details.append(title, meta);
          const actions = document.createElement("div"); actions.className = "admin-actions";
          actions.append(makeButton("Read", () => openStoryReader(story.id), "button button-primary"));
          actions.append(makeButton("Edit", () => fillStoryForm(story.id)));
          if (story.published) actions.append(makeButton("Move to Upcoming", () => setStoryStatus(story, "upcoming")));
          else if (story.upcoming) actions.append(makeButton("Publish", () => setStoryStatus(story, "published")));
          else actions.append(makeButton("Mark Upcoming", () => setStoryStatus(story, "upcoming")));
          if (story.published || story.upcoming) actions.append(makeButton("Move to Draft", () => setStoryStatus(story, "draft")));
          if (story.published) actions.append(makeButton(story.featured ? "Remove from Popular" : "Add to Popular", () => togglePopular(story), "button button-outline"));
          actions.append(makeButton("Move to Trash", () => deleteStory(story), "button button-danger"));
          row.append(details, actions); target.appendChild(row);
        });
      };
      renderStoryRows(publishedTarget, publishedStories, "No published stories yet.");
      renderStoryRows(upcomingTarget, upcomingStories, "No upcoming stories yet. Mark a draft as Upcoming to show its preview to readers.");
      renderStoryRows(draftTarget, draftStories, "No drafts yet. New stories saved as Draft will appear here.");
    }
    async function fillStoryForm(id) {
      const { data, error } = await c.from("stories").select("*").eq("id", id).single();
      if (error) return setStatus("storyMessage", error.message, true);
      document.getElementById("storyId").value = data.id;
      document.getElementById("storyTitle").value = data.title;
      document.getElementById("storyExcerpt").value = data.excerpt || "";
      document.getElementById("storyContent").value = data.content;
      document.getElementById("storyImageUrl").value = /^https?:\/\//i.test(data.image_path || "") ? data.image_path : "";
      document.getElementById("storyFeatured").checked = data.featured;
      document.getElementById("storyStatus").value = data.published ? "published" : data.upcoming ? "upcoming" : "draft";
      document.getElementById("storyFormHeading").textContent = "Editing: " + data.title;
      document.getElementById("storySubmitButton").textContent = "Save Changes";
      document.getElementById("cancelStoryEdit").hidden = false;
      updateImagePreview();
      setStatus("storyMessage", "You are editing this existing story. Saving will update it, not create another story.", false);
      document.getElementById("storyForm").scrollIntoView({ behavior: "smooth", block: "start" });
    }
    const imageUrlInput = document.getElementById("storyImageUrl");
    const previewWrap = document.getElementById("storyImagePreviewWrap");
    const previewImage = document.getElementById("storyImagePreview");
    const previewMessage = document.getElementById("storyImagePreviewMessage");
    function isBloggerImageUrl(value) {
      try {
        const parsed = new URL(value);
        const host = parsed.hostname.toLowerCase();
        const allowedHost = host === "blogger.googleusercontent.com" ||
          host.endsWith(".blogger.googleusercontent.com") ||
          host === "blogspot.com" || host.endsWith(".blogspot.com") ||
          host === "googleusercontent.com" || host.endsWith(".googleusercontent.com");
        return parsed.protocol === "https:" && allowedHost;
      } catch (_) { return false; }
    }
    function updateImagePreview() {
      const value = imageUrlInput.value.trim();
      previewImage.removeAttribute("src");
      previewWrap.hidden = true;
      if (!value) return;
      if (!isBloggerImageUrl(value)) {
        previewMessage.textContent = "Enter a secure direct Blogger image URL to preview it.";
        previewWrap.hidden = false;
        previewImage.hidden = true;
        return;
      }
      previewImage.hidden = false;
      previewMessage.textContent = "Loading image preview…";
      previewWrap.hidden = false;
      previewImage.onload = () => { previewMessage.textContent = "Image preview ready."; };
      previewImage.onerror = () => { previewMessage.textContent = "The image could not be loaded. Check that the URL is a public, direct image link."; };
      previewImage.src = value;
    }

    imageUrlInput.addEventListener("input", updateImagePreview);
    imageUrlInput.addEventListener("change", updateImagePreview);

    // Offline, whole-text story description suggestions. Nothing is saved until the admin saves the story.
    const generateDescriptionsButton = document.getElementById("generateStoryDescriptions");
    const descriptionOptions = document.getElementById("descriptionOptions");
    const descriptionMessage = document.getElementById("descriptionGeneratorMessage");
    const useDescriptionButton = document.getElementById("useStoryDescription");
    let selectedDescription = "";
    function clearDescriptionSuggestions(message) {
      selectedDescription = "";
      descriptionOptions.replaceChildren();
      useDescriptionButton.hidden = true;
      descriptionMessage.textContent = message || "";
      descriptionMessage.className = "admin-message";
    }
    generateDescriptionsButton.addEventListener("click", () => {
      const storyText = document.getElementById("storyContent").value.trim();
      const storyTitle = document.getElementById("storyTitle").value.trim();
      if (!storyText) {
        clearDescriptionSuggestions("Paste the complete story first, then generate its description options.");
        return;
      }
      if (!window.PCMStoryDescriptionGenerator) {
        clearDescriptionSuggestions("The description generator did not load. Refresh the page and try again.");
        return;
      }
      generateDescriptionsButton.disabled = true;
      generateDescriptionsButton.textContent = "Analysing story…";
      clearDescriptionSuggestions("");
      try {
        const result = window.PCMStoryDescriptionGenerator.generate(storyTitle, storyText);
        if (!result.options || !result.options.length) {
          clearDescriptionSuggestions(result.message || "There is not enough story text to create descriptions.");
          return;
        }
        result.options.forEach((option, index) => {
          const label = document.createElement("label");
          label.className = "description-option";
          const radio = document.createElement("input");
          radio.type = "radio";
          radio.name = "generatedStoryDescription";
          radio.value = String(index);
          radio.checked = index === 0;
          const text = document.createElement("span");
          text.textContent = option;
          radio.addEventListener("change", () => { selectedDescription = option; });
          label.append(radio, text);
          descriptionOptions.appendChild(label);
        });
        selectedDescription = result.options[0];
        descriptionMessage.textContent = result.message || "Choose the description you prefer.";
        useDescriptionButton.hidden = false;
      } catch (error) {
        clearDescriptionSuggestions("The description could not be generated. Please check the story text and try again.");
      } finally {
        generateDescriptionsButton.disabled = false;
        generateDescriptionsButton.textContent = "Generate 3 options";
      }
    });
    useDescriptionButton.addEventListener("click", () => {
      if (!selectedDescription) return;
      const excerptField = document.getElementById("storyExcerpt");
      excerptField.value = selectedDescription;
      excerptField.dispatchEvent(new Event("input", { bubbles: true }));
      excerptField.focus();
      descriptionMessage.textContent = "Selected description added to the Short Description field. You can edit it before saving.";
    });
    document.getElementById("storyContent").addEventListener("input", () => {
      if (descriptionOptions.childElementCount) clearDescriptionSuggestions("Story text changed. Generate new options so the descriptions match the updated story.");
    });
    document.getElementById("storyTitle").addEventListener("input", () => {
      if (descriptionOptions.childElementCount) clearDescriptionSuggestions("Story title changed. Generate new options to include the updated title.");
    });

    function slugify(value) {
      return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    }
    async function togglePopular(story) {
      const next = !story.featured;
      const { error } = await c.from("stories").update({
        featured: next,
        updated_at: new Date().toISOString()
      }).eq("id", story.id).is("deleted_at", null);
      if (error) return alert("Popular Stories setting could not be updated: " + error.message);
      await loadStories();
    }

    async function requestStoryPageBuild() {
      const { data, error } = await c.functions.invoke("trigger-story-page-build", { body: {} });
      if (error) throw error;
      return data;
    }
    async function setStoryStatus(story, status) {
      const nextPublished = status === "published";
      const nextUpcoming = status === "upcoming";
      const wasPublic = Boolean(story.published);
      const nextPublishedAt = story.published_at || (nextPublished ? new Date().toISOString() : null);
      const { error } = await c.from("stories").update({
        published: nextPublished, upcoming: nextUpcoming, published_at: nextPublishedAt,
        updated_at: new Date().toISOString()
      }).eq("id", story.id).is("deleted_at", null);
      if (error) return alert("Story status could not be changed: " + error.message);
      let message = status === "published" ? "Story published." : status === "upcoming" ? "Story moved to Upcoming." : "Story moved to Draft.";
      if (wasPublic || nextPublished) {
        try { await requestStoryPageBuild(); message += " Public story pages and the sitemap are refreshing."; }
        catch (buildError) { message += " The static page refresh could not be started: " + (buildError.message || "Unknown error"); }
      }
      alert(message);
      await Promise.all([loadStories(), loadOverview()]);
    }
    async function deleteStory(story) {
      if (!confirm(`Move "${story.title}" to Recently Deleted? You can restore it later.`)) return;
      const { data: { user: adminUser } } = await c.auth.getUser();
      const { error } = await c.from("stories").update({
        deleted_at: new Date().toISOString(),
        deleted_by: adminUser ? adminUser.id : null,
        updated_at: new Date().toISOString()
      }).eq("id", story.id).is("deleted_at", null);
      if (error) return alert(error.message);
      let message = "Story moved to Recently Deleted.";
      if (story.published) {
        try { await requestStoryPageBuild(); message += " Public story pages and the sitemap are refreshing."; }
        catch (buildError) { message += " The automatic page refresh could not be started: " + (buildError.message || "Unknown error"); }
      }
      alert(message);
      await Promise.all([loadStories(), loadOverview()]);
    }

    async function loadTrash() {
      const target = document.getElementById("adminTrash");
      target.textContent = "Loading recently deleted stories…";
      const { data, error } = await c.from("stories")
        .select("id,title,slug,published,deleted_at")
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false });
      if (error) { target.textContent = error.message; return; }
      target.innerHTML = "";
      if (!data.length) { target.textContent = "Recently deleted stories will appear here."; return; }
      data.forEach((story) => {
        const row = document.createElement("article"); row.className = "admin-list-row";
        const details = document.createElement("div");
        const title = document.createElement("strong"); title.textContent = story.title;
        const meta = document.createElement("small");
        meta.textContent = (story.published ? "Was published" : "Was a draft") +
          " · Moved to trash " + new Date(story.deleted_at).toLocaleString();
        details.append(title, meta);
        const actions = document.createElement("div"); actions.className = "admin-actions";
        actions.append(
          makeButton("Read", () => openStoryReader(story.id), "button button-outline"),
          makeButton("Restore", () => restoreStory(story), "button button-primary"),
          makeButton("Delete Permanently", () => permanentlyDeleteStory(story), "button button-danger")
        );
        row.append(details, actions); target.appendChild(row);
      });
    }

    async function permanentlyDeleteStory(story) {
      const confirmed = confirm(`Permanently delete "${story.title}"? This cannot be undone. The story will be removed from the website database and its current private backup files.`);
      if (!confirmed) return;
      const typed = prompt(`To confirm permanent deletion, type DELETE for "${story.title}".`);
      if (typed !== "DELETE") return alert("Permanent deletion cancelled. The confirmation text did not match.");
      const { error } = await c.from("stories").delete().eq("id", story.id).not("deleted_at", "is", null);
      if (error) return alert("The story could not be permanently deleted: " + error.message);
      let message = "Story permanently deleted from the website. Its private backup files are queued for removal by the backup service (normally within five minutes).";
      try { await requestStoryPageBuild(); message += " Published story pages and the sitemap are being refreshed."; }
      catch (buildError) { message += " The static page refresh could not be started: " + (buildError.message || "Unknown error"); }
      alert(message);
      await Promise.all([loadTrash(), loadStories(), loadOverview()]);
    }

    async function restoreStory(story) {
      const { error } = await c.from("stories").update({
        deleted_at: null, deleted_by: null, updated_at: new Date().toISOString()
      }).eq("id", story.id).not("deleted_at", "is", null);
      if (error) return alert(error.message);
      let message = "Story restored.";
      if (story.published) {
        try { await requestStoryPageBuild(); message += " Public story pages and the sitemap are refreshing."; }
        catch (buildError) { message += " The automatic page refresh could not be started: " + (buildError.message || "Unknown error"); }
      }
      alert(message);
      await Promise.all([loadTrash(), loadStories(), loadOverview()]);
    }
    document.getElementById("storyForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const id = document.getElementById("storyId").value;
      const title = document.getElementById("storyTitle").value.trim();
      const excerpt = document.getElementById("storyExcerpt").value.trim();
      const content = document.getElementById("storyContent").value.trim();
      const featured = document.getElementById("storyFeatured").checked;
      const status = document.getElementById("storyStatus").value;
      const published = status === "published";
      const upcoming = status === "upcoming";
      if (!title || !content) return setStatus("storyMessage", "Title and story content are required.", true);
      const { data: { user: currentUser } } = await c.auth.getUser();
      let existingStory = null;
      if (id) {
        const { data, error } = await c.from("stories").select("published_at,published").eq("id", id).single();
        if (error) return setStatus("storyMessage", "The existing publication date could not be checked: " + error.message, true);
        existingStory = data;
      }
      const baseSlug = slugify(title) || "story";
      const firstPublishedAt = existingStory?.published_at || (published ? new Date().toISOString() : null);
      const payload = { title, slug: baseSlug + "-" + (id ? id.slice(0, 6) : crypto.randomUUID().slice(0, 6)), excerpt, content, featured, published, upcoming, published_at: firstPublishedAt, updated_at: new Date().toISOString() };
      const imageUrl = document.getElementById("storyImageUrl").value.trim();
      if (imageUrl) {
        let parsedImageUrl;
        try { parsedImageUrl = new URL(imageUrl); } catch (_) {
          return setStatus("storyMessage", "Enter a valid direct Blogger image URL.", true);
        }
        if (!isBloggerImageUrl(imageUrl)) {
          return setStatus("storyMessage", "Please use a secure direct image URL hosted by Blogger.", true);
        }
        payload.image_path = parsedImageUrl.href;
      } else if (!id) {
        payload.image_path = null;
      }
      let result;
      if (id) result = await c.from("stories").update(payload).eq("id", id);
      else result = await c.from("stories").insert({ ...payload, created_by: currentUser.id });
      if (result.error) return setStatus("storyMessage", result.error.message, true);
      let saveMessage = id ? "Story updated." : "Story created.";
      if (published || existingStory?.published) {
        try {
          await requestStoryPageBuild();
          saveMessage += " Static story pages are being refreshed now.";
        } catch (buildError) {
          saveMessage += " Automatic page refresh could not be started: " + (buildError.message || "Unknown error");
        }
      }
      setStatus("storyMessage", saveMessage, false);
      event.target.reset();
      clearDescriptionSuggestions("Story saved. You can generate descriptions for your next story.");
      document.getElementById("storyId").value = "";
      document.getElementById("storyFormHeading").textContent = "Add a story";
      document.getElementById("storySubmitButton").textContent = "Save Story";
      document.getElementById("cancelStoryEdit").hidden = true;
      updateImagePreview();
      await Promise.all([loadStories(), loadOverview()]);
    });
    document.getElementById("cancelStoryEdit").addEventListener("click", () => document.getElementById("resetStoryForm").click());
    document.getElementById("resetStoryForm").addEventListener("click", () => {
      document.getElementById("storyForm").reset();
      clearDescriptionSuggestions("Paste a story and generate fresh description options whenever you are ready.");
      document.getElementById("storyId").value = "";
      document.getElementById("storyFormHeading").textContent = "Add a story";
      document.getElementById("storySubmitButton").textContent = "Save Story";
      document.getElementById("cancelStoryEdit").hidden = true;
      updateImagePreview();
      setStatus("storyMessage", "", false);
    });
    let commentFilter = "pending";
    let commentOffset = 0;
    const commentPageSize = 50;
    async function loadComments(reset = true) {
      const target = document.getElementById("adminComments");
      const loadMoreButton = document.getElementById("loadMoreComments");
      if (reset) {
        commentOffset = 0;
        target.textContent = "Loading comments…";
        loadMoreButton.hidden = true;
      } else {
        loadMoreButton.disabled = true;
        loadMoreButton.textContent = "Loading…";
      }
      const filters = {
        pending: [["status", "eq", "pending"]],
        approved: [["status", "eq", "approved"]],
        rejected: [["status", "eq", "rejected"]],
        all: []
      };
      const [pendingCount, approvedCount, rejectedCount, allCount] = await Promise.all([
        count("comments", filters.pending), count("comments", filters.approved),
        count("comments", filters.rejected), count("comments", [])
      ]);
      const counts = { pending: pendingCount, approved: approvedCount, rejected: rejectedCount, all: allCount };
      document.getElementById("commentPendingCount").textContent = counts.pending;
      document.getElementById("commentApprovedCount").textContent = counts.approved;
      document.getElementById("commentRejectedCount").textContent = counts.rejected;
      document.getElementById("commentAllCount").textContent = counts.all;
      document.querySelectorAll("[data-comment-filter]").forEach((button) => {
        const active = button.dataset.commentFilter === commentFilter;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      let query = c.from("comments").select("id,user_id,story_id,content,status,created_at")
        .order("created_at", { ascending: false }).range(commentOffset, commentOffset + commentPageSize - 1);
      if (commentFilter !== "all") query = query.eq("status", commentFilter);
      const { data, error } = await query;
      loadMoreButton.disabled = false;
      loadMoreButton.textContent = "Load more comments";
      if (error) {
        if (reset) target.textContent = error.message;
        else alert("More comments could not be loaded: " + error.message);
        return;
      }
      const visible = data || [];
      if (reset) target.innerHTML = "";
      if (!visible.length && reset) {
        target.textContent = ({
          pending: "No comments are waiting for review.",
          approved: "No approved comments to display yet.",
          rejected: "No rejected comments to display.",
          all: "No comments have been submitted yet."
        })[commentFilter] || "No comments have been submitted yet.";
      }
      if (visible.length) {
        const userIds = [...new Set(visible.map((item) => item.user_id))];
        const storyIds = [...new Set(visible.map((item) => item.story_id))];
        const [{ data: profiles, error: profileError }, { data: stories, error: storyError }] = await Promise.all([
          userIds.length ? c.from("profiles").select("id,display_name").in("id", userIds) : Promise.resolve({ data: [], error: null }),
          storyIds.length ? c.from("stories").select("id,title").in("id", storyIds) : Promise.resolve({ data: [], error: null })
        ]);
        if (profileError || storyError) {
          if (reset) target.textContent = "Comment details could not be loaded. Please refresh and try again.";
          else alert("Comment details for the next page could not be loaded.");
          return;
        }
        const names = new Map((profiles || []).map((item) => [item.id, item.display_name]));
        const titles = new Map((stories || []).map((item) => [item.id, item.title]));
        visible.forEach((item) => {
          const row = document.createElement("article"); row.className = "admin-list-row";
          const details = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = (names.get(item.user_id) || "Reader") + " · " + (titles.get(item.story_id) || "Story");
          const body = document.createElement("p"); body.textContent = item.content;
          const meta = document.createElement("small");
          meta.textContent = item.status.charAt(0).toUpperCase() + item.status.slice(1) + " · " + new Date(item.created_at).toLocaleString();
          details.append(title, body, meta);
          const actions = document.createElement("div"); actions.className = "admin-actions";
          if (item.status !== "approved") actions.append(makeButton("Approve", () => moderate(item.id, "approved")));
          if (item.status !== "rejected") actions.append(makeButton("Reject", () => moderate(item.id, "rejected"), "button button-outline"));
          actions.append(makeButton("Delete", async () => {
            if (!confirm("Delete this comment? This cannot be undone.")) return;
            const { error: deleteError } = await c.from("comments").delete().eq("id", item.id);
            if (deleteError) alert(deleteError.message);
            else { await loadComments(); await loadOverview(); }
          }, "button button-danger"));
          row.append(details, actions); target.appendChild(row);
        });
      }
      commentOffset += visible.length;
      loadMoreButton.hidden = visible.length < commentPageSize;
    }
    async function moderate(id, status) {
      const { error } = await c.from("comments").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) return alert(error.message);
      await Promise.all([loadComments(), loadOverview()]);
    }
    async function loadUsers() {
      const target = document.getElementById("adminUsers");
      target.textContent = "Loading profiles…";
      const { data, error } = await c.from("profiles").select("id,display_name,created_at").order("created_at", { ascending: false }).limit(200);
      if (error) { target.textContent = error.message; return; }
      target.innerHTML = "";
      if (!data.length) { target.textContent = "No registered profiles yet."; return; }
      data.forEach((p) => {
        const row = document.createElement("article"); row.className = "admin-list-row";
        const name = document.createElement("strong"); name.textContent = p.display_name;
        const date = document.createElement("small"); date.textContent = "Joined " + new Date(p.created_at).toLocaleDateString();
        row.append(name, date); target.appendChild(row);
      });
    }
    document.getElementById("loadMoreComments").addEventListener("click", () => loadComments(false));
    document.querySelectorAll("[data-comment-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        commentFilter = button.dataset.commentFilter;
        loadComments();
      });
    });
    document.querySelectorAll("[data-admin-view]").forEach((button) => button.addEventListener("click", () => {
      document.querySelectorAll("[data-admin-view]").forEach((b) => b.classList.toggle("active", b === button));
      document.querySelectorAll(".admin-view").forEach((section) => { section.hidden = section.id !== "view-" + button.dataset.adminView; });
      if (button.dataset.adminView === "stories") loadStories();
      if (button.dataset.adminView === "trash") loadTrash();
      if (button.dataset.adminView === "comments") loadComments();
      if (button.dataset.adminView === "users") loadUsers();
    }));
    document.getElementById("adminSignOut").addEventListener("click", async () => { await c.auth.signOut(); location.href = "index.html"; });
    await Promise.all([loadOverview(), loadStories()]);
  });
})();