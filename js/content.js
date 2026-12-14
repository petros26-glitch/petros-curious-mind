/* Public story browsing and reading for Petros Curious Mind. */
(function () {
  const ready = (fn) => document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn();
  const client = () => window.PCM && window.PCM.supabase;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));

  const storyShareUrl = (story) => new URL("stories/" + encodeURIComponent(story.slug || story.id) + "/", window.location.origin + "/").href;
  const shareStory = async (title, url, statusElement) => {
    const shareData = { title: title + " | Petros Curious Mind", text: "Read this story on Petros Curious Mind:", url };
    if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
      try { await navigator.share(shareData); return; }
      catch (error) { if (error && error.name === "AbortError") return; }
    }
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      if (statusElement) statusElement.textContent = "Story link copied.";
    } catch (_) {
      if (statusElement) statusElement.textContent = "Sharing is unavailable here. Copy the story link from your browser address bar.";
    }
  };
  const imageUrl = (path) => {
    const value = String(path || "").trim();
    if (!value) return "";
    if (/^\/\//.test(value)) return "https:" + value;
    if (/^https?:\/\//i.test(value)) return value;
    return "";
  };
  const resizeBloggerImage = (url, size) => {
    if (!url) return "";
    try {
      const parsed = new URL(url);
      if (parsed.hostname === "blogger.googleusercontent.com" ||
          parsed.hostname.endsWith(".blogger.googleusercontent.com") ||
          parsed.hostname === "blogspot.com" ||
          parsed.hostname.endsWith(".blogspot.com") ||
          parsed.hostname === "googleusercontent.com" ||
          parsed.hostname.endsWith(".googleusercontent.com")) {
        parsed.pathname = parsed.pathname.replace(/\/s\d+\//i, "/s" + size + "/");
      }
      return parsed.href;
    } catch (_) { return url; }
  };
  const addImageFallback = (image, extraClass = "") => {
    image.addEventListener("error", () => {
      const placeholder = document.createElement("div");
      placeholder.className = ("story-art " + extraClass).trim();
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.textContent = "✧";
      image.replaceWith(placeholder);
    }, { once: true });
  };

  const compactDescription = (value) => {
    const text = String(value || "Discover the story behind this tale.").replace(/\s+/g, " ").trim();
    if (text.length <= 170) return text;
    const sentenceEnd = text.slice(0, 170).search(/[.!?](?:\s|$)/);
    if (sentenceEnd >= 85) return text.slice(0, sentenceEnd + 1);
    return text.slice(0, 167).replace(/\s+\S*$/, "") + "…";
  };
  const card = (story, eager = false) => {
    const article = document.createElement("article");
    article.className = "story-card";
    const image = resizeBloggerImage(imageUrl(story.image_path), 480);
    const shortDescription = compactDescription(story.excerpt);
    if (image) {
      const cover = document.createElement("img");
      cover.className = "story-image";
      cover.width = 480;
      cover.height = 360;
      cover.src = image;
      cover.alt = story.title || "Story cover";
      cover.loading = eager ? "eager" : "lazy";
      cover.decoding = "async";
      cover.referrerPolicy = "no-referrer";
      if (eager) cover.fetchPriority = "high";
      addImageFallback(cover);
      article.appendChild(cover);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "story-art";
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.textContent = "✧";
      article.appendChild(placeholder);
    }
    const content = document.createElement("div");
    content.className = "story-card-content";
    const heading = document.createElement("h3");
    heading.textContent = story.title || "Untitled story";
    const description = document.createElement("p");
    description.textContent = shortDescription;
    const actions = document.createElement("div");
    actions.className = "story-card-actions";
    const read = document.createElement("a");
    read.className = "read-story";
    read.href = "stories/" + encodeURIComponent(story.slug || story.id) + "/";
    read.textContent = "Read Story";
    const share = document.createElement("button");
    share.className = "button button-outline story-share-button";
    share.type = "button";
    share.dataset.shareTitle = story.title || "A story";
    share.dataset.shareUrl = storyShareUrl(story);
    share.textContent = "Share";
    const shareStatus = document.createElement("span");
    shareStatus.className = "story-share-status";
    shareStatus.setAttribute("role", "status");
    shareStatus.setAttribute("aria-live", "polite");
    actions.append(read, share, shareStatus);
    content.append(heading, description, actions);
    article.appendChild(content);
    return article;
  };
  const upcomingCard = (story, eager = false) => {
    const article = document.createElement("article");
    article.className = "story-card upcoming-story-card";
    const image = resizeBloggerImage(imageUrl(story.image_path), 800);
    if (image) {
      const cover = document.createElement("img");
      cover.className = "story-image";
      cover.width = 800;
      cover.height = 600;
      cover.src = image;
      cover.alt = story.title || "Upcoming story cover";
      cover.loading = eager ? "eager" : "lazy";
      cover.decoding = "async";
      cover.referrerPolicy = "no-referrer";
      addImageFallback(cover);
      article.appendChild(cover);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "story-art";
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.textContent = "✧";
      article.appendChild(placeholder);
    }
    const content = document.createElement("div");
    content.className = "story-card-content";
    const category = document.createElement("span");
    category.className = "story-category";
    category.textContent = "Coming Soon";
    const heading = document.createElement("h3");
    heading.textContent = story.title || "Upcoming story";
    const description = document.createElement("p");
    description.textContent = compactDescription(story.excerpt);
    content.append(category, heading, description);
    article.appendChild(content);
    return article;
  };
  const showEmpty = (target, message) => {
    target.innerHTML = "";
    const p = document.createElement("p");
    p.className = "empty-state";
    p.textContent = message;
    target.appendChild(p);
  };
  async function loadGrid(target, query, emptyMessage) {
    const c = client();
    if (!c || !target) return;
    const { data, error } = await query;
    if (error) return showEmpty(target, "Stories could not be loaded right now. Please refresh and try again.");
    target.innerHTML = "";
    if (!data || !data.length) return showEmpty(target, emptyMessage);
    data.forEach((story) => target.appendChild(card(story)));
  }
  function renderGrid(target, stories, emptyMessage) {
    if (!target) return;
    target.innerHTML = "";
    if (!stories.length) return showEmpty(target, emptyMessage);
    stories.forEach((story) => target.appendChild(card(story, false)));
  }
  function wireSearch(stories) {
    const input = document.getElementById("storySearchInput");
    const results = document.getElementById("storySearchResults");
    const all = document.getElementById("storiesGrid");
    if (!input || !results) return;
    input.addEventListener("input", () => {
      const term = input.value.trim().toLocaleLowerCase();
      results.innerHTML = "";
      if (!term) { results.hidden = true; if (all) all.hidden = false; return; }
      results.hidden = false; if (all) all.hidden = true;
      const matches = stories.filter((story) =>
        [story.title, story.excerpt, story.content].join(" ").toLocaleLowerCase().includes(term)
      ).slice(0, 40);
      if (!matches.length) return showEmpty(results, "No stories matched your search. Try another word or title.");
      matches.forEach((story) => results.appendChild(card(story)));
    });
  }
  async function loadPublicStories() {
    const c = client();
    if (!c) {
      ["recentStoriesGrid", "popularStoriesGrid", "upcomingStoriesGrid", "storiesGrid", "storySearchResults"].forEach((id) => {
        const target = document.getElementById(id);
        if (target) showEmpty(target, "The story service is unavailable right now. Please refresh and try again.");
      });
      return;
    }
    const fields = "id,title,slug,excerpt,content,image_path,featured,views,likes_count,created_at,published_at";
    const [{ data, error }, { data: upcomingStories, error: upcomingError }] = await Promise.all([
      c.from("stories").select(fields).eq("published", true).is("deleted_at", null)
        .order("published_at", { ascending: false }),
      c.from("upcoming_story_teasers").select("id,title,excerpt,image_path,created_at")
        .order("created_at", { ascending: false })
    ]);
    if (error) {
      // Keep the generator-rendered published links visible for readers and crawlers.
      // The homepage grids and search still show a clear service error.
      ["recentStoriesGrid", "popularStoriesGrid", "storySearchResults"].forEach((id) => {
        const target = document.getElementById(id);
        if (target) showEmpty(target, "Stories could not be loaded right now. Please refresh and try again.");
      });
      return;
    }
    const stories = data || [];
    const upcomingTarget = document.getElementById("upcomingStoriesGrid");
    if (upcomingTarget) {
      upcomingTarget.innerHTML = "";
      if (upcomingError) showEmpty(upcomingTarget, "Upcoming stories could not be loaded right now.");
      else if (!upcomingStories || !upcomingStories.length) showEmpty(upcomingTarget, "New story previews will appear here soon.");
      else upcomingStories.forEach((story, index) => upcomingTarget.appendChild(upcomingCard(story, index === 0)));
    }
    renderGrid(document.getElementById("recentStoriesGrid"), stories.slice(0, 3), "New stories will appear here as they are added.");
    renderGrid(document.getElementById("popularStoriesGrid"), stories.filter((story) => story.featured).slice(0, 3),
      "Popular stories will appear here. The administrator can select them from the dashboard.");
    renderGrid(document.getElementById("storiesGrid"), stories, "There are no stories available to read just yet.");
    wireSearch(stories);
  }

  async function loadStoryPage() {
    const c = client();
    const root = document.getElementById("storyDetail");
    if (!root) return;
    const wireDetailImageFallback = () => {
      const image = root.querySelector(".story-detail-image");
      if (image) addImageFallback(image, "story-detail-placeholder");
    };
    // Keep the pre-rendered cover safe even when the live story service is unavailable.
    wireDetailImageFallback();
    // Generated story pages already contain the complete published article.
    // Keep that server-rendered content visible if the live API is unavailable.
    if (!c) return;
    const params = new URLSearchParams(location.search);
    const id = params.get("id");
    const slug = params.get("slug") || root.dataset.storySlug;
    if (!id && !slug) return;
    const { data: story, error } = await c.from("stories")
      .select("id,title,slug,excerpt,content,image_path,views,published_at")
      .eq("published", true).is("deleted_at", null).eq(slug ? "slug" : "id", slug || id).maybeSingle();
    if (error || !story) return;
    const image = resizeBloggerImage(imageUrl(story.image_path), 640);
    const pageUrl = window.location.href;
    document.title = story.title + " | Petros Curious Mind";
    const rawDescription = (story.excerpt || story.content || "Read this folklore story at Petros Curious Mind.")
      .replace(/\s+/g, " ").trim();
    const sentenceEnd = rawDescription.slice(0, 160).search(/[.!?](?:\s|$)/);
    const description = rawDescription.length <= 160 ? rawDescription :
      (sentenceEnd >= 85 ? rawDescription.slice(0, sentenceEnd + 1) :
        rawDescription.slice(0, 159).replace(/\s+\S*$/, "") + "…");
    const descriptionMeta = document.head.querySelector('meta[name="description"]');
    if (descriptionMeta) descriptionMeta.content = description;
    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = pageUrl;
    const breadcrumbCurrent = document.querySelector("[data-breadcrumb-current]");
    if (breadcrumbCurrent) {
      breadcrumbCurrent.textContent = story.title;
      breadcrumbCurrent.setAttribute("aria-current", "page");
    }
    root.innerHTML = `
      ${image ? `<img class="story-detail-image" src="${escapeHtml(image)}" alt="${escapeHtml(story.title)}" width="640" height="960" loading="eager" fetchpriority="high" decoding="async">` : '<div class="story-art story-detail-placeholder" aria-hidden="true">✧</div>'}
      <h1>${escapeHtml(story.title)}</h1>
      ${story.excerpt ? `<p class="story-detail-excerpt">${escapeHtml(story.excerpt)}</p>` : ""}
      <div class="story-detail-meta">Published ${story.published_at ? new Date(story.published_at).toLocaleDateString() : ""}</div>
      <div class="story-detail-content">${escapeHtml(story.content).replace(/\n/g, "<br>")}</div>
      <section class="story-share" aria-label="Share this story"><h2>Share this story</h2><p>Choose where you want to share this story, or copy its link.</p><div class="story-share-actions"><button type="button" class="button button-primary" id="nativeShareStory">Share</button><button type="button" class="button button-outline" id="copyShareStory">Copy link</button></div><p id="shareStoryMessage" role="status" aria-live="polite"></p></section>
      <div class="story-reactions"><button type="button" id="likeStory" class="button button-outline">♡ Like</button><button type="button" id="saveStory" class="button button-outline">☆ Save Story</button><span id="likeMessage" role="status"></span><span id="saveMessage" role="status"></span></div>
`;
    wireDetailImageFallback();

    const detailShareUrl = new URL("/stories/" + encodeURIComponent(story.slug || story.id) + "/", window.location.origin).href;
    const nativeShareButton = document.getElementById("nativeShareStory");
    const copyShareButton = document.getElementById("copyShareStory");
    const shareStoryMessage = document.getElementById("shareStoryMessage");
    if (nativeShareButton) nativeShareButton.addEventListener("click", () => shareStory(story.title, detailShareUrl, shareStoryMessage));
    if (copyShareButton) copyShareButton.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(detailShareUrl);
        shareStoryMessage.textContent = "Story link copied.";
      } catch (_) {
        shareStoryMessage.textContent = "Copy is unavailable in this browser. Use Share instead.";
      }
    });

    await loadComments(c, story.id);
    const likeButton = document.getElementById("likeStory");
    const likeMessage = document.getElementById("likeMessage");
    const { data: { user: currentReader } } = await c.auth.getUser();
    let alreadyLiked = false;
    if (currentReader) {
      const { data: ownLike } = await c.from("likes").select("id").eq("story_id", story.id).eq("user_id", currentReader.id).maybeSingle();
      alreadyLiked = Boolean(ownLike);
    }
    likeButton.textContent = alreadyLiked ? "♥ Liked" : "♡ Like";
    likeButton.addEventListener("click", async () => {
      const { data: { user } } = await c.auth.getUser();
      if (!user) {
        likeMessage.innerHTML = 'Please <a href="/signin.html">sign in</a> or <a href="https://petroscuriousmind.name.ng/signup.html">create a free account</a> to like this story.';
        return;
      }
      const { data: existing } = await c.from("likes").select("id").eq("story_id", story.id).eq("user_id", user.id).maybeSingle();
      if (existing) {
        const { error: removeError } = await c.from("likes").delete().eq("id", existing.id);
        if (removeError) return likeMessage.textContent = removeError.message;
        likeButton.textContent = "♡ Like";
        likeMessage.textContent = "Like removed.";
      } else {
        const { error: addError } = await c.from("likes").insert({ story_id: story.id, user_id: user.id });
        if (addError) return likeMessage.textContent = addError.message;
        likeButton.textContent = "♥ Liked";
        likeMessage.textContent = "You liked this story.";
      }
    });
    const form = document.getElementById("commentForm");
    if (form) {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const { data: { user } } = await c.auth.getUser();
        const msg = document.getElementById("commentMessage");
        if (!user) {
          msg.innerHTML = 'Please <a href="/signin.html">sign in</a> or <a href="https://petroscuriousmind.name.ng/signup.html">create a free account</a> before leaving a comment.';
          return;
        }
        const input = document.getElementById("commentContent");
        const value = input.value.trim();
        if (!value) return;
        const { error: addError } = await c.from("comments").insert({ story_id: story.id, user_id: user.id, content: value, status: "pending" });
        if (addError) {
          msg.textContent = addError.message;
          return;
        }
        input.value = "";
        msg.textContent = "Your comment has been submitted and is awaiting moderation.";
      });
    }

    const saveButton = document.getElementById("saveStory");
    const saveMessage = document.getElementById("saveMessage");
    if (saveButton) {
      const { data: { user: saveUser } } = await c.auth.getUser();
      let alreadySaved = false;
      if (saveUser) {
        const { data: saved } = await c.from("saved_stories").select("story_id")
          .eq("user_id", saveUser.id).eq("story_id", story.id).maybeSingle();
        alreadySaved = Boolean(saved);
      }
      saveButton.textContent = alreadySaved ? "★ Saved" : "☆ Save Story";
      saveButton.addEventListener("click", async () => {
        const { data: { user } } = await c.auth.getUser();
        if (!user) {
          saveMessage.innerHTML = 'Please <a href="/signin.html">sign in</a> or <a href="https://petroscuriousmind.name.ng/signup.html">create a free account</a> to save this story.';
          return;
        }
        const { data: existing } = await c.from("saved_stories").select("story_id")
          .eq("user_id", user.id).eq("story_id", story.id).maybeSingle();
        if (existing) {
          const { error } = await c.from("saved_stories").delete()
            .eq("user_id", user.id).eq("story_id", story.id);
          if (error) return saveMessage.textContent = error.message;
          saveButton.textContent = "☆ Save Story";
          saveMessage.textContent = "Removed from your saved stories.";
        } else {
          const { error } = await c.from("saved_stories").insert({ user_id: user.id, story_id: story.id });
          if (error) return saveMessage.textContent = error.message;
          saveButton.textContent = "★ Saved";
          saveMessage.textContent = "Added to your saved stories.";
        }
      });
    }
  }

  async function loadComments(c, storyId) {
    const target = document.getElementById("storyComments");
    if (!target) return;
    const { data, error } = await c.from("comments").select("id,user_id,content,created_at").eq("story_id", storyId).eq("status", "approved").order("created_at", { ascending: false });
    if (error) {
      target.textContent = "Comments could not be loaded.";
      return;
    }
    if (!data || !data.length) {
      target.textContent = "No comments yet. Be the first to join the conversation.";
      return;
    }
    const ids = [...new Set(data.map((item) => item.user_id))];
    const { data: profiles } = await c.from("profiles").select("id,display_name").in("id", ids);
    const names = new Map((profiles || []).map((p) => [p.id, p.display_name]));
    target.innerHTML = "";
    data.forEach((item) => {
      const entry = document.createElement("article");
      entry.className = "comment-item";
      const author = document.createElement("strong");
      author.textContent = names.get(item.user_id) || "Reader";
      const body = document.createElement("p");
      body.textContent = item.content;
      const date = document.createElement("small");
      date.textContent = new Date(item.created_at).toLocaleDateString();
      entry.append(author, date, body);
      target.appendChild(entry);
    });
  }

  ready(() => {
    document.addEventListener("click", (event) => {
      const button = event.target.closest(".story-share-button");
      if (button) {
        const status = button.parentElement?.querySelector(".story-share-status");
        shareStory(button.dataset.shareTitle || "A story", button.dataset.shareUrl, status);
      }
    });
    loadPublicStories();
    loadStoryPage();
  });
})();
