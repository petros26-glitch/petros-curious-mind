/* Petros Curious Mind — PCM Flow public reader Auto Scroll.
   Persistent floating controls, live speed adjustment, pause/resume and clean stop. */
(function () {
  "use strict";

  const ROOT_SELECTOR = "#storyDetail";
  const STORAGE_KEY = "pcm.readerAutoScroll.speed.v2";
  const DEFAULT_SPEED = 28;
  const MIN_SPEED = 8;
  const MAX_SPEED = 100;
  let speed = readSpeed();
  let frame = 0;
  let lastTime = 0;
  let running = false;
  let sessionActive = false;
  let controls = null;
  let savedScrollBehavior = "";

  function readSpeed() {
    try {
      const value = Number(localStorage.getItem(STORAGE_KEY));
      return Number.isFinite(value) && value >= MIN_SPEED && value <= MAX_SPEED ? value : DEFAULT_SPEED;
    } catch (_) { return DEFAULT_SPEED; }
  }

  function saveSpeed(value) {
    try { localStorage.setItem(STORAGE_KEY, String(value)); } catch (_) { /* Storage may be unavailable. */ }
  }

  function storyContent() {
    const root = document.querySelector(ROOT_SELECTOR);
    return root && root.querySelector(".story-detail-content");
  }

  function setStatus(message) {
    const status = controls && controls.querySelector(".pcm-flow__status");
    if (status) status.textContent = message || "";
  }

  function speedLabel(value) {
    if (value <= 18) return "Very slow";
    if (value <= 35) return "Slow";
    if (value <= 58) return "Medium";
    if (value <= 80) return "Fast";
    return "Very fast";
  }

  function updateSpeedUI() {
    if (!controls) return;
    const slider = controls.querySelector('[data-flow="speed"]');
    const value = controls.querySelector(".pcm-flow__speed-value");
    if (slider) {
      slider.value = String(speed);
      slider.setAttribute("aria-valuetext", speedLabel(speed) + ", " + speed + " pixels per second");
    }
    if (value) value.textContent = speedLabel(speed);
  }

  function setPlayingState(playing) {
    if (!controls) return;
    controls.classList.toggle("is-playing", playing);
    controls.classList.toggle("is-paused", !playing && sessionActive);
    const play = controls.querySelector('[data-flow="play"]');
    const pause = controls.querySelector('[data-flow="pause"]');
    if (play) play.disabled = playing;
    if (pause) pause.disabled = !playing;
    const state = controls.querySelector(".pcm-flow__state");
    if (state) state.textContent = playing ? "Scrolling" : (sessionActive ? "Paused" : "Ready");
    const dot = controls.querySelector(".pcm-flow__dot");
    if (dot) dot.setAttribute("aria-label", playing ? "Auto Scroll is running" : "Auto Scroll is paused");
  }

  function cancelFrame() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
  }

  function endSession(message) {
    running = false;
    sessionActive = false;
    cancelFrame();
    if (document.documentElement) document.documentElement.style.scrollBehavior = savedScrollBehavior;
    if (controls) {
      controls.classList.remove("is-session", "is-playing", "is-paused");
      const panel = controls.querySelector(".pcm-flow__panel");
      const trigger = controls.querySelector(".pcm-flow__trigger");
      if (panel) panel.hidden = true;
      if (trigger) trigger.setAttribute("aria-expanded", "false");
    }
    setPlayingState(false);
    if (message) setStatus(message);
  }

  function pause(message) {
    if (!sessionActive) return;
    running = false;
    cancelFrame();
    if (document.documentElement) document.documentElement.style.scrollBehavior = savedScrollBehavior;
    setPlayingState(false);
    if (message) setStatus(message);
  }

  function step(timestamp) {
    if (!running || document.hidden) {
      if (document.hidden) pause("Paused because the page is in the background.");
      return;
    }
    if (!storyContent()) {
      endSession("Auto Scroll stopped because the story changed.");
      return;
    }
    if (!lastTime) lastTime = timestamp;
    const elapsed = Math.min((timestamp - lastTime) / 1000, 0.08);
    lastTime = timestamp;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (window.scrollY >= maxScroll - 1) {
      window.scrollTo(0, maxScroll);
      endSession("You've reached the end of the story.");
      return;
    }
    window.scrollTo(0, Math.min(maxScroll, window.scrollY + speed * elapsed));
    frame = requestAnimationFrame(step);
  }

  function play() {
    if (!storyContent()) {
      setStatus("The story text is not available yet.");
      return;
    }
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (maxScroll <= 2) {
      setStatus("There is not enough content to scroll.");
      return;
    }
    if (window.scrollY >= maxScroll - 2) {
      const content = storyContent();
      const top = content.getBoundingClientRect().top + window.scrollY - 24;
      window.scrollTo(0, Math.max(0, top));
    }
    if (!sessionActive) {
      sessionActive = true;
      controls.classList.add("is-session");
      const panel = controls.querySelector(".pcm-flow__panel");
      const trigger = controls.querySelector(".pcm-flow__trigger");
      panel.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
    }
    cancelFrame();
    savedScrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = "auto";
    running = true;
    setPlayingState(true);
    setStatus("Scrolling. You can pause or change speed here at any time.");
    frame = requestAnimationFrame(step);
  }

  function createControls() {
    if (controls) return controls;
    const wrapper = document.createElement("section");
    wrapper.className = "pcm-flow";
    wrapper.setAttribute("aria-label", "Story Auto Scroll controls");
    wrapper.innerHTML =
      '<button class="pcm-flow__trigger" type="button" aria-expanded="false" aria-controls="pcmFlowPanel">' +
        '<span class="pcm-flow__trigger-mark" aria-hidden="true">↧</span><span>Auto Scroll</span><span class="pcm-flow__dot" aria-hidden="true"></span>' +
      '</button>' +
      '<div class="pcm-flow__panel" id="pcmFlowPanel" hidden>' +
        '<div class="pcm-flow__top"><div class="pcm-flow__heading"><strong>PCM Flow</strong><span class="pcm-flow__state">Ready</span></div>' +
        '<button class="pcm-flow__close" type="button" data-flow="close" aria-label="Close Auto Scroll controls" title="Close controls">×</button></div>' +
        '<label class="pcm-flow__speed-label" for="pcmFlowSpeed"><span>Reading speed</span><strong class="pcm-flow__speed-value"></strong></label>' +
        '<div class="pcm-flow__slider-row"><span aria-hidden="true">Slow</span><input id="pcmFlowSpeed" data-flow="speed" type="range" min="' + MIN_SPEED + '" max="' + MAX_SPEED + '" step="1" value="' + speed + '" aria-label="Auto Scroll reading speed"><span aria-hidden="true">Fast</span></div>' +
        '<div class="pcm-flow__actions">' +
          '<button class="pcm-flow__button pcm-flow__button--play" type="button" data-flow="play"><span aria-hidden="true">▶</span><span>Play</span></button>' +
          '<button class="pcm-flow__button" type="button" data-flow="pause" disabled><span aria-hidden="true">Ⅱ</span><span>Pause</span></button>' +
          '<button class="pcm-flow__button pcm-flow__button--stop" type="button" data-flow="stop"><span aria-hidden="true">■</span><span>Stop</span></button>' +
        '</div>' +
        '<p class="pcm-flow__status" role="status" aria-live="polite"></p>' +
      '</div>';
    const trigger = wrapper.querySelector(".pcm-flow__trigger");
    const panel = wrapper.querySelector(".pcm-flow__panel");
    trigger.addEventListener("click", function () {
      if (sessionActive) {
        panel.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
        return;
      }
      const opening = panel.hidden;
      panel.hidden = !opening;
      trigger.setAttribute("aria-expanded", String(opening));
    });
    wrapper.querySelector('[data-flow="play"]').addEventListener("click", play);
    wrapper.querySelector('[data-flow="pause"]').addEventListener("click", function () {
      pause("Paused here. Press Play to continue from this exact position.");
    });
    wrapper.querySelector('[data-flow="stop"]').addEventListener("click", function () {
      endSession("Auto Scroll stopped. Your reading position has been kept.");
    });
    wrapper.querySelector('[data-flow="close"]').addEventListener("click", function () {
      if (sessionActive) {
        panel.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
      } else {
        panel.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
      }
    });
    wrapper.querySelector('[data-flow="speed"]').addEventListener("input", function (event) {
      speed = Math.max(MIN_SPEED, Math.min(MAX_SPEED, Number(event.target.value) || DEFAULT_SPEED));
      saveSpeed(speed);
      updateSpeedUI();
    });
    controls = wrapper;
    updateSpeedUI();
    return wrapper;
  }

  function mount() {
    const root = document.querySelector(ROOT_SELECTOR);
    if (!root || !root.querySelector(".story-detail-content")) return;
    if (root.querySelector(".pcm-flow")) {
      controls = root.querySelector(".pcm-flow");
      return;
    }
    const wrapper = createControls();
    const meta = root.querySelector(".story-detail-meta");
    if (meta) meta.insertAdjacentElement("afterend", wrapper);
    else root.querySelector(".story-detail-content").insertAdjacentElement("beforebegin", wrapper);
  }

  function isControlTarget(target) {
    return !!(target && target.closest && target.closest(".pcm-flow"));
  }

  function init() {
    mount();
    const root = document.querySelector(ROOT_SELECTOR);
    if (root) {
      const observer = new MutationObserver(function () {
        if (!root.querySelector(".story-detail-content")) {
          endSession("Auto Scroll stopped because the story changed.");
          return;
        }
        mount();
      });
      observer.observe(root, { childList: true, subtree: true });
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden && running) pause("Paused because the page is in the background.");
    });
    document.addEventListener("keydown", function (event) {
      if (!running || isControlTarget(event.target)) return;
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) {
        pause("Paused because you moved the page manually.");
      }
    });
    document.addEventListener("wheel", function (event) {
      if (running && !isControlTarget(event.target)) pause("Paused because you moved the page manually.");
    }, { passive: true });
    document.addEventListener("touchstart", function (event) {
      if (running && !isControlTarget(event.target)) pause("Paused so you can read or move manually.");
    }, { passive: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();