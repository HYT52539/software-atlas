(() => {
  "use strict";

  const data = window.SOFTWARE_DATA;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const searchInput = $("#search");
  const clearButton = $("#clearSearch");
  const sectionsEl = $("#sections");
  const navEl = $("#categoryNav");
  const emptyEl = $("#empty");
  const resultTitle = $("#resultTitle");
  const resultCount = $("#resultCount");
  const resultDate = $("#resultDate");
  const heroDate = $("#heroDate");
  const toastEl = $("#toast");
  const dialog = $("#aboutDialog");
  const toTop = $("#toTop");
  const reducedMotion =
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    new URLSearchParams(window.location.search).has("static");

  const state = {
    query: "",
    cards: [],
    sections: [],
    navItems: [],
    navMap: new Map(),
    activeId: "",
    toastTimer: 0,
    inputTimer: 0,
    scrollTicking: false,
  };

  document.documentElement.classList.add("js");

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => {
      switch (char) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        default:
          return "&#39;";
      }
    });
  }

  function pad(number) {
    return String(number).padStart(2, "0");
  }

  function splitDate(iso) {
    const raw = String(iso || "");
    const [datePart = "", timePart = ""] = raw.split("T");
    const date = datePart.replace(/-/g, ".");
    const time = timePart.slice(0, 5);
    return {
      date,
      time,
      short: datePart ? datePart.slice(5).replace("-", ".") : "--",
    };
  }

  function splitUrl(url) {
    try {
      const parsed = new URL(url);
      let path = parsed.pathname + parsed.search;
      if (path === "/") path = "/";
      return { host: parsed.host, path };
    } catch {
      return { host: url, path: "" };
    }
  }

  function initials(name) {
    const cleaned = String(name)
      .replace(/[（(].*?[）)]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned) return "··";

    const first = Array.from(cleaned)[0];
    if (/[\u3400-\u9fff]/.test(first)) {
      return Array.from(cleaned).slice(0, 2).join("");
    }

    const shortToken = cleaned.match(/^[A-Za-z0-9]{2,4}(?=\s|$)/);
    if (shortToken) return shortToken[0].toUpperCase();

    if (!cleaned.includes(" ")) {
      const camel = cleaned.match(/[A-Z][a-z0-9]+/g);
      if (camel && camel.length >= 2) {
        return camel
          .slice(0, 2)
          .map((part) => part[0])
          .join("")
          .toUpperCase();
      }
    }

    const words = cleaned.split(/[\s./_-]+/).filter(Boolean);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    return Array.from(cleaned).slice(0, 2).join("").toUpperCase();
  }

  function hueFor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i += 1) {
      hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    }
    return 190 + (hash % 62);
  }

  function formatNumber(value, decimals = 0) {
    if (!Number.isFinite(value)) return "0";
    return decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  }

  function prefersReduced() {
    return reducedMotion;
  }

  function showToast(message) {
    window.clearTimeout(state.toastTimer);
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    state.toastTimer = window.setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 2400);
  }

  function copyFallback(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        /* fall through */
      }
    }
    return copyFallback(text);
  }

  function openUrl(url) {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function scrollToSection(section) {
    if (!section) return;
    section.scrollIntoView({
      behavior: prefersReduced() ? "auto" : "smooth",
      block: "start",
    });
  }

  function setHash(id) {
    try {
      history.replaceState(null, "", `#${id}`);
    } catch {
      /* file:// may disallow history changes */
    }
  }

  /* ------------------------------------------------------------------ */
  /* render                                                              */
  /* ------------------------------------------------------------------ */

  function renderError(message) {
    sectionsEl.innerHTML = `
      <div class="empty">
        <div class="empty-mark">
          <svg class="icon" aria-hidden="true"><use href="#i-info"/></svg>
        </div>
        <h3>数据还没有生成</h3>
        <p>${escapeHtml(message)}</p>
        <code>python verify.py</code>
      </div>`;
  }

  function renderMeta() {
    const generated = splitDate(data.generatedAt);
    const checked = Number(data.checkedCount) || 0;
    const verified = Number(data.verifiedCount) || 0;
    const failed = Number.isFinite(Number(data.failedCount))
      ? Number(data.failedCount)
      : Math.max(0, checked - verified);
    const categories = data.categories.length;

    heroDate.textContent = `${generated.date} ${generated.time}`.trim();
    resultDate.textContent = `最后验证 ${generated.time || "--"}`;
    resultCount.textContent = String(verified);
    $("#catTotal").textContent = String(categories);
    $("#footChecked").textContent = String(checked);
    $("#footVerified").textContent = String(verified);
    $("#footFailed").textContent = String(failed);
    $("#footDate").textContent = generated.short;
    $("#dlgChecked").textContent = String(checked);
    $("#dlgVerified").textContent = String(verified);
    $("#dlgFailed").textContent = String(failed);
    $("#dlgRate").textContent = `${data.passRate}%`;
  }

  function renderNav() {
    const fragment = document.createDocumentFragment();
    data.categories.forEach((category, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "nav-item";
      button.dataset.cat = category.id;
      button.innerHTML = `
        <span class="nav-index">${pad(index + 1)}</span>
        <span class="nav-name">${escapeHtml(category.name)}</span>
        <span class="nav-count">${category.items.length}</span>`;
      fragment.appendChild(button);
    });
    navEl.appendChild(fragment);
  }

  function renderSections() {
    const fragment = document.createDocumentFragment();

    data.categories.forEach((category, index) => {
      const section = document.createElement("section");
      section.className = "category reveal";
      section.id = `cat-${category.id}`;
      section.dataset.cat = category.id;

      const cards = category.items
        .map((item) => {
          const { host, path } = splitUrl(item.url);
          const verifyLabel =
            item.method === "browser"
              ? "浏览器复核"
              : `HTTP ${Number(item.status) || 200}`;
          const haystack = [
            item.name,
            item.url,
            host,
            path,
            category.name,
            category.desc,
          ]
            .join(" ")
            .toLowerCase();

          return `
            <article class="card" tabindex="0" role="link"
              aria-label="打开 ${escapeHtml(item.name)} 官网"
              data-url="${escapeHtml(item.url)}"
              data-name="${escapeHtml(item.name)}"
              data-search="${escapeHtml(haystack)}"
              style="--h:${hueFor(item.name)}">
              <span class="avatar" aria-hidden="true">${escapeHtml(initials(item.name))}</span>
              <div class="card-body">
                <div class="title-row">
                  <h3 title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</h3>
                  <span class="verified" title="${verifyLabel} · 已验证">
                    <i></i>已验证
                  </span>
                </div>
                <div class="url-row" title="${escapeHtml(item.url)}">
                  <span class="host">${escapeHtml(host)}</span><span class="path">${escapeHtml(path)}</span>
                </div>
              </div>
              <button class="copy" type="button"
                data-copy="${escapeHtml(item.url)}"
                data-name="${escapeHtml(item.name)}"
                aria-label="复制 ${escapeHtml(item.name)} 官网链接">
                <svg class="icon" aria-hidden="true"><use href="#i-copy"/></svg>
              </button>
              <span class="go" aria-hidden="true">
                <svg class="icon"><use href="#i-external"/></svg>
              </span>
            </article>`;
        })
        .join("");

      section.innerHTML = `
        <div class="category-head">
          <div class="cat-title-row">
            <span class="cat-index">${pad(index + 1)}</span>
            <h2>${escapeHtml(category.name)}</h2>
            <span class="cat-count" data-cat-count="${category.id}">${category.items.length}</span>
            <span class="cat-rule"></span>
          </div>
          <p class="cat-desc">${escapeHtml(category.desc)}</p>
        </div>
        <div class="grid">${cards}</div>`;

      fragment.appendChild(section);
    });

    sectionsEl.appendChild(fragment);
  }

  function cacheNodes() {
    state.cards = $$(".card", sectionsEl);
    state.sections = $$(".category", sectionsEl);
    state.navItems = $$(".nav-item", navEl);
    state.navMap = new Map(state.navItems.map((item) => [item.dataset.cat, item]));
    state.cards.forEach((card) => {
      card._haystack = card.dataset.search || "";
    });
  }

  /* ------------------------------------------------------------------ */
  /* filtering                                                           */
  /* ------------------------------------------------------------------ */

  function applyFilter(rawQuery) {
    const query = rawQuery.trim().toLowerCase();
    state.query = query;
    const tokens = query.split(/\s+/).filter(Boolean);
    let visibleTotal = 0;

    state.sections.forEach((section) => {
      let visible = 0;
      $$(".card", section).forEach((card) => {
        const matched =
          tokens.length === 0 || tokens.every((token) => card._haystack.includes(token));
        card.hidden = !matched;
        if (matched) visible += 1;
      });

      section.hidden = visible === 0;
      if (visible > 0 && query) section.classList.add("is-in");

      const count = $("[data-cat-count]", section);
      if (count) count.textContent = String(visible);

      const nav = state.navMap.get(section.dataset.cat);
      if (nav) {
        const navCount = $(".nav-count", nav);
        if (navCount) navCount.textContent = String(visible);
        nav.classList.toggle("is-dim", visible === 0);
      }

      visibleTotal += visible;
    });

    resultCount.textContent = String(visibleTotal);
    resultTitle.textContent = query ? "搜索结果" : "全部软件";
    emptyEl.hidden = visibleTotal !== 0;
    clearButton.hidden = query.length === 0;
    updateActiveNav();
  }

  function clearSearch(focus = false) {
    window.clearTimeout(state.inputTimer);
    searchInput.value = "";
    clearButton.hidden = true;
    applyFilter("");
    if (focus) searchInput.focus();
  }

  /* ------------------------------------------------------------------ */
  /* navigation                                                          */
  /* ------------------------------------------------------------------ */

  function setActiveNav(id) {
    if (!id || state.activeId === id) return;
    state.activeId = id;
    state.navItems.forEach((item) => {
      item.classList.toggle("is-active", item.dataset.cat === id);
    });

    if (window.innerWidth <= 980) {
      const active = state.navMap.get(id);
      if (active) {
        const target = active.offsetLeft - 24;
        navEl.scrollTo({ left: Math.max(0, target), behavior: prefersReduced() ? "auto" : "smooth" });
      }
    }
  }

  function updateActiveNav() {
    const topbar = $(".topbar");
    const offset = (topbar ? topbar.offsetHeight : 74) + 42;
    let current = null;

    for (const section of state.sections) {
      if (section.hidden) continue;
      if (section.getBoundingClientRect().top <= offset) {
        current = section;
      } else {
        break;
      }
    }

    if (!current) {
      current = state.sections.find((section) => !section.hidden) || null;
    }
    if (current) setActiveNav(current.dataset.cat);
  }

  function onScroll() {
    if (state.scrollTicking) return;
    state.scrollTicking = true;
    window.requestAnimationFrame(() => {
      state.scrollTicking = false;
      updateActiveNav();
      toTop.classList.toggle("is-visible", window.scrollY > 620);
    });
  }

  /* ------------------------------------------------------------------ */
  /* stats                                                               */
  /* ------------------------------------------------------------------ */

  function animateNumber(element, target, decimals, suffix) {
    const finalText = `${formatNumber(target, decimals)}${suffix}`;
    if (prefersReduced()) {
      element.textContent = finalText;
      return;
    }

    const duration = 1100;
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = `${formatNumber(target * eased, decimals)}${suffix}`;
      if (progress < 1) {
        window.requestAnimationFrame(step);
      } else {
        element.textContent = finalText;
      }
    };
    window.requestAnimationFrame(step);
  }

  function animateStats() {
    const rate = Number(data.passRate) || 0;
    const rateDecimals = Number.isInteger(rate) ? 0 : 1;
    const values = {
      verified: [Number(data.verifiedCount) || 0, 0, ""],
      categories: [data.categories.length, 0, ""],
      checked: [Number(data.checkedCount) || 0, 0, ""],
      rate: [rate, rateDecimals, "%"],
    };

    $$("[data-stat]").forEach((element) => {
      const config = values[element.dataset.stat];
      if (!config) return;
      animateNumber(element, config[0], config[1], config[2]);
    });
  }

  /* ------------------------------------------------------------------ */
  /* reveal                                                              */
  /* ------------------------------------------------------------------ */

  function setupReveal() {
    if (prefersReduced() || !("IntersectionObserver" in window)) {
      state.sections.forEach((section) => section.classList.add("is-in"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.03, rootMargin: "0px 0px -4% 0px" }
    );
    state.sections.forEach((section) => observer.observe(section));
  }

  /* ------------------------------------------------------------------ */
  /* events                                                              */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    searchInput.addEventListener("input", () => {
      clearButton.hidden = searchInput.value.length === 0;
      window.clearTimeout(state.inputTimer);
      state.inputTimer = window.setTimeout(() => applyFilter(searchInput.value), 70);
    });

    clearButton.addEventListener("click", () => clearSearch(true));

    $("#resetSearch").addEventListener("click", () => clearSearch(true));

    navEl.addEventListener("click", (event) => {
      const button = event.target.closest(".nav-item");
      if (!button) return;
      const section = document.getElementById(`cat-${button.dataset.cat}`);
      if (!section) return;

      if (state.query) clearSearch(false);
      setHash(`cat-${button.dataset.cat}`);
      window.requestAnimationFrame(() => scrollToSection(section));
    });

    sectionsEl.addEventListener("click", (event) => {
      const copyButton = event.target.closest(".copy");
      if (copyButton) {
        event.preventDefault();
        event.stopPropagation();
        handleCopy(copyButton);
        return;
      }

      const card = event.target.closest(".card");
      if (!card) return;
      if (window.getSelection() && String(window.getSelection()).length > 0) return;
      openUrl(card.dataset.url);
    });

    sectionsEl.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target;
      if (!target.classList || !target.classList.contains("card")) return;
      event.preventDefault();
      openUrl(target.dataset.url);
    });

    $("#randomBtn").addEventListener("click", randomPick);

    [ $("#aboutBtn"), $("#aboutBtn2") ].forEach((button) => {
      if (button) button.addEventListener("click", openAbout);
    });

    $("#closeDialog").addEventListener("click", () => dialog.close());

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });

    toTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: prefersReduced() ? "auto" : "smooth" });
    });

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    document.addEventListener("keydown", (event) => {
      const active = document.activeElement;
      const isTyping =
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable);

      if ((event.key === "/" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) && !isTyping) {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
        return;
      }

      if (event.key === "Escape" && active === searchInput) {
        if (searchInput.value) {
          clearSearch(true);
        } else {
          searchInput.blur();
        }
      }
    });

    window.addEventListener("hashchange", scrollFromHash);
  }

  async function handleCopy(button) {
    const url = button.dataset.copy;
    const name = button.dataset.name || "软件";
    const success = await copyText(url);
    showToast(success ? `已复制 ${name} 的官网链接` : "复制失败，请手动选择链接");
  }

  function randomPick() {
    if (state.cards.length === 0) return;
    if (state.query) clearSearch(false);

    const card = state.cards[Math.floor(Math.random() * state.cards.length)];
    if (!card) return;

    window.requestAnimationFrame(() => {
      card.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "center" });
      card.classList.remove("is-flash");
      void card.offsetWidth;
      card.classList.add("is-flash");
      window.setTimeout(() => card.classList.remove("is-flash"), 1700);
      showToast(`随机发现：${card.dataset.name}`);
      setActiveNav(card.closest(".category").dataset.cat);
    });
  }

  function openAbout() {
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function scrollFromHash() {
    const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    window.setTimeout(() => {
      target.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "start" });
    }, 80);
  }

  /* ------------------------------------------------------------------ */
  /* boot                                                                */
  /* ------------------------------------------------------------------ */

  function init() {
    if (!data || !Array.isArray(data.categories) || data.categories.length === 0) {
      renderError("没有找到 data/software.js，或数据为空。");
      return;
    }

    renderMeta();
    renderNav();
    renderSections();
    cacheNodes();
    bindEvents();
    setupReveal();
    applyFilter("");
    animateStats();

    window.requestAnimationFrame(() => {
      updateActiveNav();
      if (window.location.hash) scrollFromHash();
    });
  }

  init();
})();
