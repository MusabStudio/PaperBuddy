/* Shared UI: nav state, auth, PDF viewer, creator badge, reveal animations. */
(function () {
  // set the theme before paint to avoid a white flash
  try { document.documentElement.setAttribute("data-theme", localStorage.getItem("pb_theme") || "light"); } catch {}
  const WALL = null;

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function toast(msg) {
    const t = el("div", "toast", msg);
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add("show"));
    setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 400); }, 2600);
  }

  async function api(path, opts = {}) {
    const res = await fetch("/api" + path, {
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || data.message || "Request failed"), { data, status: res.status });
    return data;
  }

  /* PDF viewer */
  let viewer;
  function ensureViewer() {
    if (viewer) return viewer;
    viewer = el("div", "modal");
    viewer.hidden = true;
    viewer.innerHTML = `
      <div class="modal-box">
        <div class="modal-bar">
          <span id="viewer-title"></span>
          <div class="modal-actions">
            <a id="viewer-open" target="_blank" rel="noopener" class="btn btn-small">Open in tab</a>
            <a id="viewer-download" class="btn btn-small btn-gold" download>Download</a>
            <button id="viewer-close" class="btn btn-small" type="button">Close</button>
          </div>
        </div>
        <iframe id="viewer-frame" title="PDF viewer"></iframe>
      </div>`;
    document.body.appendChild(viewer);
    viewer.querySelector("#viewer-close").onclick = closeViewer;
    viewer.addEventListener("click", (e) => { if (e.target === viewer) closeViewer(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeViewer(); });
    return viewer;
  }
  function openPdf(url, title) {
    if (!window.AUTH.user) {
      gateModal("Sign in to open this paper", "Browsing and covers are free. An account opens the full PDF.");
      return;
    }
    const v = ensureViewer();
    v.querySelector("#viewer-title").textContent = "📄 " + (title || "Paper");
    v.querySelector("#viewer-open").href = url;
    const d = v.querySelector("#viewer-download");
    d.href = url;
    d.setAttribute("download", url.split("/").pop());
    v.querySelector("#viewer-frame").src = url;
    v.hidden = false;
  }
  function closeViewer() {
    if (!viewer) return;
    viewer.hidden = true;
    viewer.querySelector("#viewer-frame").src = "about:blank";
  }

  /* nav + auth pill */
  window.AUTH = { user: null, checked: false };

  function lockPanel(host, title, note) {
    if (!host) return;
    const next = encodeURIComponent(location.pathname + location.search);
    host.innerHTML = `<div class="lock-panel">
      <div class="ico">🔒</div>
      <h3>${title}</h3>
      <p>${note}</p>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
        <a class="btn btn-gold shine" href="account.html?next=${next}&mode=signup">Create free account</a>
        <a class="btn" href="account.html?next=${next}">Sign in</a>
      </div>
    </div>`;
  }

  function gateModal(title, note) {
    let m = document.getElementById("auth-gate");
    if (!m) {
      m = el("div", "gate-modal");
      m.id = "auth-gate";
      m.innerHTML = `
        <div class="gate-box">
          <div class="gate-ico">🔒</div>
          <h3 id="gate-title"></h3>
          <p id="gate-note"></p>
          <div class="gate-actions">
            <a class="btn btn-gold shine" id="gate-signup">Create free account</a>
            <a class="btn" id="gate-signin">Sign in</a>
          </div>
          <button class="gate-close" type="button" aria-label="Close">✕</button>
          <div class="gate-small">Free, takes 20 seconds. Your scores and badges are saved.</div>
        </div>`;
      document.body.appendChild(m);
      m.addEventListener("click", (e) => { if (e.target === m) closeGate(); });
      m.querySelector(".gate-close").onclick = closeGate;
    }
    const next = encodeURIComponent(location.pathname + location.search);
    m.querySelector("#gate-signup").href = "account.html?next=" + next + "&mode=signup";
    m.querySelector("#gate-signin").href = "account.html?next=" + next;
    m.querySelector("#gate-title").textContent = title || "Sign in to continue";
    m.querySelector("#gate-note").textContent = note || "Browsing is free. An account unlocks papers, practice and chat.";
    m.classList.add("show");
  }

  function closeGate() {
    const m = document.getElementById("auth-gate");
    if (m) m.classList.remove("show");
  }

  const FEATURED_FRAME = "frame-featured-ayesha";
  function avatarMarkup(user, extraClass) {
    const avatar = user && /^avatar-(0[1-9]|[1-3][0-9]|40)$/.test(String(user.avatar || "")) ? user.avatar : "";
    const media = user && /^media:[\w.-]+$/.test(String(user.avatar || "")) ? String(user.avatar).slice(6) : "";
    const featured = !!user && (user.featuredRose === true || user.featured === true);
    let frame = user && (/^frame-(0[1-9]|[1-3][0-9]|4[01])$/.test(String(user.frame || "")) || String(user.frame || "") === FEATURED_FRAME) ? user.frame : "";
    if (frame === "frame-26") frame = featured ? FEATURED_FRAME : "";
    if (frame === FEATURED_FRAME && !featured) frame = "";
    const initial = esc(((user && user.name ? user.name[0] : "S") || "S").toUpperCase());
    const src = media ? "/api/media/" + media : avatar ? "/assets/avatars/" + avatar + ".png" : "";
    const decoId = frame === FEATURED_FRAME ? "26" : frame ? frame.slice(6) : "";
    const deco = decoId ? "/assets/decorations/deco-" + decoId + ".png" : "";
    const img = src ? `<img class="avatar-img" src="${src}" alt="">` : `<span class="avatar-fallback">${initial}</span>`;
    const overlay = deco ? `<img class="avatar-deco" src="${deco}" alt="">` : "";
    const cls = "avatar-frame" + (frame === FEATURED_FRAME ? " frame-featured-ayesha" : "") + (extraClass ? " " + extraClass : "");
    return `<span class="${cls}">${img}${overlay}</span>`;
  }

  async function paintAuth() {
    const slot = document.getElementById("auth-slot");
    if (!slot) return;
    try {
      const { user } = await api("/me");
      window.AUTH.user = user || null;
      window.AUTH.checked = true;
      document.dispatchEvent(new CustomEvent("pb:auth", { detail: { user: window.AUTH.user } }));
      if (user) {
        slot.innerHTML = "";
        const a = el("a", "auth-pill");
        a.href = "account.html";
        a.innerHTML = avatarMarkup(user) + `<span>${esc(user.name)}</span>`;
        slot.appendChild(a);
        const nav = document.querySelector(".topbar nav");
        if (nav) {
          const existing = nav.querySelector('a[data-owner-link], a[href="owner.html"]');
          if (user.owner && !existing) {
            const o = el("a");
            o.href = "owner.html";
            o.textContent = "Owner";
            o.dataset.ownerLink = "1";
            const slotEl = nav.querySelector("#auth-slot");
            if (slotEl) nav.insertBefore(o, slotEl); else nav.appendChild(o);
          } else if (!user.owner && existing && existing.dataset.ownerLink) {
            existing.remove();
          }
        }
      } else {
        slot.innerHTML = `<a class="btn btn-small btn-gold" href="account.html">Sign in</a>`;
        const existing = document.querySelector('.topbar nav a[data-owner-link]');
        if (existing) existing.remove();
      }
    } catch {
      document.dispatchEvent(new CustomEvent("pb:auth", { detail: { user: null } }));
      slot.innerHTML = `<a class="btn btn-small btn-gold" href="account.html">Sign in</a>`;
    }
  }

  /* reveal */
  function reveal() {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0.1 });
    document.querySelectorAll(".reveal").forEach((n) => io.observe(n));
  }

  function theme() {
    const saved = localStorage.getItem("pb_theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    const btn = el("button", "theme-btn");
    btn.type = "button";
    btn.setAttribute("aria-label", "Toggle dark mode");
    btn.textContent = saved === "dark" ? "☀" : "☾";
    btn.onclick = () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("pb_theme", next);
      btn.textContent = next === "dark" ? "☀" : "☾";
    };
    const topbar = document.querySelector(".topbar");
    let actions = topbar ? topbar.querySelector(".topbar-actions") : null;
    if (topbar && !actions) {
      actions = el("div", "topbar-actions");
      topbar.appendChild(actions);
    }
    const slot = document.getElementById("auth-slot");
    if (actions && slot && slot.parentElement !== actions) actions.appendChild(slot);
    const host = actions || document.querySelector(".topbar nav") || topbar;
    if (host && !host.querySelector(".theme-btn")) host.appendChild(btn);
  }

  function mobileNav() {
    const topbar = document.querySelector(".topbar");
    const nav = topbar && topbar.querySelector("nav");
    if (!topbar || !nav) return;
    if (nav.querySelectorAll("a").length <= 4) return;
    if (topbar.querySelector(".nav-toggle")) return;

    topbar.classList.add("has-menu");
    const actions = topbar.querySelector(".topbar-actions") || topbar;

    const btn = el("button", "nav-toggle");
    btn.type = "button";
    btn.setAttribute("aria-label", "Open menu");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = "<span></span><span></span><span></span>";
    actions.appendChild(btn);

    const back = el("div", "nav-backdrop");
    back.id = "navBackdrop";
    document.body.appendChild(back);

    const syncHeight = () => {
      // Never cache 0: while focus mode hides the top bar the measured height is 0,
      // and a later resize would leave the floating sidebar button stuck at the top.
      const h = Math.round(topbar.getBoundingClientRect().height);
      if (h > 0) document.documentElement.style.setProperty("--topbar-h", h + "px");
    };
    syncHeight();

    const set = (open) => {
      nav.classList.toggle("open", open);
      back.classList.toggle("on", open);
      document.body.classList.toggle("nav-open", open);
      btn.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };

    btn.onclick = () => set(!nav.classList.contains("open"));
    back.onclick = () => set(false);
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) set(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
    window.addEventListener("resize", () => {
      syncHeight();
      if (window.innerWidth > 900) set(false);
    });
    window.addEventListener("load", syncHeight);
    setTimeout(syncHeight, 700);
  }

  function firstVisitNotice() {
    let seen = false;
    try { seen = localStorage.getItem("pb_first_notice_v1") === "1"; } catch {}
    if (seen) return;
    if (/\/(admin)(\.html)?\/?$/i.test(location.pathname)) return;
    if (document.querySelector(".nf-code")) return;
    if (document.getElementById("firstNotice")) return;

    const box = el("div", "notice");
    box.id = "firstNotice";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "noticeTitle");
    box.innerHTML = `
      <div class="notice-box">
        <button class="notice-close" type="button" aria-label="Close">✕</button>
        <div class="notice-kicker">Please read</div>
        <h2 id="noticeTitle">PaperBuddy is independent &amp; free</h2>
        <p class="notice-lead">This site is <strong>not affiliated with, endorsed by, or operated by ZUEB, BIEK or any board.</strong></p>
        <ul class="notice-points">
          <li><span class="ico">🎓</span><div><strong>Free for everyone.</strong> No paid papers, no subscription, no hidden charges.</div></li>
          <li><span class="ico">⚠️</span><div><strong>Nobody should ask you for money in our name.</strong> If anyone charges you for PaperBuddy, that is not us.</div></li>
          <li><span class="ico">👤</span><div><strong>Made by Musab Hussain.</strong> The real account is <a href="https://www.instagram.com/musabhussainoffical/" target="_blank" rel="noopener">@musabhussainoffical</a> on Instagram.</div></li>
        </ul>
        <button class="btn btn-gold notice-continue" type="button">I understand — continue</button>
        <p class="notice-small">Independent study resource. Always check official board notifications for exam dates, fees and results.</p>
      </div>`;
    document.body.appendChild(box);
    document.body.classList.add("notice-open");
    try { sessionStorage.setItem("pb_welcome", "1"); } catch {}

    const close = () => {
      try { localStorage.setItem("pb_first_notice_v1", "1"); } catch {}
      box.classList.add("hide");
      document.body.classList.remove("notice-open");
      setTimeout(() => box.remove(), 240);
    };
    box.querySelector(".notice-close").onclick = close;
    box.querySelector(".notice-continue").onclick = close;
    box.addEventListener("click", (e) => { if (e.target === box) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    setTimeout(() => {
      if (!box.isConnected) return;
      box.classList.add("show");
      const btn = box.querySelector(".notice-continue");
      if (btn) btn.focus();
    }, 260);
  }

  function welcomeCard() {
    try { if (localStorage.getItem("pb_first_notice_v1") === "1") return; } catch {}
    if (/\/(admin|chat)(\.html)?\/?$/i.test(location.pathname)) return;
    if (document.querySelector(".nf-code")) return;
    if (sessionStorage.getItem("pb_welcome") === "1") return;
    const card = el("aside", "welcome-card");
    card.innerHTML = `
      <button class="wc-close" type="button" aria-label="Close">✕</button>
      <div class="wc-kicker">Welcome</div>
      <strong>BIEK Karachi papers are live</strong>
      <p>Model, past and guess papers for both boards — plus AI practice.</p>
      <a class="btn btn-small btn-gold shine" href="groups.html">Explore groups</a>`;
    document.body.appendChild(card);
    const close = () => {
      sessionStorage.setItem("pb_welcome", "1");
      card.classList.add("hide");
      setTimeout(() => card.remove(), 250);
    };
    card.querySelector(".wc-close").onclick = close;
    card.querySelector("a").addEventListener("click", close);
    setTimeout(() => { if (card.isConnected) card.classList.add("show"); }, 700);
  }

  function scrollUi() {
    if (!document.getElementById("readbar")) {
      const bar = document.createElement("div");
      bar.id = "readbar";
      document.body.appendChild(bar);
    }
    if (!document.getElementById("toTop")) {
      const b = document.createElement("button");
      b.id = "toTop";
      b.type = "button";
      b.setAttribute("aria-label", "Back to top");
      b.textContent = "↑";
      b.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
      document.body.appendChild(b);
    }
    const bar = document.getElementById("readbar");
    const top = document.getElementById("toTop");
    let ticking = false;
    let lastY = window.scrollY;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const h = document.documentElement;
        const max = h.scrollHeight - h.clientHeight;
        const pct = max > 0 ? (h.scrollTop / max) * 100 : 0;
        bar.style.width = pct + "%";
        top.classList.toggle("on", h.scrollTop > 420);

        // floating buttons get out of the way while reading down
        const y = h.scrollTop;
        const goingDown = y > lastY + 4;
        const goingUp = y < lastY - 4;
        if (goingDown && y > 180) {
          document.querySelectorAll(".ai-fab").forEach((n) => n.classList.add("float-hidden"));
        } else if (goingUp || y < 120) {
          document.querySelectorAll(".ai-fab").forEach((n) => n.classList.remove("float-hidden"));
        }
        lastY = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  document.addEventListener("DOMContentLoaded", () => {
    paintAuth();
    reveal();
    scrollUi();
    theme();
    mobileNav();
    firstVisitNotice();
    welcomeCard();

    // copying text from papers/gallery needs an account
    document.addEventListener("copy", (e) => {
      if (window.AUTH.user) return;
      const zone = e.target.closest && e.target.closest(".paper-card, .photo3d, .qbox, .card, .field-card");
      if (zone) {
        e.preventDefault();
        gateModal("Sign in to copy", "Reading is free. Copying paper text needs an account.");
      }
    }, true);

    // downloads need an account
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a[download]");
      if (a && !window.AUTH.user) {
        e.preventDefault();
        gateModal("Sign in to download", "You can browse everything. Downloads and practice are for members.");
      }
    }, true);
  });

  function esc(str) {
    return String(str).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  }

  // tiny markdown: bold, italics, code, bullets, headings, line breaks
  function md(text) {
    let s = esc(text);
    s = s.replace(/```([\s\S]*?)```/g, (m, code) => "<pre class='md-code'>" + code.trim() + "</pre>");
    s = s.replace(/`([^`]+)`/g, "<code class='md-inline'>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    s = s.replace(/^\s*#{1,6}\s*(.+)$/gm, "<strong>$1</strong>");
    s = s.replace(/^\s*[-*]\s+(.+)$/gm, "• $1");
    s = s.replace(/\n/g, "<br>");
    return s;
  }


  /* ---------- PWA install ---------- */
  const INSTALL_KEY = "pb_install_dismissed_at";
  const INSTALL_COOL = 14 * 24 * 60 * 60 * 1000;
  let deferredInstall = null;
  let installBanner = null;

  function installStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function installMobile() {
    return window.matchMedia && window.matchMedia("(max-width: 860px)").matches;
  }
  function installCooling() {
    try {
      const at = +localStorage.getItem(INSTALL_KEY) || 0;
      return !!at && Date.now() - at < INSTALL_COOL;
    } catch { return false; }
  }
  function installDismiss() {
    try { localStorage.setItem(INSTALL_KEY, String(Date.now())); } catch {}
  }
  function installRemoveBanner() {
    if (!installBanner) return;
    const el = installBanner;
    installBanner = null;
    el.classList.remove("on");
    setTimeout(() => el.remove(), 260);
  }
  function installHelp() {
    if (document.getElementById("pbInstallHelp")) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const steps = ios
      ? ["Tap the <b>Share</b> button in Safari.", "Scroll down and tap <b>Add to Home Screen</b>.", "Tap <b>Add</b> to finish."]
      : ["Open the browser menu (<b>&#8942;</b>).", "Tap <b>Install app</b> or <b>Add to Home screen</b>.", "Confirm to add the shortcut."];
    const wrap = document.createElement("div");
    wrap.id = "pbInstallHelp";
    wrap.className = "pb-install-help";
    wrap.innerHTML = `
      <div class="pb-install-sheet" role="dialog" aria-modal="true" aria-labelledby="pbInstallTitle">
        <div class="pb-install-sheet-head">
          <span class="pb-install-mark">Z</span>
          <div><strong id="pbInstallTitle">Add Studify to your home screen</strong><span>It opens like an app, in one tap.</span></div>
        </div>
        <ol class="pb-install-steps">${steps.map((x) => `<li>${x}</li>`).join("")}</ol>
        <div class="pb-install-sheet-actions">
          <button type="button" class="btn btn-gold shine" data-install-close>Got it</button>
          <button type="button" class="btn" data-install-later>Not now</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add("on"));
    const close = (dismiss) => {
      wrap.classList.remove("on");
      document.removeEventListener("keydown", onKey);
      if (dismiss) installDismiss();
      installRemoveBanner();
      setTimeout(() => wrap.remove(), 220);
    };
    const onKey = (e) => { if (e.key === "Escape") close(true); };
    wrap.querySelector("[data-install-close]").onclick = () => close(false);
    wrap.querySelector("[data-install-later]").onclick = () => close(true);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) close(true); });
    document.addEventListener("keydown", onKey);
  }
  async function installPrompt() {
    if (deferredInstall) {
      deferredInstall.prompt();
      const choice = await deferredInstall.userChoice.catch(() => null);
      deferredInstall = null;
      if (choice && choice.outcome === "accepted") { installRemoveBanner(); return; }
      installDismiss();
      installRemoveBanner();
      return;
    }
    installHelp();
  }
  function installShow() {
    if (installStandalone() || installCooling() || !installMobile() || installBanner) return;
    if (document.getElementById("pbInstallHelp")) return;
    try { if (sessionStorage.getItem("pb_install_seen") === "1") return; } catch {}
    installBanner = document.createElement("div");
    installBanner.id = "pbInstall";
    installBanner.className = "pb-install";
    installBanner.innerHTML = `
      <span class="pb-install-mark">Z</span>
      <div class="pb-install-copy"><strong>Install Studify</strong><span>One tap on your home screen.</span></div>
      <button type="button" class="pb-install-go">Install</button>
      <button type="button" class="pb-install-x" aria-label="Not now">&times;</button>`;
    document.body.appendChild(installBanner);
    requestAnimationFrame(() => installBanner.classList.add("on"));
    try { sessionStorage.setItem("pb_install_seen", "1"); } catch {}
    installBanner.querySelector(".pb-install-go").onclick = installPrompt;
    installBanner.querySelector(".pb-install-x").onclick = () => { installDismiss(); installRemoveBanner(); };
  }
  window.PBInstall = { show: installShow, prompt: installPrompt, help: installHelp, standalone: installStandalone };

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    setTimeout(installShow, 900);
  });
  window.addEventListener("appinstalled", () => {
    installRemoveBanner();
    deferredInstall = null;
    document.querySelectorAll('[data-more="install"]').forEach((b) => { b.hidden = true; });
  });

  if (installStandalone()) {
    document.querySelectorAll('[data-more="install"]').forEach((b) => { b.hidden = true; });
  }

  if ("serviceWorker" in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  if (!installStandalone() && !/\/admin(\.html)?\/?$/i.test(location.pathname)) {
    setTimeout(() => { if (!deferredInstall) installShow(); }, 4000);
  }

  /* ---------- custom select ---------- */
  function initSelect(select) {
    const root = document.querySelector(`.pb-select[data-for="${select.id}"]`);
    if (!root) return;
    root.innerHTML = `
      <button type="button" class="pb-select-btn" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(select.getAttribute("aria-label") || "Choose")}">
        <span class="pb-select-value"></span>
        <svg class="pb-select-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="pb-select-menu" role="listbox" hidden></div>`;
    const btn = root.querySelector(".pb-select-btn");
    const valueEl = root.querySelector(".pb-select-value");
    const menu = root.querySelector(".pb-select-menu");
    function buildMenu() {
      menu.innerHTML = [...select.options].map((o) => `
        <button type="button" class="pb-select-opt" role="option" data-value="${esc(o.value)}">
          <span>${esc(o.textContent)}</span><span class="pb-select-check" aria-hidden="true">&#10003;</span>
        </button>`).join("");
      menu.querySelectorAll(".pb-select-opt").forEach((o) => {
        o.onclick = () => {
          select.value = o.dataset.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          sync();
          close();
        };
      });
    }
    function sync() {
      const opt = select.options[select.selectedIndex] || select.options[0];
      valueEl.textContent = opt ? opt.textContent : "";
      root.dataset.value = select.value;
      menu.querySelectorAll(".pb-select-opt").forEach((o) => {
        const on = o.dataset.value === select.value;
        o.classList.toggle("on", on);
        o.setAttribute("aria-selected", String(on));
      });
    }
    function close() { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); root.classList.remove("open"); }
    function open() {
      menu.classList.remove("up");
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      root.classList.add("open");
      let rect = menu.getBoundingClientRect();
      if (rect.bottom > window.innerHeight - 8) {
        menu.classList.add("up");
        rect = menu.getBoundingClientRect();
        if (rect.top < 8) menu.classList.remove("up");
      }
    }
    btn.onclick = (e) => { e.stopPropagation(); menu.hidden ? open() : close(); };
    select.addEventListener("change", sync);
    document.addEventListener("click", (e) => { if (!root.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    buildMenu();
    sync();
    root._sync = sync;
    root._refresh = () => { buildMenu(); sync(); };
  }

  function initSelects() {
    document.querySelectorAll("select.pb-native").forEach(initSelect);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initSelects);
  else initSelects();

  function syncSelect(select) {
    if (!select || !select.id) return;
    const root = document.querySelector(`.pb-select[data-for="${select.id}"]`);
    if (root && root._sync) root._sync();
  }

  function refreshSelect(select) {
    if (!select || !select.id) return;
    const root = document.querySelector(`.pb-select[data-for="${select.id}"]`);
    if (root && root._refresh) root._refresh();
    else if (root && root._sync) root._sync();
  }

  window.UI = { el, toast, api, openPdf, closeViewer, paintAuth, md, gateModal, lockPanel, avatarMarkup, syncSelect, refreshSelect };
})();
