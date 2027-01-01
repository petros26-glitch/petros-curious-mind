/* Public reader Auto Scroll. Works on every generated story page, including live article refreshes. */
(function () {
  "use strict";

  const ROOT_SELECTOR = "#storyDetail";
  const SPEED = 22;
  let frame = 0;
  let lastTime = 0;
  let running = false;
  let controls = null;
  let savedScrollBehavior = "";

  function storyContent() {
    const root = document.querySelector(ROOT_SELECTOR);
    return root && root.querySelector(".story-detail-content");
  }

  function setStatus(message) {
    const status = controls && controls.querySelector(".story-auto-scroll__status");
    if (status) status.textContent = message || "";
  }

  function setPlayingState(playing) {
    if (!controls) return;
    controls.classList.toggle("is-playing", playing);
    const play = controls.querySelector('[data-auto-scroll="play"]');
    const pause = controls.querySelector('[data-auto-scroll="pause"]');
    if (play) play.disabled = playing;
    if (pause) pause.disabled = !playing;
    const dot = controls.querySelector(".story-auto-scroll__dot");
    if (dot) dot.setAttribute("aria-label", playing ? "Auto Scroll is playing" : "Auto Scroll is paused");
  }

  function stop(message) {
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    document.documentElement.style.scrollBehavior = savedScrollBehavior;
    setPlayingState(false);
    if (message) setStatus(message);
  }

  function step(timestamp) {
    if (!running || document.hidden) {
      stop(document.hidden ? "Paused while this page is in the background." : "Auto Scroll paused.");
      return;
    }
    const content = storyContent();
    if (!content) {
      stop("Auto Scroll is unavailable for this story.");
      return;
    }
    if (!lastTime) lastTime = timestamp;
    const elapsed = Math.min((timestamp - lastTime) / 1000, 0.08);
    lastTime = timestamp;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (window.scrollY >= maxScroll - 2) {
      window.scrollTo(0, maxScroll);
      stop("You have reached the end of this story.");
      return;
    }
    window.scrollTo(0, Math.min(maxScroll, window.scrollY + SPEED * elapsed));
    frame = requestAnimationFrame(step);
  }

  function play() {
    if (!storyContent()) {
      setStatus("The story text is not available yet.");
      return;
    }
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (maxScroll <= 2) {
      setStatus("There is not enough page content to scroll.");
      return;
    }
    if (window.scrollY >= maxScroll - 2) {
      const content = storyContent();
      const top = content.getBoundingClientRect().top + window.scrollY - 24;
      window.scrollTo(0, Math.max(0, top));
    }
    if (frame) cancelAnimationFrame(frame);
    savedScrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = "auto";
    running = true;
    lastTime = 0;
    setPlayingState(true);
    setStatus("Auto Scroll is playing. Pause whenever you like.");
    frame = requestAnimationFrame(step);
  }

  function createControls() {
    if (controls) return controls;
    const wrapper = document.createElement("div");
    wrapper.className = "story-auto-scroll";
    wrapper.innerHTML =
      '<button class="story-auto-scroll__trigger" type="button" aria-expanded="false" aria-controls="storyAutoScrollPanel">' +
        '<span>Auto Scroll</span><span class="story-auto-scroll__dot" aria-hidden="true"></span>' +
      '</button>' +
      '<div class="story-auto-scroll__panel" id="storyAutoScrollPanel" hidden>' +
        '<button class="story-auto-scroll__control story-auto-scroll__control--play" type="button" data-auto-scroll="play" aria-label="Play Auto Scroll" title="Play">' +
          '<span aria-hidden="true">▶</span><span class="story-auto-scroll__word">Play</span>' +
        '</button>' +
        '<button class="story-auto-scroll__control" type="button" data-auto-scroll="pause" aria-label="Pause Auto Scroll" title="Pause" disabled>' +
          '<span aria-hidden="true">Ⅱ</span><span class="story-auto-scroll__word">Pause</span>' +
        '</button>' +
      '</div>' +
      '<p class="story-auto-scroll__status" role="status" aria-live="polite"></p>';
    const trigger = wrapper.querySelector(".story-auto-scroll__trigger");
    const panel = wrapper.querySelector(".story-auto-scroll__panel");
    trigger.addEventListener("click", function () {
      const opening = panel.hidden;
      panel.hidden = !opening;
      trigger.setAttribute("aria-expanded", String(opening));
    });
    wrapper.querySelector('[data-auto-scroll="play"]').addEventListener("click", play);
    wrapper.querySelector('[data-auto-scroll="pause"]').addEventListener("click", function () {
      stop("Auto Scroll is paused. Select Play to continue.");
    });
    controls = wrapper;
    return wrapper;
  }

  function mount() {
    const root = document.querySelector(ROOT_SELECTOR);
    if (!root) return;
    const content = root.querySelector(".story-detail-content");
    if (!content) return;
    const existing = root.querySelector(".story-auto-scroll");
    if (existing) {
      controls = existing;
      return;
    }
    const wrapper = createControls();
    const meta = root.querySelector(".story-detail-meta");
    if (meta) meta.insertAdjacentElement("afterend", wrapper);
    else content.insertAdjacentElement("beforebegin", wrapper);
  }

  function init() {
    mount();
    const root = document.querySelector(ROOT_SELECTOR);
    if (root) {
      const observer = new MutationObserver(function () {
        if (!root.querySelector(".story-detail-content")) {
          stop("Auto Scroll paused because the story changed.");
          return;
        }
        mount();
      });
      observer.observe(root, { childList: true, subtree: true });
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden && running) stop("Paused while this page is in the background.");
    });
    document.addEventListener("keydown", function (event) {
      if (running && !event.target.closest(".story-auto-scroll")) {
        if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) {
          stop("Auto Scroll paused because you moved the page manually.");
        }
      }
    });
    document.addEventListener("wheel", function (event) {
      if (running && !event.target.closest(".story-auto-scroll")) stop("Auto Scroll paused because you moved the page manually.");
    }, { passive: true });
    document.addEventListener("touchstart", function (event) {
      if (running && !event.target.closest(".story-auto-scroll")) stop("Auto Scroll paused because you moved the page manually.");
    }, { passive: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();