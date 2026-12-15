(function () {
  const UI = window.UI;
  const $ = (id) => document.getElementById(id);
  const msgs = $("msgs");
  let chatId = null;
  let streaming = false;
  let controller = null;
  let pendingAttachments = [];
  let context = {};
  let streamPaintTimer = null;
  let streamPaintFrame = 0;
  let streamPaintText = "";
  let streamPaintBubble = null;
  let currentImages = [];
  let chatImageCount = 0;
  let thinkMode = false;
  let focusMode = false;
  let curriculum = "General";
  let imagesScope = "chat";
  let mediaFilter = "all";
  let mediaSearch = "";
  let viewerMedia = "";
  let chatCount = 0;

  const GREETINGS = {
    morning: [
      { es: "\u00bfQu\u00e9 merece tu atenci\u00f3n m\u00e1s clara esta ma\u00f1ana, {name}?", en: "What deserves your clearest attention this morning, {name}?" },
      { es: "\u00bfQu\u00e9 te gustar\u00eda comprender antes del mediod\u00eda, {name}?", en: "What would you like to understand before noon, {name}?" },
      { es: "\u00bfQu\u00e9 idea te est\u00e1 llamando en silencio hoy, {name}?", en: "What idea is quietly calling you today, {name}?" },
      { es: "\u00bfQu\u00e9 te gustar\u00eda ver con m\u00e1s claridad, {name}?", en: "What would you like to see more clearly, {name}?" },
      { es: "\u00bfQu\u00e9 pregunta merece tu paciencia esta ma\u00f1ana, {name}?", en: "What question deserves your patience this morning, {name}?" },
    ],
    afternoon: [
      { es: "\u00bfQu\u00e9 merece tu atenci\u00f3n esta tarde, {name}?", en: "What deserves your attention this afternoon, {name}?" },
      { es: "\u00bfQu\u00e9 te gustar\u00eda construir, pensamiento a pensamiento, {name}?", en: "What would you like to build, one thought at a time, {name}?" },
      { es: "\u00bfQu\u00e9 pregunta vale la pena sostener hoy, {name}?", en: "What question is worth sitting with today, {name}?" },
      { es: "\u00bfQu\u00e9 te gustar\u00eda aprender esta tarde, {name}?", en: "What would you like to learn this afternoon, {name}?" },
      { es: "\u00bfCon qu\u00e9 est\u00e1s dispuesto a tener paciencia, {name}?", en: "What are you willing to be patient with, {name}?" },
    ],
    evening: [
      { es: "\u00bfQu\u00e9 har\u00e1s con esta noche, {name}?", en: "What will you make of this evening, {name}?" },
      { es: "\u00bfQu\u00e9 merece tu atenci\u00f3n antes de que termine el d\u00eda, {name}?", en: "What deserves your attention before the day closes, {name}?" },
      { es: "\u00bfQu\u00e9 te gustar\u00eda comprender antes de esta noche, {name}?", en: "What would you like to understand before tonight, {name}?" },
      { es: "\u00bfQu\u00e9 quieres descubrir esta noche, {name}?", en: "What do you want to discover tonight, {name}?" },
      { es: "\u00bfQu\u00e9 est\u00e1s listo para comprender, {name}?", en: "What are you ready to make sense of, {name}?" },
    ],
    night: [
      { es: "\u00bfQu\u00e9 sigue pidiendo tu curiosidad esta noche, {name}?", en: "What is still asking for your curiosity tonight, {name}?" },
      { es: "\u00bfQu\u00e9 te gustar\u00eda mirar atr\u00e1s y comprender, {name}?", en: "What would you like to look back on and understand, {name}?" },
      { es: "\u00bfQu\u00e9 est\u00e1s dispuesto a aprender despacio, {name}?", en: "What are you willing to learn slowly, {name}?" },
      { es: "\u00bfQu\u00e9 idea te gustar\u00eda llevar contigo, {name}?", en: "What idea would you like to carry with you, {name}?" },
      { es: "\u00bfCu\u00e1l es la siguiente pregunta honesta, {name}?", en: "What is the next honest question, {name}?" },
    ],
  };

  const SUBTITLES = [
    { es: "La curiosidad abre puertas.", en: "Curiosity opens doors." },
    { es: "Un paso a la vez.", en: "One step at a time." },
    { es: "Piensa, comprende, crea.", en: "Think, understand, create." },
    { es: "Aprender es mirar dos veces.", en: "Learning is looking twice." },
    { es: "La calma tambi\u00e9n ense\u00f1a.", en: "Calm teaches too." },
    { es: "No hay prisa para entender.", en: "There is no rush to understand." },
  ];

  function greetingPair() {
    const raw = (window.AUTH && window.AUTH.user && window.AUTH.user.name) || "friend";
    const name = raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "friend";
    const hour = new Date().getHours();
    const pool = hour < 12 ? GREETINGS.morning : hour < 17 ? GREETINGS.afternoon : hour < 21 ? GREETINGS.evening : GREETINGS.night;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const sub = SUBTITLES[Math.floor(Math.random() * SUBTITLES.length)];
    return {
      es: pick.es.replace("{name}", name),
      en: pick.en.replace("{name}", name),
      subEs: sub.es,
      subEn: sub.en,
    };
  }

  const titleEl = $("c2Title");
  const TITLE_STOP = new Set(["can","you","tell","me","what","is","the","a","an","of","to","in","on","for","and","or","if","how","why","please","explain","this","that","with","my","i","it","do","does","are","was","were","wht","cno","ellme","again"]);
  function shortTitle(text) {
    const clean = String(text || "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
    if (!clean) return "New chat";
    const words = clean.split(" ");
    const picked = words.filter((w) => !TITLE_STOP.has(w.toLowerCase()));
    const use = (picked.length ? picked : words).slice(0, 3).join(" ");
    return (use.slice(0, 32) || "New chat").trim();
  }
  function displayTitle(text) {
    const t = String(text || "").trim() || "New chat";
    return t.length <= 30 ? t : shortTitle(t);
  }
  function setTitle(title) {
    if (titleEl) titleEl.textContent = displayTitle(title);
  }

  function texToPlain(tex) {
    let s = String(tex || "");
    s = s.replace(/\\ce\{([^{}]*)\}/g, "$1");
    s = s.replace(/\\text\{([^{}]*)\}/g, "$1");
    s = s.replace(/\\mathrm\{([^{}]*)\}/g, "$1");
    s = s.replace(/\\operatorname\{([^{}]*)\}/g, "$1");
    s = s.replace(/\\begin\{[^{}]*\}|\\end\{[^{}]*\}/g, "");
    s = s.replace(/\\sqrt\[([^\]]+)\]\{([^{}]*)\}/g, "($1)√($2)");
    s = s.replace(/\\sqrt\{([^{}]*)\}/g, "√($1)");
    for (let i = 0; i < 3; i++) {
      s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)");
    }
    const greek = {
      alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ",
      eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ",
      nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ",
      phi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ",
      Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ",
      Psi: "Ψ", Omega: "Ω"
    };
    s = s.replace(/\\(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega)/g,
      (m, k) => greek[k] || k);
    const ops = {
      pm: "±", mp: "∓", times: "×", cdot: "·", div: "÷", le: "≤", leq: "≤",
      ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈", equiv: "≡",
      propto: "∝", infty: "∞", to: "→", rightarrow: "→", leftarrow: "←",
      Rightarrow: "⇒", Leftarrow: "⇐", leftrightarrow: "↔", sum: "Σ",
      prod: "∏", int: "∫", oint: "∮", partial: "∂", nabla: "∇",
      angle: "∠", perp: "⊥", parallel: "∥", therefore: "∴", because: "∵"
    };
    s = s.replace(/\\(pm|mp|times|cdot|div|leq|le|geq|ge|neq|ne|approx|equiv|propto|infty|to|rightarrow|leftarrow|Rightarrow|Leftarrow|leftrightarrow|sum|prod|int|oint|partial|nabla|angle|perp|parallel|therefore|because)/g,
      (m, k) => ops[k] || k);
    s = s.replace(/\\left|\\right/g, "");
    s = s.replace(/\\[,;:!]/g, " ");
    s = s.replace(/\\quad|\\qquad/g, "  ");
    const sup = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "n": "ⁿ", "+": "⁺", "-": "⁻" };
    const supText = (d) => [...d].map((c) => sup[c] || c).join("");
    s = s.replace(/\^\{([0-9n+\-]+)\}/g, (m, d) => supText(d));
    s = s.replace(/\^([0-9n])/g, (m, d) => supText(d));
    const sub = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };
    const subText = (d) => [...d].map((c) => sub[c] || c).join("");
    s = s.replace(/_\{([0-9]+)\}/g, (m, d) => subText(d));
    s = s.replace(/_([0-9])/g, (m, d) => subText(d));
    s = s.replace(/\\[a-zA-Z]+/g, (m) => m.slice(1));
    s = s.replace(/&/g, " ").replace(/\\\\/g, " ").replace(/[{}]/g, "");
    s = s.replace(/->/g, "→").replace(/<=>/g, "⇌");
    return s.replace(/\s+/g, " ").trim();
  }

  function extractCopyText(bubble) {
    if (!bubble) return "";
    const clone = bubble.cloneNode(true);
    clone.querySelectorAll("img.attach").forEach((img) => img.replaceWith(document.createTextNode(" [image attached] ")));
    clone.querySelectorAll(".katex").forEach((k) => {
      const ann = k.querySelector('annotation[encoding="application/x-tex"]');
      const tex = ann ? ann.textContent : k.textContent;
      k.replaceWith(document.createTextNode(texToPlain(tex)));
    });
    clone.querySelectorAll(".katex-mathml").forEach((n) => n.remove());
    clone.style.cssText = "position:fixed;left:-10000px;top:0;width:760px;white-space:pre-wrap;font:14px/1.5 sans-serif;";
    document.body.appendChild(clone);
    let text = clone.innerText || clone.textContent || "";
    clone.remove();
    return text.replace(/\r\n?/g, "\n").replace(/\u200b/g, "").replace(/\n{3,}/g, "\n\n").trim();
  }

  async function copyText(value) {
    const text = String(value || "").replace(/\r\n?/g, "\n").trim();
    if (!text) return UI.toast("Nothing to copy");
    try {
      await navigator.clipboard.writeText(text);
      UI.toast("Copied");
      return;
    } catch {}
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;left:-10000px;top:0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { document.execCommand("copy"); UI.toast("Copied"); }
    catch { UI.toast("Copy failed"); }
    ta.remove();
  }

  function emptyHTML(first) {
    if (!first) {
      const g = greetingPair();
      return `<div class="c2-empty c2-empty-greeting" id="empty">
      <div class="c2-flip" id="greetingFlip" role="button" tabindex="0" aria-label="Flip greeting">
        <div class="c2-flip-inner">
          <div class="c2-flip-face c2-flip-front">
            <p class="c2-greeting-kicker">Studify &middot; a quiet place to think</p>
            <h2 lang="en">${escHTML(g.en)}</h2>
            <p class="c2-greeting-es">${escHTML(g.subEn)}</p>
            <p class="c2-flip-hint">Tap for Spanish</p>
          </div>
          <div class="c2-flip-face c2-flip-back">
            <p class="c2-greeting-kicker">Studify &middot; un lugar tranquilo para pensar</p>
            <h2 lang="es">${escHTML(g.es)}</h2>
            <p class="c2-greeting-es">${escHTML(g.subEs)}</p>
            <p class="c2-flip-hint">Toca para volver</p>
          </div>
        </div>
      </div>
    </div>`;
    }
    return `<div class="c2-empty" id="empty">
      <div class="c2-mark">Z</div>
      <h2>How can I help today?</h2>
      <p class="section-sub">Ask anything about your HSSC subjects - or start with a suggestion.</p>
      <div class="c2-suggestions">
        <button class="c2-suggestion" data-action="explain" type="button"><span>&#128161;</span><div><strong>Explain a concept</strong><small>Break down a topic step by step</small></div></button>
        <button class="c2-suggestion" data-action="steps" type="button"><span>&Sigma;</span><div><strong>Solve a problem</strong><small>Get the working, not just the answer</small></div></button>
        <button class="c2-suggestion" data-action="exam" type="button"><span>&#128221;</span><div><strong>Exam-style answer</strong><small>Write it the way the board wants</small></div></button>
        <button class="c2-suggestion" data-action="practice" type="button"><span>&#127919;</span><div><strong>Practice questions</strong><small>Test yourself with five questions</small></div></button>
        <button class="c2-suggestion" data-action="test" type="button"><span>&#129504;</span><div><strong>Test my understanding</strong><small>Let Studify quiz you</small></div></button>
      </div>
    </div>`;
  }

  function showEmpty() {
    msgs.innerHTML = emptyHTML(chatCount === 0);
    const flip = $("greetingFlip");
    if (flip) {
      const toggle = () => flip.classList.toggle("flipped");
      flip.addEventListener("click", toggle);
      flip.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      });
    }
    setTitle("New chat");
  }

  function paintUser(user) {
    const name = (user && user.name) || "Guest";
    const plan = user ? (user.email || "") : "Sign in to save chats";
    const avatar = $("c2Avatar");
    const nameEl = $("c2UserName");
    const planEl = $("c2UserPlan");
    const userEl = $("c2User");
    if (avatar) avatar.innerHTML = UI.avatarMarkup(user);
    if (nameEl) nameEl.textContent = name;
    if (planEl) planEl.textContent = plan;
    if (userEl) userEl.title = user ? user.email : "Sign in to save chats";
    applyChatLook(user);
  }

  function applyChatLook(user) {
    const mainEl = document.querySelector(".c2-main");
    if (mainEl) {
      const bg = user && user.chatBg ? String(user.chatBg) : "";
      if (bg && /^[a-z0-9_-]+\.(webp|jpe?g|png)$/i.test(bg)) {
        mainEl.style.setProperty("--chat-bg", `url("/assets/backgrounds/${bg}")`);
        mainEl.classList.add("has-chat-bg");
      } else {
        mainEl.style.removeProperty("--chat-bg");
        mainEl.classList.remove("has-chat-bg");
      }
    }
    const brandBanner = $("c2User");
    const brand = document.querySelector(".c2-brand-row");
    if (brand) brand.classList.remove("has-banner");
    if (brandBanner) {
      const banner = user && user.banner ? String(user.banner) : "";
      if (banner && /^[a-z0-9_-]+\.(webp|svg)$/i.test(banner)) {
        brandBanner.style.setProperty("--side-banner", `url("/assets/banners/${banner}")`);
        brandBanner.classList.add("has-banner");
      } else {
        brandBanner.style.removeProperty("--side-banner");
        brandBanner.classList.remove("has-banner");
      }
    }
  }

  const modalEl = $("c2Modal");
  const modalTitle = $("c2ModalTitle");
  const modalText = $("c2ModalText");
  const modalInput = $("c2ModalInput");
  const modalOk = $("c2ModalOk");
  const modalCancel = $("c2ModalCancel");
  let dialogResolve = null;

  function closeDialog(value) {
    if (!modalEl) return;
    modalEl.hidden = true;
    refreshDialogLock();
    const resolve = dialogResolve;
    dialogResolve = null;
    if (resolve) resolve(value);
  }

  function openDialog({ title, text, okLabel = "OK", danger = false, input = null } = {}) {
    if (!modalEl) return Promise.resolve(false);
    return new Promise((resolve) => {
      dialogResolve = resolve;
      if (modalTitle) modalTitle.textContent = title || "Confirm";
      if (modalText) modalText.textContent = text || "";
      if (modalInput) {
        const hasInput = input !== null && input !== undefined;
        modalInput.hidden = !hasInput;
        modalInput.value = hasInput ? String(input) : "";
      }
      if (modalOk) {
        modalOk.textContent = okLabel;
        modalOk.classList.toggle("danger", !!danger);
      }
      modalEl.hidden = false;
      refreshDialogLock();
      setTimeout(() => {
        if (input !== null && input !== undefined && modalInput) {
          modalInput.focus();
          modalInput.select();
        } else if (modalOk) {
          modalOk.focus();
        }
      }, 40);
    });
  }

  if (modalEl) {
    if (modalCancel) modalCancel.onclick = () => closeDialog(modalInput && !modalInput.hidden ? null : false);
    if (modalOk) modalOk.onclick = () => closeDialog(modalInput && !modalInput.hidden ? (modalInput.value.trim() || null) : true);
    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) closeDialog(modalInput && !modalInput.hidden ? null : false);
    });
    if (modalInput) {
      modalInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); modalOk.click(); }
        if (e.key === "Escape") { e.preventDefault(); closeDialog(null); }
      });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modalEl.hidden) closeDialog(modalInput && !modalInput.hidden ? null : false);
    });
  }

  function refreshDialogLock() {
    const ids = ["c2Modal", "imagesModal", "imageViewer", "shareModal"];
    const someOpen = ids.some((id) => {
      const el = $(id);
      return el && !el.hidden;
    });
    document.body.classList.toggle("dialog-open", someOpen);
  }

  function escHTML(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function mediaFromSrc(src) {
    const m = String(src || "").match(/\/(?:api|vps)\/media\/([\w.-]+)/);
    return m ? m[1] : "";
  }

  function imageShareUrl(mediaId) {
    return location.origin + "/vps/media/" + mediaId;
  }

  function openImageViewer(mediaId, title) {
    if (!mediaId) return;
    viewerMedia = mediaId;
    const img = $("imageViewerImg");
    const modal = $("imageViewer");
    if (img) img.src = "/api/media/" + mediaId;
    if ($("imageViewerTitle")) $("imageViewerTitle").textContent = title || "Chat image";
    if ($("imageViewerSub")) $("imageViewerSub").textContent = "PaperBuddy VPS image - copy the link to share it";
    if ($("imageOpenLink")) $("imageOpenLink").href = "/vps/media/" + mediaId;
    if (modal) modal.hidden = false;
    refreshDialogLock();
  }

  function closeImageViewer() {
    const modal = $("imageViewer");
    if (modal) modal.hidden = true;
    if ($("imageViewerImg")) $("imageViewerImg").removeAttribute("src");
    viewerMedia = "";
    refreshDialogLock();
  }

  async function copyImageLink(mediaId) {
    if (!mediaId) return;
    await copyText(imageShareUrl(mediaId));
  }

  function renderImageLibrary() {
    const count = $("imagesCount");
    if (count) {
      count.textContent = String(chatImageCount);
      count.dataset.empty = chatImageCount ? "0" : "1";
    }
    const tabChat = $("imagesTabChat");
    const tabAll = $("imagesTabAll");
    if (tabChat) {
      tabChat.classList.toggle("on", imagesScope === "chat");
      tabChat.setAttribute("aria-selected", String(imagesScope === "chat"));
    }
    if (tabAll) {
      tabAll.classList.toggle("on", imagesScope === "all");
      tabAll.setAttribute("aria-selected", String(imagesScope === "all"));
    }
    if ($("imagesTitle")) {
      $("imagesTitle").textContent = imagesScope === "all" ? "Media library" : "Media in this chat";
    }
    if ($("imagesSub")) {
      $("imagesSub").textContent = imagesScope === "all"
        ? "Every image and document you have used across your chats."
        : "Images and documents saved to this chat.";
    }
    const grid = $("imagesGrid");
    const empty = $("imagesEmpty");
    if (!grid) return;

    const query = mediaSearch.trim().toLowerCase();
    const filtered = currentImages.filter((img) => {
      const kind = String(img.kind || "image").toLowerCase();
      if (mediaFilter === "image" && kind !== "image") return false;
      if (mediaFilter === "document" && kind === "image") return false;
      if (!query) return true;
      const hay = [img.name, img.prompt, img.chat_title, img.kind].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(query);
    });

    const filterWrap = $("mediaFilters");
    if (filterWrap) {
      filterWrap.querySelectorAll("[data-media-filter]").forEach((btn) => {
        btn.classList.toggle("on", btn.dataset.mediaFilter === mediaFilter);
        btn.setAttribute("aria-pressed", String(btn.dataset.mediaFilter === mediaFilter));
      });
    }
    if ($("mediaSearch") && $("mediaSearch").value !== mediaSearch) $("mediaSearch").value = mediaSearch;

    if (!currentImages.length) {
      grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent = imagesScope === "all"
          ? "No media yet. Send an image or document in any chat and it will appear here."
          : "Send an image or document in this chat and it will appear here.";
      }
      return;
    }
    if (!filtered.length) {
      grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent = query
          ? "No media matches \u201c" + mediaSearch.trim() + "\u201d."
          : "No " + (mediaFilter === "image" ? "images" : "documents") + " here yet.";
      }
      return;
    }
    if (empty) empty.hidden = true;
    grid.innerHTML = filtered.map((img) => {
      const kind = String(img.kind || "image").toLowerCase();
      const isDoc = kind !== "image";
      const media = escHTML(img.media_id || "");
      const fileUrl = escHTML(img.url || ("/vps/media/" + (img.file_id || img.media_id || "")));
      const when = img.created_at ? new Date(img.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
      const prompt = img.prompt ? `<p>${escHTML(img.prompt)}</p>` : "";
      const chat = imagesScope === "all" && img.chat_title ? `<small class="c2-image-chat">${escHTML(img.chat_title)}</small>` : "";
      if (isDoc) {
        const label = String(kind || "DOC").toUpperCase();
        return `<article class="c2-image-card c2-media-doc">
          <div class="c2-media-icon">${label}</div>
          <div class="c2-image-meta">
            <strong class="c2-media-name">${escHTML(img.name || "Document")}</strong>
            <time>${escHTML(when)}</time>
            ${img.pages ? `<small class="c2-media-pages">${img.pages} ${img.pages === 1 ? "page" : "pages"}</small>` : ""}
            ${chat}
            ${prompt}
            <div class="c2-image-actions">
              <button type="button" data-copy-media="${fileUrl}">Copy link</button>
              <a class="c2-media-open" href="${fileUrl}" target="_blank" rel="noopener">Open</a>
            </div>
          </div>
        </article>`;
      }
      return `<article class="c2-image-card">
        <button class="c2-image-thumb" type="button" data-view="${media}" title="Open image">
          <img src="/api/media/${media}" alt="" loading="lazy">
        </button>
        <div class="c2-image-meta">
          <time>${escHTML(when)}</time>
          ${chat}
          ${prompt}
          <div class="c2-image-actions">
            <button type="button" data-copy="${media}">Copy link</button>
            <button type="button" data-view="${media}">Open</button>
          </div>
        </div>
      </article>`;
    }).join("");
  }

  async function loadImages(scope) {
    imagesScope = scope === "all" ? "all" : "chat";
    if (imagesScope === "chat") {
      if (!chatId) {
        currentImages = [];
        chatImageCount = 0;
        renderImageLibrary();
        return;
      }
      try {
        const data = await UI.api("/chat2/" + chatId + "/media");
        currentImages = data.media || data.images || [];
        chatImageCount = currentImages.length;
      } catch {
        currentImages = [];
        chatImageCount = 0;
      }
    } else {
      try {
        const data = await UI.api("/media");
        currentImages = data.media || data.images || [];
      } catch {
        currentImages = [];
      }
    }
    renderImageLibrary();
  }

  async function openImagesLibrary() {
    const modal = $("imagesModal");
    if (modal) modal.hidden = false;
    refreshDialogLock();
    imagesScope = chatId ? "chat" : "all";
    mediaFilter = "all";
    mediaSearch = "";
    await loadImages(imagesScope);
  }

  function closeImagesLibrary() {
    const modal = $("imagesModal");
    if (modal) modal.hidden = true;
    refreshDialogLock();
  }

  async function shareCurrent() {
    if (!chatId) return UI.toast("Start a chat first");
    try {
      const data = await UI.api("/chat2/" + chatId + "/share", { method: "POST" });
      if ($("shareLink")) $("shareLink").value = data.url || "";
      if ($("shareText")) $("shareText").textContent = "Anyone with this link can view this chat read-only.";
      const modal = $("shareModal");
      if (modal) modal.hidden = false;
      refreshDialogLock();
      if ($("shareLink")) {
        $("shareLink").focus();
        $("shareLink").select();
      }
    } catch (e) {
      UI.toast(e && e.message ? e.message : "Could not create share link");
    }
  }

  function closeShareDialog() {
    const modal = $("shareModal");
    if (modal) modal.hidden = true;
    refreshDialogLock();
  }

  async function copyShareLink() {
    const value = $("shareLink") ? $("shareLink").value : "";
    if (value) await copyText(value);
  }

  function openShareLink() {
    const value = $("shareLink") ? $("shareLink").value : "";
    if (value) window.open(value, "_blank", "noopener");
  }

  async function disableShare() {
    if (!chatId) return;
    try {
      await UI.api("/chat2/" + chatId + "/share", { method: "DELETE" });
      UI.toast("Sharing disabled");
      closeShareDialog();
    } catch {
      UI.toast("Could not disable sharing");
    }
  }

  const imagesGridEl = $("imagesGrid");
  if (imagesGridEl) {
    imagesGridEl.addEventListener("click", (e) => {
      const copyMedia = e.target.closest("[data-copy-media]");
      if (copyMedia) {
        copyText(location.origin + copyMedia.dataset.copyMedia);
        return;
      }
      const btn = e.target.closest("[data-view], [data-copy]");
      if (!btn) return;
      if (btn.dataset.copy) copyImageLink(btn.dataset.copy);
      else openImageViewer(btn.dataset.view, "Chat image");
    });
  }

  const imagesBtn = $("imagesBtn");
  if (imagesBtn) imagesBtn.onclick = openImagesLibrary;
  if ($("imagesTabChat")) $("imagesTabChat").onclick = () => loadImages("chat");
  if ($("imagesTabAll")) $("imagesTabAll").onclick = () => loadImages("all");
  if ($("mediaSearch")) {
    $("mediaSearch").addEventListener("input", (e) => {
      mediaSearch = e.target.value || "";
      renderImageLibrary();
    });
  }
  if ($("mediaFilters")) {
    $("mediaFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-media-filter]");
      if (!btn) return;
      mediaFilter = btn.dataset.mediaFilter || "all";
      renderImageLibrary();
    });
  }
  if ($("imagesClose")) $("imagesClose").onclick = closeImagesLibrary;
  if ($("imagesModal")) $("imagesModal").addEventListener("click", (e) => { if (e.target === $("imagesModal")) closeImagesLibrary(); });

  if ($("imageViewerClose")) $("imageViewerClose").onclick = closeImageViewer;
  if ($("imageViewer")) $("imageViewer").addEventListener("click", (e) => { if (e.target === $("imageViewer")) closeImageViewer(); });
  if ($("imageCopyLink")) $("imageCopyLink").onclick = () => copyImageLink(viewerMedia);

  if ($("shareClose")) $("shareClose").onclick = closeShareDialog;
  if ($("shareCopy")) $("shareCopy").onclick = copyShareLink;
  if ($("shareOpen")) $("shareOpen").onclick = openShareLink;
  if ($("shareDisable")) $("shareDisable").onclick = disableShare;
  if ($("shareModal")) $("shareModal").addEventListener("click", (e) => { if (e.target === $("shareModal")) closeShareDialog(); });

  msgs.addEventListener("click", (e) => {
    const img = e.target.closest("img.attach");
    if (!img) return;
    const media = img.dataset.media || mediaFromSrc(img.getAttribute("src"));
    if (media) openImageViewer(media, "Chat image");
  });
  msgs.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("img.attach")) {
      e.preventDefault();
      const media = e.target.dataset.media || mediaFromSrc(e.target.getAttribute("src"));
      if (media) openImageViewer(media, "Chat image");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if ($("imageViewer") && !$("imageViewer").hidden) return closeImageViewer();
    if ($("imagesModal") && !$("imagesModal").hidden) return closeImagesLibrary();
    if ($("shareModal") && !$("shareModal").hidden) return closeShareDialog();
  });

  async function copyConversation() {
    const rows = [...msgs.querySelectorAll(".msg-row")];
    if (!rows.length) return UI.toast("Nothing to copy yet");
    const parts = rows.map((row) => {
      const role = row.classList.contains("user") ? "You" : "Studify";
      const bubble = row.querySelector(".bubble");
      return role + ":\n" + (extractCopyText(bubble) || "");
    });
    await copyText(parts.join("\n\n"));
  }

  async function renameCurrent() {
    if (!chatId) return UI.toast("Open a chat first");
    const current = titleEl ? titleEl.textContent : "Chat";
    const title = await openDialog({
      title: "Rename chat",
      text: "Give this chat a short, clear name.",
      okLabel: "Save",
      input: current,
    });
    if (!title || !String(title).trim()) return;
    try {
      await UI.api("/chat2/" + chatId + "/retitle", { method: "POST", body: JSON.stringify({ title: String(title).trim() }) });
      setTitle(String(title).trim());
      loadList($("search").value.trim());
      UI.toast("Renamed");
    } catch { UI.toast("Could not rename"); }
  }

  async function deleteCurrent() {
    if (!chatId) return UI.toast("Open a chat first");
    const ok = await openDialog({
      title: "Delete chat?",
      text: "This chat and all its messages will be permanently removed.",
      okLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    if (streaming && controller) controller.abort();
    try {
      await fetch("/api/chat2/" + chatId, { method: "DELETE", credentials: "same-origin" });
      chatId = null;
      currentImages = [];
      chatImageCount = 0;
      renderImageLibrary();
      showEmpty();
      loadList($("search").value.trim());
    } catch { UI.toast("Could not delete"); }
  }


  /* ---------- helpers ---------- */
  function paint(bubble, text, streaming) {
    const opts = { streaming: !!streaming };
    bubble.innerHTML = window.PBMarkdown
      ? window.PBMarkdown.render(text, opts)
      : String(text == null ? "" : text);
  }

  function stopStreamPaint() {
    if (streamPaintTimer) {
      clearTimeout(streamPaintTimer);
      streamPaintTimer = null;
    }
    if (streamPaintFrame) {
      cancelAnimationFrame(streamPaintFrame);
      streamPaintFrame = 0;
    }
    streamPaintText = "";
    streamPaintBubble = null;
  }

  function scheduleStreamPaint(bubble, text) {
    streamPaintBubble = bubble;
    streamPaintText = text;
    if (streamPaintTimer) return;
    streamPaintTimer = setTimeout(() => {
      streamPaintTimer = null;
      if (!streamPaintBubble) return;
      if (streamPaintFrame) cancelAnimationFrame(streamPaintFrame);
      streamPaintFrame = requestAnimationFrame(() => {
        streamPaintFrame = 0;
        if (streamPaintBubble && streamPaintText) {
          paint(streamPaintBubble, streamPaintText, true);
          scroll();
        }
      });
    }, 110);
  }

  let stickToBottom = true;
  const BOTTOM_GAP = 48;

  function atBottom() {
    return msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight <= BOTTOM_GAP;
  }

  function scroll(force = false) {
    if (force) stickToBottom = true;
    if (stickToBottom) msgs.scrollTop = msgs.scrollHeight;
  }

  msgs.addEventListener("scroll", () => {
    stickToBottom = atBottom();
  }, { passive: true });

  function actions(row, msg) {
    row.querySelectorAll(".m-actions").forEach((n) => n.remove());
    const bar = document.createElement("div");
    bar.className = "m-actions";
    bar.innerHTML = '<button data-a="copy" title="Copy">Copy</button>' +
      '<button data-a="good" title="Helpful">👍</button>' +
      '<button data-a="bad" title="Not helpful">👎</button>';
    const copyBtn = bar.querySelector('[data-a="copy"]');
    copyBtn.onclick = async () => {
      const bubble = row.querySelector(".bubble");
      await copyText(extractCopyText(bubble) || msg.content || "");
      copyBtn.textContent = "Copied";
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1300);
    };
    const fb = async (v) => {
      if (!msg.id) return UI.toast("Save the chat first");
      try {
        await UI.api("/chat2/message/" + msg.id + "/feedback", { method: "POST", body: JSON.stringify({ value: v }) });
        UI.toast(v === 1 ? "Thanks!" : "Noted, thanks");
      } catch {}
    };
    bar.querySelector('[data-a="good"]').onclick = () => fb(1);
    bar.querySelector('[data-a="bad"]').onclick = () => fb(-1);
    row.appendChild(bar);
  }

  function removeChatEnd() {
    msgs.querySelectorAll(".c2-end-actions").forEach((n) => n.remove());
  }

  function lastChatMessageRow() {
    const rows = [...msgs.querySelectorAll(".msg-row")];
    const last = rows[rows.length - 1];
    return last && last.classList.contains("bot") ? last : null;
  }

  async function retryLastAnswer() {
    if (streaming) return;
    if (!chatId) return UI.toast("Start a chat first");
    const last = lastChatMessageRow();
    if (!last) return UI.toast("Nothing to retry");
    last.remove();
    removeChatEnd();
    scroll(true);
    await send("", "", true);
  }

  async function branchChat() {
    if (!chatId) return UI.toast("Start a chat first");
    try {
      const data = await UI.api("/chat2/" + chatId + "/branch", { method: "POST" });
      UI.toast("Branched to a new chat");
      await openChat(data.id);
    } catch (e) {
      UI.toast(e && e.message ? e.message : "Could not branch this chat");
    }
  }

  function renderChatEnd() {
    removeChatEnd();
    if (streaming || !chatId) return;
    const last = lastChatMessageRow();
    if (!last) return;
    const bar = document.createElement("div");
    bar.className = "c2-end-actions";
    bar.innerHTML = `
      <button type="button" class="c2-end-btn" data-end="share" title="Share this chat">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>
        <span>Share</span>
      </button>
      <div class="c2-end-more-wrap">
        <button type="button" class="c2-end-btn c2-end-dots" data-end="more" title="More chat actions" aria-haspopup="menu" aria-expanded="false">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>
        </button>
        <div class="c2-end-menu" role="menu" hidden>
          <button type="button" data-end="retry" role="menuitem">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>
            <span><strong>Retry answer</strong><small>Ask the model to answer again</small></span>
          </button>
          <button type="button" data-end="branch" role="menuitem">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="12" r="2.2"/><path d="M6 7.2v9.6"/><path d="M6 12h9.8"/></svg>
            <span><strong>Branch to new chat</strong><small>Continue without changing this one</small></span>
          </button>
        </div>
      </div>`;
    const share = bar.querySelector('[data-end="share"]');
    const dots = bar.querySelector('[data-end="more"]');
    const menu = bar.querySelector(".c2-end-menu");
    share.onclick = () => shareCurrent();
    dots.onclick = (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
      dots.setAttribute("aria-expanded", String(!menu.hidden));
    };
    bar.querySelector('[data-end="retry"]').onclick = () => {
      menu.hidden = true;
      retryLastAnswer();
    };
    bar.querySelector('[data-end="branch"]').onclick = () => {
      menu.hidden = true;
      branchChat();
    };
    msgs.appendChild(bar);
    scroll();
  }

  function metaOf(m) {
    if (!m) return {};
    if (typeof m === "object") return m;
    try { return JSON.parse(m); } catch { return {}; }
  }

  function metaImages(m) {
    const meta = metaOf(m);
    if (Array.isArray(meta.images)) return meta.images.filter(Boolean).slice(0, 4);
    if (meta.image) return [meta.image];
    return [];
  }

  function metaDocuments(m) {
    const meta = metaOf(m);
    return Array.isArray(meta.documents) ? meta.documents.slice(0, 4) : [];
  }

  function addMessage(role, text, meta) {
    $("empty")?.remove();
    removeChatEnd();
    const row = document.createElement("div");
    row.className = "msg-row " + (role === "user" ? "user" : "bot");
    const bubble = document.createElement("div");
    bubble.className = "bubble " + (role === "user" ? "user" : "bot");
    row.appendChild(bubble);
    if (role === "user") {
      const metaObj = metaOf(meta);
      bubble.textContent = text;
      if (window.AUTH && window.AUTH.user) {
        const av = document.createElement("span");
        av.className = "msg-avatar";
        av.innerHTML = UI.avatarMarkup(window.AUTH.user);
        row.appendChild(av);
      }

      const images = metaImages(metaObj);
      if (images.length) {
        const grid = document.createElement("div");
        grid.className = "attach-grid" + (images.length === 1 ? " one" : "");
        images.forEach((img) => {
          const i = document.createElement("img");
          i.className = "attach chat-image";
          i.src = "/api/media/" + img;
          i.alt = "attached image";
          i.dataset.media = img;
          i.tabIndex = 0;
          i.setAttribute("role", "button");
          i.title = "Open image";
          grid.appendChild(i);
        });
        bubble.appendChild(grid);
      }

      const docs = metaDocuments(metaObj);
      if (docs.length) {
        const wrap = document.createElement("div");
        wrap.className = "attach-docs";
        docs.forEach((d) => {
          const card = document.createElement(d.id ? "a" : "div");
          card.className = "attach-doc";
          if (d.id) {
            card.href = "/vps/media/" + d.id;
            card.target = "_blank";
            card.rel = "noopener";
          }
          const icon = document.createElement("span");
          icon.className = "attach-doc-icon";
          icon.textContent = String(d.kind || "FILE").toUpperCase();
          const info = document.createElement("span");
          info.className = "attach-doc-info";
          const name = document.createElement("strong");
          name.textContent = d.name || "Document";
          const line = document.createElement("small");
          line.textContent = [String(d.kind || "").toUpperCase(), d.pages ? (d.pages === 1 ? "1 page" : d.pages + " pages") : ""].filter(Boolean).join(" · ");
          info.append(name, line);
          card.append(icon, info);
          wrap.appendChild(card);
        });
        bubble.appendChild(wrap);
      }
    } else paint(bubble, text);
    msgs.appendChild(row);
    if (role === "assistant") {
      const tag = document.createElement("div");
      tag.className = "msg-tag";
      tag.textContent = "Studify";
      row.appendChild(tag);
      actions(row, { content: text, id: meta && meta.id, bubble });
    }
    scroll();
    return { row, bubble };
  }

  function typingBubble(label) {
    const row = document.createElement("div");
    row.className = "msg-row bot";
    const text = label ? `<span class="typing-label">${escHTML(label)}</span>` : "";
    row.innerHTML = `<div class="bubble bot"><span class="typing-wrap">${text}<span class="typing"><i></i><i></i><i></i></span></span></div>`;
    msgs.appendChild(row);
    scroll(true);
    return row;
  }

  /* ---------- context ---------- */
  function readContext() {
    const board = curriculum && !/^(general|any|other)$/i.test(curriculum) ? curriculum : "";
    context = board ? { board } : {};
  }
  async function pushContext() {}

  /* ---------- chats ---------- */
  async function loadList(filter) {
    try {
      const data = filter
        ? await UI.api("/search?q=" + encodeURIComponent(filter))
        : await UI.api("/chat2/list");
      const previousCount = chatCount;
      chatCount = (data.chats || []).length;
      const host = $("chatList");
      host.innerHTML = "";
      (data.chats || []).forEach((c) => {
        const row = document.createElement("div");
        row.className = "c2-item-row";

        const label = document.createElement("button");
        label.className = "c2-item" + (c.id === chatId ? " on" : "") + (c.pinned ? " pinned" : "");
        label.textContent = displayTitle(c.title || "New chat");
        label.title = c.title || "";
        label.onclick = () => openChat(c.id);

        const tools = document.createElement("span");
        tools.className = "c2-tools";
        const pin = document.createElement("button");
        pin.type = "button";
        pin.className = "c2-pin" + (c.pinned ? " on" : "");
        pin.title = c.pinned ? "Unpin chat" : "Pin chat";
        pin.setAttribute("aria-label", pin.title);
        pin.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 3h6l-1 8 4 4H6l4-4-1-8Z"/></svg>';
        pin.onclick = async (e) => {
          e.stopPropagation();
          pin.disabled = true;
          try {
            await UI.api("/chat2/" + c.id + "/pin", { method: "POST", body: JSON.stringify({ pinned: !c.pinned }) });
            loadList($("search").value.trim());
          } catch {
            pin.disabled = false;
            UI.toast("Could not update pin");
          }
        };

        const ren = document.createElement("button");
        ren.type = "button";
        ren.title = "Rename";
        ren.setAttribute("aria-label", "Rename chat");
        ren.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>';

        const del = document.createElement("button");
        del.type = "button";
        del.title = "Delete";
        del.setAttribute("aria-label", "Delete chat");
        del.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>';

        tools.appendChild(pin);
        tools.appendChild(ren);
        tools.appendChild(del);

        ren.onclick = (e) => {
          e.stopPropagation();
          const input = document.createElement("input");
          input.className = "c2-rename-input";
          input.value = c.title || "";
          input.maxLength = 60;
          row.replaceChild(input, label);
          input.focus();
          input.select();

          let done = false;
          const commit = async (save) => {
            if (done) return;
            done = true;
            const title = input.value.trim();
            if (save && title && title !== c.title) {
              try {
                await UI.api("/chat2/" + c.id + "/retitle", { method: "POST", body: JSON.stringify({ title }) });
              } catch { UI.toast("Could not rename"); }
            }
            loadList($("search").value.trim());
          };
          input.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter") { ev.preventDefault(); commit(true); }
            if (ev.key === "Escape") { ev.preventDefault(); commit(false); }
          });
          input.addEventListener("blur", () => commit(true));
        };

        del.onclick = async (e) => {
          e.stopPropagation();
          const ok = await openDialog({
            title: "Delete chat?",
            text: "This chat and all its messages will be permanently removed.",
            okLabel: "Delete",
            danger: true,
          });
          if (!ok) return;
          try {
            await fetch("/api/chat2/" + c.id, { method: "DELETE", credentials: "same-origin" });
            if (c.id === chatId) {
              chatId = null;
              currentImages = [];
              chatImageCount = 0;
              renderImageLibrary();
              msgs.innerHTML = '<div class="c2-empty"><h2>Studify</h2><p class="section-sub">Ask anything — or start with:</p></div>';
            }
            loadList($("search").value.trim());
          } catch { UI.toast("Could not delete"); }
        };

        row.appendChild(label);
        row.appendChild(tools);
        host.appendChild(row);
      });
      if (!(data.chats || []).length) host.innerHTML = '<div class="section-sub" style="font-size:12px;padding:6px">No chats yet.</div>';
      if (!chatId && previousCount !== chatCount) showEmpty();
    } catch {}
  }

  async function openChat(id) {
    if (streaming && controller) controller.abort();
    stopStreamPaint();
    try {
      const data = await UI.api("/chat2/" + id);
      chatId = id;
      setTitle(data.chat && data.chat.title);

      msgs.innerHTML = "";
      (data.messages || []).forEach((m) => {
        const mm = metaOf(m.meta);
        addMessage(m.role, m.content, { id: m.id, ...mm });
      });
      if (!(data.messages || []).length) msgs.innerHTML = '<div class="c2-empty"><h2>Studify</h2><p class="section-sub">Ask anything — or start with:</p></div>';
      loadList($("search").value.trim());
      loadImages();
      renderChatEnd();
      closeDrawer();
      scroll(true);
    } catch (e) { UI.toast(e.message || "Could not open chat"); }
  }

  async function ensureChat() {
    if (chatId) return chatId;
    readContext();
    const r = await UI.api("/chat2/new", { method: "POST", body: JSON.stringify(context) });
    chatId = r.id;
    msgs.innerHTML = "";
    loadList();
    return chatId;
  }

  $("newChat").onclick = async () => {
    if (streaming && controller) controller.abort();
    stopStreamPaint();
    chatId = null;
    clearAttachments();
    $("input").value = "";
    $("input").style.height = "44px";
    showEmpty();
    currentImages = [];
    chatImageCount = 0;
    renderImageLibrary();
    loadList();
  };

  function closeDrawer() {
    $("side").classList.remove("open");
    $("sideBackdrop").classList.remove("on");
  }
  $("toggleSide").onclick = () => {
    const open = $("side").classList.toggle("open");
    $("sideBackdrop").classList.toggle("on", open);
  };
  $("sideBackdrop").onclick = closeDrawer;
  const closeSideBtn = $("closeSide");
  if (closeSideBtn) closeSideBtn.onclick = closeDrawer;
  $("search").addEventListener("input", (e) => loadList(e.target.value.trim()));


  /* ---------- attachments ---------- */
  let uploading = false;
  let addingFiles = false;
  const MAX_ATTACHMENTS = 4;

  function formatSize(bytes) {
    const n = Number(bytes) || 0;
    if (!n) return "";
    return n >= 1024 * 1024 ? (n / (1024 * 1024)).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  }

  function attachmentStatus(a) {
    const size = formatSize(a.size);
    if (a.status === "ready") {
      if (a.kind === "image") return "Image" + (size ? " · " + size : "");
      const label = String(a.kind || "FILE").toUpperCase();
      const pages = a.kind === "pdf" && a.pages ? (a.pages === 1 ? " · 1 page" : " · " + a.pages + " pages") : "";
      return label + pages + (size ? " · " + size : "");
    }
    if (a.status === "reading") {
      if (a.kind === "pdf") return "Extracting text from PDF...";
      if (a.kind === "docx") return "Reading DOCX...";
      if (a.kind === "xlsx" || a.kind === "xls") return "Reading Excel...";
      if (a.kind === "pptx") return "Reading PowerPoint...";
      if (a.kind === "txt" || a.kind === "md" || a.kind === "csv") return "Reading text file...";
      return "Preparing image...";
    }
    if (a.status === "uploading") return (a.uploadLabel || "Uploading...") + " " + (a.progress || 0) + "%";
    return "Preparing...";
  }

  function renderAttachments() {
    const tray = $("attachTray");
    if (!tray) return;
    tray.innerHTML = "";
    tray.hidden = !pendingAttachments.length;
    pendingAttachments.forEach((a) => {
      const card = document.createElement("div");
      card.className = "c2-attach-card";
      card.dataset.key = a.key;

      const thumb = document.createElement("div");
      thumb.className = "c2-attach-thumb";
      if (a.previewUrl) {
        const img = document.createElement("img");
        img.src = a.previewUrl;
        img.alt = "";
        thumb.appendChild(img);
      } else {
        thumb.classList.add("doc-text");
        thumb.textContent = a.kind === "image" ? "IMG" : String(a.kind || "FILE").toUpperCase();
      }

      const info = document.createElement("div");
      info.className = "c2-attach-info";
      const name = document.createElement("strong");
      name.textContent = a.name;
      const status = document.createElement("span");
      status.textContent = attachmentStatus(a);
      const bar = document.createElement("div");
      bar.className = "c2-attach-bar";
      const fill = document.createElement("i");
      fill.style.width = a.status === "ready" ? "100%" : (a.progress || 0) + "%";
      bar.appendChild(fill);
      info.append(name, status, bar);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "c2-attach-remove";
      remove.setAttribute("aria-label", "Remove attachment");
      remove.textContent = "×";
      remove.onclick = (e) => { e.stopPropagation(); removeAttachment(a.key); };

      card.append(thumb, info, remove);
      tray.appendChild(card);
      a.el = card;
    });
  }

  function updateAttachmentProgress(a, pct) {
    if (a.status === "ready") return;
    a.progress = Math.max(a.progress || 0, Math.min(100, Number(pct) || 0));
    a.status = "uploading";
    if (!a.el) return;
    const status = a.el.querySelector(".c2-attach-info span");
    const fill = a.el.querySelector(".c2-attach-bar i");
    if (status) status.textContent = attachmentStatus(a);
    if (fill) fill.style.width = a.progress + "%";
  }

  function removeAttachment(key) {
    const i = pendingAttachments.findIndex((a) => a.key === key);
    if (i === -1) return;
    const [a] = pendingAttachments.splice(i, 1);
    if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
    renderAttachments();
  }

  function clearAttachments() {
    pendingAttachments.forEach((a) => { if (a.previewUrl) URL.revokeObjectURL(a.previewUrl); });
    pendingAttachments = [];
    renderAttachments();
    if ($("file")) $("file").value = "";
    if ($("cameraFile")) $("cameraFile").value = "";
  }

  function imageExt(file) {
    const t = (file.type || "").toLowerCase();
    if (t.includes("png")) return "png";
    if (t.includes("webp")) return "webp";
    if (t.includes("jpeg") || t.includes("jpg")) return "jpg";
    const n = (file.name || "").toLowerCase();
    if (n.endsWith(".png")) return "png";
    if (n.endsWith(".webp")) return "webp";
    if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "jpg";
    return "";
  }

  async function loadImageSource(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file); } catch {}
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  }

  async function shrinkImage(file, max = 2000, quality = 0.84) {
    try {
      const source = await loadImageSource(file);
      const width = source.width || source.naturalWidth || 0;
      const height = source.height || source.naturalHeight || 0;
      if (!width || !height) return null;
      const scale = Math.min(1, max / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.filter = "contrast(1.05) brightness(1.03)";
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      ctx.filter = "none";
      source.close?.();
      return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    } catch {
      return null;
    }
  }

  async function readPdf(file) {
    if (!window.pdfjsLib) throw new Error("PDF reader not loaded");
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const maxPages = Math.min(pdf.numPages, 200);
    const textParts = [];
    let total = 0;

    for (let n = 1; n <= maxPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const pageText = content.items.map((it) => it.str).join(" ").replace(/\s+/g, " ").trim();
      if (pageText) {
        const part = "Page " + n + ": " + pageText;
        textParts.push(part);
        total += part.length;
      }
      if (total >= 120000) break;
    }

    const text = textParts.join("\n\n").slice(0, 120000);
    const readable = text.replace(/Page \d+:/g, "").replace(/\s+/g, " ").trim();
    if (readable.length < 40) {
      throw new Error("This PDF has no selectable text. Upload photos of the pages instead.");
    }
    return { pages: pdf.numPages, text };
  }

  async function docxToText(file) {
    if (!window.mammoth) throw new Error("DOCX reader not loaded");
    const arrayBuffer = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer });
    return String(result.value || "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 120000);
  }

  function uploadOnce(blob, ext, name, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/upload");
      xhr.setRequestHeader("x-ext", ext);
      xhr.setRequestHeader("content-type", "application/octet-stream");
      uploading = true;
      if ($("attach")) $("attach").disabled = true;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        uploading = false;
        if ($("attach")) $("attach").disabled = false;
        try {
          const data = JSON.parse(xhr.responseText || "{}");
          if (xhr.status !== 200 || !data.id) return reject(new Error((data.error || "Upload failed") + " (" + xhr.status + ")"));
          if (onProgress) onProgress(100);
          resolve(data);
        } catch (err) { reject(err); }
      };
      xhr.onerror = () => {
        uploading = false;
        if ($("attach")) $("attach").disabled = false;
        reject(new Error("Network error"));
      };
      xhr.send(blob);
    });
  }

  async function uploadBlob(blob, ext, name, onProgress) {
    try {
      return await uploadOnce(blob, ext, name, onProgress);
    } catch (err) {
      if (/Network error|Upload failed \((5\d\d|0)\)|\b50[0-9]\b/i.test(String(err && err.message || ""))) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        return uploadOnce(blob, ext, name, onProgress);
      }
      throw err;
    }
  }

  const DOC_KINDS = ["pdf", "docx", "xlsx", "xls", "csv", "txt", "md", "pptx", "ppt"];
  const DOC_MIME = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "application/vnd.ms-excel": "xls",
    "text/csv": "csv",
    "text/plain": "txt",
    "text/markdown": "md",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
    "application/vnd.ms-powerpoint": "ppt",
  };

  function extensionOf(name) {
    const parts = String(name || "").split(".");
    return parts.length > 1 ? parts.pop().toLowerCase() : "";
  }

  function xmlText(value) {
    return String(value || "")
      .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'");
  }

  async function readTextFile(file) {
    return String(await file.text()).replace(/\r\n/g, "\n").slice(0, 120000);
  }

  async function readSheet(file) {
    if (!window.XLSX) throw new Error("Excel reader not loaded. Check your connection and try again.");
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: "array" });
    const parts = (wb.SheetNames || []).map((name) => {
      const csv = window.XLSX.utils.sheet_to_csv(wb.Sheets[name] || {});
      return "Sheet " + name + ":\n" + csv;
    });
    return parts.join("\n\n").slice(0, 120000);
  }

  async function readPptx(file) {
    if (!window.JSZip) throw new Error("PowerPoint reader not loaded. Check your connection and try again.");
    const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
    const names = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => Number(a.match(/(\d+)/)[1]) - Number(b.match(/(\d+)/)[1]));
    const parts = [];
    for (const name of names) {
      const xml = await zip.files[name].async("string");
      const text = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)]
        .map((m) => xmlText(m[1])).join(" ").replace(/\s+/g, " ").trim();
      if (text) parts.push("Slide " + Number(name.match(/(\d+)/)[1]) + ": " + text);
    }
    return parts.join("\n\n").slice(0, 120000);
  }

  async function addAttachment(file, opts = {}) {
    if (!file) return;
    const camera = !!opts.camera;
    const type = String(file.type || "");
    const fileName = String(file.name || "");
    const extName = extensionOf(fileName);
    const docKind = camera ? "" : (DOC_MIME[type] || (DOC_KINDS.includes(extName) ? extName : ""));
    const isDoc = !!docKind;
    const isImage = !isDoc && (camera || type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(fileName));
    if (!isImage && !isDoc) return UI.toast("Only images and documents are supported");
    if (isDoc && file.size > 10 * 1024 * 1024) return UI.toast("Document must be under 10 MB");
    if (isImage && file.size > 20 * 1024 * 1024) return UI.toast("Image is too large");

    const a = {
      key: crypto.randomUUID(),
      kind: isImage ? "image" : docKind,
      name: fileName || (isImage ? "camera.jpg" : "document." + docKind),
      size: file.size,
      previewUrl: "",
      mediaId: "",
      fileId: "",
      text: "",
      pages: isImage ? 1 : 0,
      status: "reading",
      progress: 0,
      el: null,
    };
    pendingAttachments.push(a);
    renderAttachments();

    try {
      if (isImage) {
        let blob = file;
        let ext = imageExt(file);
        const mustShrink = !ext || camera || file.size > 1.2 * 1024 * 1024;
        if (mustShrink) {
          const small = await shrinkImage(file, camera ? 1800 : 2000, camera ? 0.82 : 0.84);
          if (small) {
            blob = small;
            ext = "jpg";
            a.name = (fileName || "camera").replace(/\.[^.]+$/, "") + ".jpg";
          }
        }
        if (!ext) throw new Error("Could not prepare this photo. Try again or pick it from your gallery.");
        if (blob.size > 5 * 1024 * 1024) throw new Error("Image must be under 5 MB");
        a.previewUrl = URL.createObjectURL(blob);
        a.size = blob.size;
        a.uploadLabel = "Uploading image...";
        a.status = "uploading";
        renderAttachments();
        const data = await uploadBlob(blob, ext, a.name, (pct) => updateAttachmentProgress(a, pct));
        a.mediaId = data.id;
      } else {
        let text = "";
        if (docKind === "pdf") {
          const r = await readPdf(file);
          a.pages = r.pages;
          text = r.text;
        } else if (docKind === "docx") {
          text = await docxToText(file);
        } else if (docKind === "xlsx" || docKind === "xls") {
          text = await readSheet(file);
        } else if (docKind === "pptx") {
          text = await readPptx(file);
        } else if (docKind === "ppt") {
          throw new Error("Please save the PowerPoint as .pptx and upload that.");
        } else {
          text = await readTextFile(file);
        }
        if (!text || !text.trim()) throw new Error("That document has no readable text.");
        a.text = text;
        a.size = file.size;
        a.uploadLabel = "Uploading " + (docKind === "xlsx" || docKind === "xls" ? "spreadsheet" : docKind === "pptx" ? "presentation" : docKind.toUpperCase()) + "...";
        a.status = "uploading";
        renderAttachments();
        const data = await uploadBlob(file, docKind, a.name, (pct) => updateAttachmentProgress(a, pct));
        a.fileId = data.id;
        a.mediaId = "";
      }
      a.status = "ready";
      a.progress = 100;
      renderAttachments();
    } catch (e) {
      const i = pendingAttachments.findIndex((x) => x.key === a.key);
      if (i !== -1) pendingAttachments.splice(i, 1);
      if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
      renderAttachments();
      UI.toast(e.message || "Could not attach file");
    }
  }

  async function addFiles(files, opts = {}) {
    const list = Array.from(files || []).filter(Boolean);
    if (!list.length) return;
    if (addingFiles) return UI.toast("Wait for the current attachments to finish");
    addingFiles = true;
    try {
      const room = Math.max(0, MAX_ATTACHMENTS - pendingAttachments.length);
      if (!room) return UI.toast("You can attach up to 4 images or documents");
      const take = list.slice(0, room);
      if (list.length > room) UI.toast("You can attach up to 4 images or documents");
      for (const f of take) await addAttachment(f, opts);
    } finally {
      addingFiles = false;
    }
  }

  function pastedFiles(e) {
    const dt = e.clipboardData;
    if (!dt) return [];
    if (dt.files && dt.files.length) return Array.from(dt.files);
    const out = [];
    for (const item of dt.items || []) {
      if (item.kind !== "file") continue;
      const f = item.getAsFile();
      if (f) out.push(f);
    }
    return out;
  }

  const attachBtn = $("attach");
  const attachMenu = $("attachMenu");
  function closeAttachMenu() {
    if (!attachMenu) return;
    attachMenu.hidden = true;
    if (attachBtn) attachBtn.setAttribute("aria-expanded", "false");
  }
  if (attachBtn && attachMenu) {
    attachBtn.onclick = (e) => {
      e.stopPropagation();
      const open = attachMenu.hidden;
      attachMenu.hidden = !open;
      attachBtn.setAttribute("aria-expanded", String(open));
      if (open && window.PhoneCam) window.PhoneCam.probeNow();
    };
    attachMenu.querySelectorAll("[data-attach]").forEach((item) => {
      item.onclick = () => {
        closeAttachMenu();
        if (item.dataset.attach === "image") $("file").click();
        else if (item.dataset.attach === "doc") $("fileDocs").click();
        else if (item.dataset.attach === "camera") $("cameraFile").click();
        else if (item.dataset.attach === "phonecam") captureFromPhone();
      };
    });
    document.addEventListener("click", (e) => {
      if (!attachMenu.hidden && !attachMenu.contains(e.target) && e.target !== attachBtn) closeAttachMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAttachMenu();
    });
  }

  $("file").addEventListener("change", (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    addFiles(files);
  });
  if ($("fileDocs")) {
    $("fileDocs").addEventListener("change", (e) => {
      const files = e.target.files ? Array.from(e.target.files) : [];
      e.target.value = "";
      addFiles(files);
    });
  }
  if ($("cameraFile")) {
    $("cameraFile").addEventListener("change", (e) => {
      const files = e.target.files ? Array.from(e.target.files) : [];
      e.target.value = "";
      addFiles(files, { camera: true });
    });
  }


  /* ---------- USB phone camera ---------- */
  const phoneCamBtn = $("phoneCamBtn");
  const attachPhoneCam = $("attachPhoneCam");
  const attachPhoneCamSub = $("attachPhoneCamSub");
  let phoneCamBusy = false;

  function setPhoneCamBusy(busy) {
    if (phoneCamBtn) {
      phoneCamBtn.classList.toggle("busy", busy);
      phoneCamBtn.disabled = busy;
    }
    if (attachPhoneCam) attachPhoneCam.disabled = busy;
  }

  function applyPhoneCamStatus(st) {
    const devices = st && Array.isArray(st.devices) ? st.devices : [];
    const online = devices.find((d) => d.state === "device") || null;
    const ready = !!(st && st.available);
    if (phoneCamBtn) {
      phoneCamBtn.hidden = !ready;
      phoneCamBtn.classList.toggle("on", ready);
      phoneCamBtn.title = ready
        ? "Take a photo with " + ((online && online.model) || "your phone")
        : "Phone camera (USB)";
    }
    // Always keep the menu entry reachable: on first use the browser may need a
    // click (user gesture) before it allows the page to talk to 127.0.0.1.
    if (attachPhoneCam) attachPhoneCam.classList.add("on");
    if (attachPhoneCamSub) {
      if (ready) {
        attachPhoneCamSub.textContent = "Connected: " + ((online && online.model) || "Android phone") + " · one tap to chat";
      } else if (devices.length) {
        attachPhoneCamSub.textContent = devices[0].state === "unauthorized"
          ? "Allow USB debugging on your phone"
          : "Phone not ready — reconnect the USB cable";
      } else if (st && st.error === "adb_not_found") {
        attachPhoneCamSub.textContent = "Install Android platform-tools (adb) on your PC";
      } else if (st && st.error === "permission") {
        attachPhoneCamSub.textContent = "Tap here and allow local network access";
      } else {
        attachPhoneCamSub.textContent = "Connect your phone by USB, then tap here";
      }
    }
  }

  async function captureFromPhone() {
    if (phoneCamBusy || !window.PhoneCam) return;
    let st = window.PhoneCam.status();
    if (!st.available) {
      // The probe runs inside this click, so the browser can ask for the
      // local-network permission (needed on the first use from the live site).
      UI.toast("Looking for your phone...");
      try { await window.PhoneCam.probeNow(); } catch {}
      st = window.PhoneCam.status();
    }
    const devices = st && Array.isArray(st.devices) ? st.devices : [];
    if (!st.available) {
      if (!devices.length) {
        if (st.error === "adb_not_found") return UI.toast("Install Android platform-tools (adb) on your PC, then run the bridge");
        if (st.error === "permission") return UI.toast("Allow local network access for this site, then tap the phone camera again");
        if (st.error === "offline" || st.error === "bad_response") {
          return UI.toast("Start tools/phone-camera-bridge.js on your PC and connect your phone by USB");
        }
        return UI.toast("Connect your phone by USB and turn on USB debugging");
      }
      return UI.toast(devices[0].state === "unauthorized" ? "Allow USB debugging on your phone" : "Your phone is not ready yet");
    }
    if (streaming) return UI.toast("Wait for the current reply to finish");
    if (uploading || pendingAttachments.some((a) => a.status !== "ready")) return UI.toast("Wait for the current attachments to finish");
    if (pendingAttachments.length >= MAX_ATTACHMENTS) return UI.toast("You can attach up to 4 images or documents");
    phoneCamBusy = true;
    setPhoneCamBusy(true);
    try {
      UI.toast("Opening camera on your phone...");
      const file = await window.PhoneCam.capture();
      await addFiles([file], { camera: true });
      const ready = pendingAttachments.length > 0 && pendingAttachments.every((a) => a.status === "ready");
      if (ready && !streaming) send();
    } catch (e) {
      UI.toast(e && e.message ? e.message : "Could not get a photo from your phone");
    } finally {
      phoneCamBusy = false;
      setPhoneCamBusy(false);
    }
  }

  if (window.PhoneCam) {
    window.PhoneCam.onStatus(applyPhoneCamStatus);
    window.PhoneCam.start();
    if (phoneCamBtn) phoneCamBtn.addEventListener("click", captureFromPhone);
  }

  const chatInput = $("input");
  chatInput.addEventListener("paste", (e) => {
    const files = pastedFiles(e);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  });
  document.addEventListener("paste", (e) => {
    if (e.defaultPrevented) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    const files = pastedFiles(e);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  });

  /* drag and drop */
  (function () {
    const zone = $("dropZone");
    let depth = 0;
    window.addEventListener("dragenter", (e) => { e.preventDefault(); depth++; zone.classList.add("on"); });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("dragleave", () => { depth = Math.max(0, depth - 1); if (!depth) zone.classList.remove("on"); });
    window.addEventListener("drop", (e) => {
      e.preventDefault();
      depth = 0;
      zone.classList.remove("on");
      const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
      addFiles(files);
    });
  })();

  /* ---------- send ---------- */
  async function send(text, action, regenerate, voice = null) {
    if (streaming) return;
    stopStreamPaint();
    removeChatEnd();
    const content = (text || "").trim();
    if (uploading || pendingAttachments.some((a) => a.status !== "ready")) {
      return UI.toast("Wait for the attachments to finish");
    }
    const snapshot = pendingAttachments.map((a) => ({ ...a }));
    const images = snapshot.filter((a) => a.kind === "image" && a.mediaId).map((a) => a.mediaId);
    const documents = snapshot.filter((a) => a.kind !== "image").map((a) => ({
      id: a.fileId || "",
      mediaId: a.mediaId || "",
      name: a.name,
      kind: a.kind,
      pages: a.pages || 0,
      text: a.text || "",
    }));
    const attachmentCount = snapshot.length;
    const hadAttachments = attachmentCount > 0;
    if (!content && !hadAttachments && !regenerate) return;

    await ensureChat();
    let userRow = null;
    if (!regenerate) {
      const userMeta = { images, documents };
      const fallback = documents.length ? (images.length ? "Attached files" : "Document attached") : "Image attached";
      userRow = addMessage("user", content || (hadAttachments ? fallback : ""), userMeta);
      clearAttachments();
    }

    const t = typingBubble(
      documents.some((d) => d.kind === "pdf") ? "Reading your PDF" :
      documents.length ? "Reading your document" :
      images.length ? "Looking at your image" : "Thinking"
    );
    const sendBtn = $("send");
    const ac = new AbortController();
    controller = ac;
    streaming = true;
    sendBtn.textContent = "■";
    sendBtn.title = "Stop";
    sendBtn.setAttribute("aria-label", "Stop");
    sendBtn.classList.add("stop");

    let full = "";
    let bubble = null;
    let row = null;
    let handled = false;

    try {
      const res = await fetch("/api/chat2/" + chatId + "/message", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        signal: ac.signal,
        body: JSON.stringify({ content, action: action || "", regenerate: !!regenerate, images, documents, think: voice ? false : thinkMode, curriculum, ...iieePayload(), voice: !!voice, grammar: !!(voice && voice.grammar), voiceRoman: !!(voice && voice.roman) }),
      });

      const ctype = res.headers.get("content-type") || "";
      if (!res.ok || !ctype.includes("text/event-stream")) {
        const data = await res.json().catch(() => ({}));
        t.remove();
        handled = true;
        const replyText = data.reply || data.message || data.error || "No answer.";
        addMessage("assistant", replyText, { id: data.id });
        if (voice && voice.onDone) voice.onDone(replyText);
        if (data.title) setTitle(data.title);
        if (data.wall && UI.wallBreak) UI.wallBreak();
        loadList();
        loadImages();
        return;
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      // first token: swap the typing dots for a real message row
      const ensureRow = () => {
        if (row) return;
        t.remove();
        const made = addMessage("assistant", "");
        row = made.row;
        bubble = made.bubble;
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const line = chunk.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          let evt;
          try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (evt.t) {
            ensureRow();
            full += evt.t;
            scheduleStreamPaint(bubble, full);
            if (voice && voice.onToken) voice.onToken(evt.t);
          }
          if (evt.done) {
            ensureRow();
            stopStreamPaint();
            if (!full) full = "No answer came back. Try again.";
            paint(bubble, full);
            scroll();
            actions(row, { content: full, id: evt.id, bubble });
            if (evt.title) setTitle(evt.title);
            loadList();
            loadImages();
            if (voice && voice.onDone) voice.onDone(full);
          }
        }
      }
      stopStreamPaint();
      if (full && bubble) {
        paint(bubble, full);
        scroll();
        row.dataset.painted = "1";
      }
    } catch (e) {
      if (e.name === "AbortError") {
        stopStreamPaint();
        if (full && row) {
          paint(bubble, full);
          scroll();
          const tag = document.createElement("div");
          tag.className = "msg-tag";
          tag.textContent = "stopped";
          row.appendChild(tag);
          actions(row, { content: full, bubble });
          fetch("/api/chat2/" + chatId + "/save", {
            method: "POST",
            headers: { "content-type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ content: full }),
          }).catch(() => {});
        }
      } else {
        t.remove();
        addMessage("assistant", "Connection lost. Try again.");
        if (voice && voice.onError) voice.onError("Connection lost. Try again.");
      }
    } finally {
      stopStreamPaint();
      streaming = false;
      controller = null;
      sendBtn.textContent = "↑";
      sendBtn.title = "Send";
      sendBtn.setAttribute("aria-label", "Send");
      sendBtn.classList.remove("stop");
      if (t.isConnected) t.remove();
      if (hadAttachments) loadImages();
      if (!handled && (!row || !full)) {
        if (row && bubble) {
          full = "No answer came back. Try again.";
          paint(bubble, full);
          actions(row, { content: full, bubble });
        } else {
          addMessage("assistant", "No answer came back. Try again.");
        }
      }
      renderChatEnd();
      if (voice && voice.onEnd) voice.onEnd();
    }
  }

  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (streaming) { controller?.abort(); return; }
    const v = $("input").value;
    $("input").value = "";
    $("input").style.height = "44px";
    send(v);
  });

  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("form").requestSubmit(); }
  });
  $("input").addEventListener("input", (e) => {
    e.target.style.height = "auto";
    e.target.style.height = Math.min(140, e.target.scrollHeight) + "px";
  });

  document.addEventListener("click", (e) => {
    const q = e.target.closest("[data-action]");
    if (!q) return;
    const map = {
      explain: "Explain this concept: ",
      steps: "Solve step by step: ",
      exam: "Write an exam-style answer for: ",
      practice: "Give me practice questions on: ",
      test: "Test my understanding of: ",
    };
    $("input").value = map[q.dataset.action] || "";
    $("input").focus();
  });



  /* ---------- Claude-style controls ---------- */
  const newChatTop = $("newChatTop");
  if (newChatTop) newChatTop.onclick = () => $("newChat").click();

  const moreMenuBtn = $("moreMenuBtn");
  const moreMenu = $("moreMenu");
  if (moreMenuBtn && moreMenu) {
    moreMenuBtn.onclick = (e) => {
      e.stopPropagation();
      moreMenu.hidden = !moreMenu.hidden;
    };
    moreMenu.querySelectorAll("[data-more]").forEach((btn) => {
      btn.onclick = () => {
        moreMenu.hidden = true;
        const action = btn.dataset.more;
        if (action === "new") $("newChat").click();
        else if (action === "copy") copyConversation();
        else if (action === "share") shareCurrent();
        else if (action === "rename") renameCurrent();
        else if (action === "install") { if (window.PBInstall) window.PBInstall.prompt(); }
        else if (action === "delete") deleteCurrent();
      };
    });
    document.addEventListener("click", (e) => {
      if (!moreMenu.hidden && !moreMenu.contains(e.target) && e.target !== moreMenuBtn) moreMenu.hidden = true;
    });
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest(".c2-end-more-wrap")) return;
    document.querySelectorAll(".c2-end-menu").forEach((m) => { m.hidden = true; });
    document.querySelectorAll('.c2-end-dots[aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".c2-end-menu").forEach((m) => { m.hidden = true; });
    document.querySelectorAll('.c2-end-dots[aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
  });

  const resourcesBtn = $("resourcesBtn");
  const resourcesList = $("resourcesList");
  if (resourcesBtn && resourcesList) {
    resourcesBtn.onclick = () => {
      const open = resourcesList.hidden;
      resourcesList.hidden = !open;
      resourcesBtn.classList.toggle("open", open);
      resourcesBtn.setAttribute("aria-expanded", String(open));
    };
  }

  const recentsToggle = $("recentsToggle");
  const chatListEl = $("chatList");
  if (recentsToggle && chatListEl) {
    recentsToggle.onclick = () => {
      const collapsed = chatListEl.classList.toggle("collapsed");
      recentsToggle.classList.toggle("collapsed", collapsed);
      recentsToggle.setAttribute("aria-expanded", String(!collapsed));
    };
  }

  /* ---------- Think + Focus controls ---------- */
  const THINK_KEY = "pb_think_mode";
  const FOCUS_KEY = "pb_focus_mode";
  try { thinkMode = localStorage.getItem(THINK_KEY) === "1"; } catch {}
  try { focusMode = localStorage.getItem(FOCUS_KEY) === "1"; } catch {}

  function applyThink() {
    const btn = $("thinkBtn");
    if (!btn) return;
    btn.classList.toggle("on", thinkMode);
    btn.setAttribute("aria-pressed", String(thinkMode));
    btn.title = thinkMode ? "Think mode on - deeper answer" : "Think: deeper, step-by-step answer";
    btn.setAttribute("aria-label", btn.title);
  }

  function syncTopbarHeight() {
    const topbar = document.querySelector(".topbar");
    if (!topbar) return;
    const h = Math.round(topbar.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty("--topbar-h", h + "px");
  }

  function applyFocus() {
    document.body.classList.toggle("focus-mode", focusMode);
    // Re-measure after entering or leaving focus mode so the floating sidebar
    // button and the chat shell keep using the real top bar height.
    requestAnimationFrame(syncTopbarHeight);
    setTimeout(syncTopbarHeight, 140);
    const btn = $("focusBtn");
    if (btn) {
      btn.classList.toggle("on", focusMode);
      btn.setAttribute("aria-pressed", String(focusMode));
      btn.title = focusMode ? "Exit focus mode" : "Focus mode";
      btn.setAttribute("aria-label", btn.title);
    }
    setTimeout(() => { try { scroll(true); } catch {} }, 80);
  }

  const thinkBtn = $("thinkBtn");
  if (thinkBtn) {
    applyThink();
    thinkBtn.onclick = () => {
      thinkMode = !thinkMode;
      try { localStorage.setItem(THINK_KEY, thinkMode ? "1" : "0"); } catch {}
      applyThink();
    };
  }

  const focusBtn = $("focusBtn");
  if (focusBtn) {
    applyFocus();
    focusBtn.onclick = () => {
      focusMode = !focusMode;
      try { localStorage.setItem(FOCUS_KEY, focusMode ? "1" : "0"); } catch {}
      applyFocus();
    };
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && focusMode) {
      focusMode = false;
      try { localStorage.setItem(FOCUS_KEY, "0"); } catch {}
      applyFocus();
    }
  });

  /* ---------- curriculum ---------- */
  const CURRICULUM_KEY = "pb_curriculum";
  try { curriculum = localStorage.getItem(CURRICULUM_KEY) || "General"; } catch {}

  function applyCurriculum() {
    const sel = $("curriculumSelect");
    if (!sel) return;
    if ([...sel.options].some((o) => o.value === curriculum)) sel.value = curriculum;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const iieePickers = $("iieePickers");
  function syncIieePickers() {
    if (!iieePickers) return;
    const on = /^iiee$/i.test(curriculum);
    iieePickers.hidden = !on;
    if (on && window.IIEE) {
      window.IIEE.mount({
        programme: $("iieeProgramme"),
        semester: $("iieeSemester"),
        course: $("iieeCourse"),
      });
    }
  }
  function iieePayload() {
    if (!/^iiee$/i.test(curriculum) || !window.IIEE) return {};
    return window.IIEE.payload();
  }

  const curriculumSelect = $("curriculumSelect");
  if (curriculumSelect) {
    applyCurriculum();
    syncIieePickers();
    curriculumSelect.onchange = () => {
      curriculum = curriculumSelect.value || "General";
      try { localStorage.setItem(CURRICULUM_KEY, curriculum); } catch {}
      syncIieePickers();
    };
  }

  document.addEventListener("pb:auth", (e) => paintUser(e.detail && e.detail.user));
  paintUser(window.AUTH && window.AUTH.user);


  /* ---------- collapsible sidebar ---------- */
  const chatShell = document.querySelector(".c2");
  const sideEl = $("side");
  const sidebarToggle = $("sidebarToggle");
  const SIDEBAR_KEY = "pb_sidebar_pinned_v2";
  let sidebarPinned = false;
  let peekTimer = null;
  let sidebarHover = false;
  try { sidebarPinned = localStorage.getItem(SIDEBAR_KEY) === "1"; } catch {}

  function chatDesktop() { return window.innerWidth > 860; }
  function applySidebar() {
    if (!chatShell) return;
    if (!chatDesktop()) {
      chatShell.classList.remove("sidebar-collapsed", "sidebar-peek");
      return;
    }
    chatShell.classList.toggle("sidebar-collapsed", !sidebarPinned);
    clearTimeout(peekTimer);
    chatShell.classList.remove("sidebar-peek");
    if (sidebarToggle) {
      sidebarToggle.setAttribute("aria-expanded", String(sidebarPinned));
      sidebarToggle.title = sidebarPinned ? "Collapse sidebar" : "Expand sidebar";
      sidebarToggle.setAttribute("aria-label", sidebarToggle.title);
    }
  }
  function peekOn() {
    if (!chatDesktop() || sidebarPinned || !chatShell) return;
    sidebarHover = true;
    clearTimeout(peekTimer);
    chatShell.classList.add("sidebar-peek");
  }
  function peekOff() {
    if (!chatDesktop() || sidebarPinned || !chatShell) return;
    sidebarHover = false;
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => {
      if (sidebarHover || sidebarPinned) return;
      chatShell.classList.remove("sidebar-peek");
    }, 200);
  }
  if (chatShell && sidebarToggle) {
    applySidebar();
    sidebarToggle.onclick = () => {
      sidebarPinned = !sidebarPinned;
      try { localStorage.setItem(SIDEBAR_KEY, sidebarPinned ? "1" : "0"); } catch {}
      applySidebar();
    };
    sidebarToggle.addEventListener("mouseenter", peekOn);
    sidebarToggle.addEventListener("mouseleave", peekOff);
    if (sideEl) {
      sideEl.addEventListener("mouseenter", peekOn);
      sideEl.addEventListener("mouseleave", peekOff);
    }
    window.addEventListener("resize", applySidebar);
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === "b") {
        e.preventDefault();
        sidebarPinned = !sidebarPinned;
        try { localStorage.setItem(SIDEBAR_KEY, sidebarPinned ? "1" : "0"); } catch {}
        applySidebar();
      }
    });
  }

  /* ---------- voice mode ---------- */
  const voiceModeEl = $("voiceMode");
  const voiceLogEl = $("voiceLog");
  const voiceOrbEl = $("voiceOrb");
  const voiceStatusEl = $("voiceStatus");
  const voiceMicEl = $("voiceMic");
  const voiceCloseEl = $("voiceClose");
  const voiceInputEl = $("voiceInput");
  const voiceFormEl = $("voiceForm");
  const voiceGrammarEl = $("voiceGrammar");
  const voiceLangEl = $("voiceLang");
  const voiceBtnEl = $("voiceBtn");
  const SpeechClass = window.SpeechRecognition || window.webkitSpeechRecognition;
  const voiceSynth = window.speechSynthesis;

  let voiceOpen = false;
  let voiceListening = false;
  let voiceSending = false;
  let voiceGrammar = true;
  let voiceLanguage = "auto";
  let voiceUrduVoice = null;
  let voiceEnglishVoice = null;
  let voiceInterim = null;
  let voiceFatalError = false;
  let voiceRec = null;
  let voiceFinalText = "";
  let voiceSilenceTimer = 0;
  let voiceRestartTimer = 0;
  let voiceSpeakBuf = "";
  let voiceUtterances = 0;
  let voiceChosenVoice = null;
  let voiceBotBubble = null;
  let voiceRecording = false;
  let voiceMediaRecorder = null;
  let voiceMediaStream = null;
  let voiceChunks = [];
  let voiceRecordTimer = 0;
  let crystalBall = null;
  let crystalLoading = false;
  let crystalFailed = false;
  let crystalState = "idle";
  let voiceVadTimer = 0;
  let voiceAudioCtx = null;
  const MediaRecClass = window.MediaRecorder;

  try {
    voiceGrammar = localStorage.getItem("pb_voice_grammar") !== "0";
    const storedLang = localStorage.getItem("pb_voice_language");
    if (["auto", "en", "ur"].includes(storedLang)) voiceLanguage = storedLang;
  } catch {}

  function voiceStatus(text) {
    if (voiceStatusEl) voiceStatusEl.textContent = text;
  }

  function voiceSetStatusError(on) {
    if (voiceStatusEl) voiceStatusEl.classList.toggle("error", !!on);
  }

  const CRYSTAL_COLORS = {
    idle: "#F25BD0",
    listening: "#F25BD0",
    thinking: "#9478FF",
    speaking: "#FFB703",
  };

  function setCrystalState(state) {
    crystalState = state || "idle";
    if (crystalBall) crystalBall.setColor(CRYSTAL_COLORS[crystalState] || CRYSTAL_COLORS.idle);
  }

  async function mountCrystalBall() {
    if (!voiceOrbEl || crystalBall || crystalLoading) return;
    crystalLoading = true;
    try {
      const mod = await import("/assets/crystal-ball.js");
      if (!voiceOrbEl || !mod || typeof mod.createCrystalBall !== "function") {
        crystalFailed = true;
        return;
      }
      crystalBall = mod.createCrystalBall(voiceOrbEl, {
        preset: "plasma",
        color: CRYSTAL_COLORS.idle,
        theme: "dark",
        size: 0.8,
        crackle: 0.85,
        fill: 0.5,
        particleCount: window.innerWidth < 700 ? 6500 : 11000,
        interactive: true,
        hoverStrength: 0.7,
        intro: true,
      });
      if (!crystalBall || !voiceOrbEl.querySelector("canvas")) {
        crystalBall = null;
        crystalFailed = true;
        return;
      }
      voiceOrbEl.classList.add("crystal-active");
      crystalBall.setColor(CRYSTAL_COLORS[crystalState] || CRYSTAL_COLORS.idle);
    } catch {
      crystalFailed = true;
      crystalBall = null;
    } finally {
      crystalLoading = false;
    }
  }

  function unmountCrystalBall() {
    if (crystalBall) {
      try { crystalBall.destroy(); } catch {}
      crystalBall = null;
    }
    crystalFailed = false;
    if (voiceOrbEl) {
      voiceOrbEl.classList.remove("crystal-active");
      voiceOrbEl.querySelectorAll("canvas").forEach((canvas) => canvas.remove());
    }
  }

  function voiceOrbState(state) {
    if (!voiceOrbEl) return;
    voiceOrbEl.classList.toggle("listening", state === "listening");
    voiceOrbEl.classList.toggle("speaking", state === "speaking");
    voiceOrbEl.classList.toggle("thinking", state === "thinking");
    setCrystalState(state);
  }

  function voiceScroll() {
    if (voiceLogEl) voiceLogEl.scrollTop = voiceLogEl.scrollHeight;
  }

  function voiceSpeaker(role) {
    const speaker = document.createElement("div");
    speaker.className = "voice-speaker " + (role === "user" ? "user" : "bot");
    const label = document.createElement("span");
    label.className = "voice-speaker-name";
    if (role === "user") {
      const avatar = document.createElement("span");
      avatar.className = "voice-avatar";
      const user = window.AUTH && window.AUTH.user;
      avatar.innerHTML = user && UI.avatarMarkup
        ? UI.avatarMarkup(user)
        : '<span class="avatar-frame"><span class="avatar-fallback">Y</span></span>';
      speaker.appendChild(avatar);
      label.textContent = "You";
    } else {
      const avatar = document.createElement("span");
      avatar.className = "voice-ai-avatar";
      avatar.textContent = "Z";
      speaker.appendChild(avatar);
      label.textContent = "Studify";
    }
    speaker.appendChild(label);
    return speaker;
  }

  function voiceBubble(role, text, interim = false) {
    if (!voiceLogEl) return null;
    const turn = document.createElement("div");
    turn.className = "voice-turn " + (role === "user" ? "user" : "bot");
    if (role === "user") turn.appendChild(voiceSpeaker("user"));
    const el = document.createElement("div");
    el.className = "voice-msg " + (role === "user" ? "user" : "bot") + (interim ? " interim" : "");
    el.textContent = text;
    turn.appendChild(el);
    if (role !== "user") turn.appendChild(voiceSpeaker("bot"));
    voiceLogEl.appendChild(turn);
    voiceScroll();
    return el;
  }

  function voiceUpdateGrammar() {
    if (!voiceGrammarEl) return;
    voiceGrammarEl.classList.toggle("on", voiceGrammar);
    voiceGrammarEl.setAttribute("aria-pressed", String(voiceGrammar));
    const label = voiceGrammarEl.querySelector("span");
    if (label) label.textContent = voiceGrammar ? "Grammar coach" : "Grammar off";
    try { localStorage.setItem("pb_voice_grammar", voiceGrammar ? "1" : "0"); } catch {}
  }

  function voicePickVoice() {
    if (!voiceSynth || !voiceSynth.getVoices) return;
    const voices = voiceSynth.getVoices() || [];
    const english = voices.filter((v) => /^en([-_]|$)/i.test(v.lang || ""));
    const score = (v) => {
      const name = String(v.name || "").toLowerCase();
      let n = 0;
      if (/natural|online/.test(name)) n += 8;
      if (/aria|jenny|samantha|ava|allison|serena|google/.test(name)) n += 4;
      if (/^en-in/i.test(v.lang || "")) n += 2;
      if (/^en-gb/i.test(v.lang || "")) n += 1;
      return n;
    };
    english.sort((a, b) => score(b) - score(a));
    voiceEnglishVoice = english[0] || voices[0] || null;
    voiceChosenVoice = voiceEnglishVoice;
    voiceUrduVoice = voices.find((v) => /^ur([-_]|$)/i.test(v.lang || "") || /urdu|uzma/i.test(v.name || "")) || null;
  }

  function voiceRecognitionLang() {
    if (voiceLanguage === "ur") return "ur-PK";
    if (voiceLanguage === "en") return "en-US";
    const locale = navigator.language || "en-US";
    return /^ur([-_]|$)/i.test(locale) ? "ur-PK" : "en-US";
  }

  function applyVoiceLanguage() {
    if (voiceLangEl) voiceLangEl.value = voiceLanguage;
    try { localStorage.setItem("pb_voice_language", voiceLanguage); } catch {}
  }
  applyVoiceLanguage();

  function removeVoiceInterim() {
    if (voiceInterim && voiceInterim.parentElement) voiceInterim.parentElement.remove();
    voiceInterim = null;
  }
  if (voiceSynth) {
    voicePickVoice();
    try { voiceSynth.addEventListener("voiceschanged", voicePickVoice); } catch { voiceSynth.onvoiceschanged = voicePickVoice; }
  }

  function voicePlain(text) {
    return String(text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/\\\[[\s\S]*?\\\]/g, " ")
      .replace(/\\\([\s\S]*?\\\)/g, " ")
      .replace(/\$\$[\s\S]*?\$\$/g, " ")
      .replace(/\$[^$]*\$/g, " ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_#`>~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function voiceEnqueueSentence(sentence) {
    const clean = voicePlain(sentence);
    if (!clean || !voiceSynth) return;
    const isUrdu = /[\u0600-\u06FF]/.test(clean);
    const voice = isUrdu ? (voiceUrduVoice || voiceEnglishVoice) : voiceEnglishVoice;
    voiceUtterances += 1;
    const utterance = new SpeechSynthesisUtterance(clean);
    if (voice) utterance.voice = voice;
    utterance.lang = isUrdu
      ? (voiceUrduVoice ? voiceUrduVoice.lang : "ur-PK")
      : ((voice && voice.lang) || "en-US");
    utterance.rate = isUrdu ? 0.96 : 1.03;
    utterance.pitch = 1;
    utterance.volume = 1;
    utterance.onstart = () => {
      voiceOrbState("speaking");
      voiceStatus("Studify is speaking...");
      if (voiceListening) voiceStopRecognition();
    };
    const finish = () => {
      voiceUtterances = Math.max(0, voiceUtterances - 1);
      if (voiceUtterances) return;
      voiceOrbState(voiceSending ? "thinking" : "listening");
      if (voiceOpen && !voiceSending && !voiceListening) voiceResumeListening();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    try {
      voiceSynth.speak(utterance);
    } catch {
      voiceUtterances = Math.max(0, voiceUtterances - 1);
    }
  }

  function voiceFeedSpeech(text) {
    voiceSpeakBuf += text;
    const re = /[^.!?…]*[.!?…]+["')\]]*\s+/g;
    let match;
    let last = 0;
    while ((match = re.exec(voiceSpeakBuf))) {
      const sentence = voiceSpeakBuf.slice(last, match.index + match[0].length).trim();
      last = match.index + match[0].length;
      if (sentence) voiceEnqueueSentence(sentence);
    }
    voiceSpeakBuf = voiceSpeakBuf.slice(last);
    if (voiceSpeakBuf.length > 140) {
      const cut = Math.max(voiceSpeakBuf.lastIndexOf(" "), voiceSpeakBuf.lastIndexOf(","), voiceSpeakBuf.lastIndexOf(";"));
      if (cut > 70) {
        const chunk = voiceSpeakBuf.slice(0, cut + 1).trim();
        voiceSpeakBuf = voiceSpeakBuf.slice(cut + 1);
        if (chunk) voiceEnqueueSentence(chunk);
      }
    }
  }

  function voiceFlushSpeech() {
    const rest = voiceSpeakBuf.trim();
    voiceSpeakBuf = "";
    if (rest) voiceEnqueueSentence(rest);
  }

  function voiceStopSpeaking() {
    if (!voiceSynth) return;
    try { voiceSynth.cancel(); } catch {}
    voiceUtterances = 0;
    voiceSpeakBuf = "";
  }

  function voiceStopRecognition() {
    clearTimeout(voiceSilenceTimer);
    clearTimeout(voiceRestartTimer);
    if (voiceRec) {
      try {
        voiceRec.onend = null;
        voiceRec.onerror = null;
        voiceRec.stop();
      } catch {}
      voiceRec = null;
    }
    voiceListening = false;
    voiceMicEl?.classList.remove("listening");
    voiceMicEl?.setAttribute("aria-label", "Start listening");
  }

  function voiceFallbackAvailable() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && MediaRecClass);
  }

  function voiceCancelRecording() {
    clearTimeout(voiceRecordTimer);
    if (voiceMediaRecorder) {
      try {
        voiceMediaRecorder.onstop = null;
        voiceMediaRecorder.stop();
      } catch {}
      voiceMediaRecorder = null;
    }
    clearInterval(voiceVadTimer);
    voiceVadTimer = 0;
    if (voiceAudioCtx) {
      try { voiceAudioCtx.close(); } catch {}
      voiceAudioCtx = null;
    }
    if (voiceMediaStream) {
      voiceMediaStream.getTracks().forEach((track) => {
        try { track.stop(); } catch {}
      });
      voiceMediaStream = null;
    }
    voiceRecording = false;
    voiceMicEl?.classList.remove("listening");
    voiceMicEl?.setAttribute("aria-label", SpeechClass ? "Start listening" : "Start recording");
  }

  async function voiceStartRecording() {
    if (!voiceOpen || voiceSending || voiceRecording) return;
    if (!voiceFallbackAvailable()) {
      voiceStatus("Voice input isn't available in this browser. Type below.");
      voiceInputEl?.focus();
      return;
    }
    voiceFatalError = false;
    voiceSetStatusError(false);
    voiceOrbState("thinking");
    voiceStatus("Requesting microphone permission...");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceMediaStream = stream;
      const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
      let mime = "";
      for (const type of types) {
        try {
          if (MediaRecClass.isTypeSupported && MediaRecClass.isTypeSupported(type)) { mime = type; break; }
        } catch {}
      }
      const rec = new MediaRecClass(stream, mime ? { mimeType: mime } : undefined);
      voiceChunks = [];
      rec.ondataavailable = (event) => {
        if (event.data && event.data.size) voiceChunks.push(event.data);
      };
      rec.onstop = async () => {
        clearTimeout(voiceRecordTimer);
        clearInterval(voiceVadTimer);
        voiceVadTimer = 0;
        if (voiceAudioCtx) {
          try { voiceAudioCtx.close(); } catch {}
          voiceAudioCtx = null;
        }
        const type = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(voiceChunks, { type });
        voiceChunks = [];
        voiceMediaRecorder = null;
        if (voiceMediaStream) {
          voiceMediaStream.getTracks().forEach((track) => {
            try { track.stop(); } catch {}
          });
          voiceMediaStream = null;
        }
        voiceRecording = false;
        voiceMicEl?.classList.remove("listening");
        voiceMicEl?.setAttribute("aria-label", "Start recording");
        if (blob.size < 800) {
          voiceOrbState(null);
          voiceStatus("I didn't catch any audio. Tap the mic to try again, or type below.");
          return;
        }
        await voiceTranscribe(blob);
      };
      rec.onerror = () => {
        voiceRecording = false;
        voiceSetStatusError(true);
        voiceOrbState(null);
        voiceStatus("Recording failed. Tap the mic to try again.");
      };
      rec.start(200);
      voiceMediaRecorder = rec;
      voiceRecording = true;
      voiceMicEl?.classList.add("listening");
      voiceMicEl?.setAttribute("aria-label", "Stop recording and send");
      voiceOrbState("listening");
      voiceStatus("Recording... pause when you're done, or tap the mic.");
      clearTimeout(voiceRecordTimer);
      voiceRecordTimer = setTimeout(() => {
        if (voiceRecording) voiceStopRecording();
      }, 30000);
      // Lightweight hands-free stop: after speech, 1.2s of silence sends the clip.
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          voiceAudioCtx = new AudioCtx();
          const source = voiceAudioCtx.createMediaStreamSource(stream);
          const analyser = voiceAudioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          let heard = false;
          let lastVoiceAt = Date.now();
          const startedAt = Date.now();
          clearInterval(voiceVadTimer);
          voiceVadTimer = setInterval(() => {
            if (!voiceRecording) return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            if (rms > 0.035) { heard = true; lastVoiceAt = Date.now(); }
            if (heard && Date.now() - lastVoiceAt > 1200) voiceStopRecording();
            if (Date.now() - startedAt > 30000) voiceStopRecording();
          }, 100);
        }
      } catch {}
    } catch (err) {
      voiceFatalError = true;
      voiceSetStatusError(true);
      voiceOrbState(null);
      const name = err && err.name;
      if (name === "NotFoundError") {
        voiceStatus("No microphone was found on this device. Type below instead.");
      } else if (name === "NotReadableError") {
        voiceStatus("The microphone is busy in another app. Close it, then tap the mic.");
      } else {
        voiceStatus("Microphone permission is blocked. Click the lock icon in the address bar, allow the microphone, then tap the mic.");
      }
    }
  }

  function voiceStopRecording() {
    if (!voiceMediaRecorder || !voiceRecording) return;
    voiceMicEl?.classList.remove("listening");
    voiceMicEl?.setAttribute("aria-label", "Start recording");
    voiceOrbState("thinking");
    voiceStatus("Transcribing...");
    try { voiceMediaRecorder.stop(); } catch {}
  }

  async function voiceTranscribe(blob) {
    voiceSending = true;
    voiceOrbState("thinking");
    voiceSetStatusError(false);
    voiceStatus("Transcribing...");
    try {
      const headers = { "content-type": blob.type || "audio/webm" };
      if (voiceLanguage === "ur") headers["x-voice-lang"] = "ur";
      else if (voiceLanguage === "en") headers["x-voice-lang"] = "en";
      const res = await fetch("/api/voice/transcribe", {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: blob,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.text) {
        throw new Error(data.detail || data.error || "No speech was detected.");
      }
      voiceSending = false;
      voiceCommit(data.text);
    } catch (e) {
      voiceSending = false;
      voiceSetStatusError(true);
      voiceOrbState(null);
      voiceStatus("I couldn't transcribe that. Tap the mic to try again, or type below.");
    }
  }

  function voiceResumeListening() {
    if (!voiceOpen || voiceSending || voiceListening) return;
    if (voiceSynth && (voiceSynth.speaking || voiceSynth.pending)) return;
    if (!SpeechClass) {
      voiceOrbState(null);
      voiceStatus(voiceFallbackAvailable() ? "Tap the mic to record again." : "Type a message below.");
      return;
    }
    clearTimeout(voiceRestartTimer);
    voiceRestartTimer = setTimeout(() => {
      if (voiceOpen && !voiceSending && !voiceListening) voiceStartRecognition();
    }, 220);
  }

  async function voiceEnsureMic() {
    if (voiceSending || !voiceOpen) return;
    voiceFatalError = false;
    voiceSetStatusError(false);
    if (!SpeechClass) {
      if (!voiceFallbackAvailable()) {
        voiceStatus("Voice input isn't available in this browser. Type below.");
        voiceInputEl?.focus();
        return;
      }
      await voiceStartRecording();
      return;
    }
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      voiceStatus("Requesting microphone permission...");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (stream && stream.getTracks) {
          stream.getTracks().forEach((track) => {
            try { track.stop(); } catch {}
          });
        }
      } catch (err) {
        voiceFatalError = true;
        voiceSetStatusError(true);
        const name = err && err.name;
        if (name === "NotFoundError") {
          voiceStatus("No microphone was found on this device. Type below instead.");
        } else if (name === "NotReadableError") {
          voiceStatus("The microphone is busy in another app. Close it, then tap the mic.");
        } else if (name === "SecurityError") {
          voiceStatus("This browser is blocking microphone access on this page. Type below.");
        } else {
          voiceStatus("Microphone permission is blocked. Click the lock icon in the address bar, allow the microphone, then tap the mic.");
        }
        voiceOrbState(null);
        return;
      }
    }
    voiceStatus("Listening...");
    setTimeout(() => {
      if (voiceOpen && !voiceSending && !voiceListening) voiceStartRecognition();
    }, 160);
  }

  function voiceStartRecognition() {
    if (!SpeechClass || !voiceOpen || voiceSending || voiceListening || voiceFatalError) return;
    if (voiceSynth && (voiceSynth.speaking || voiceSynth.pending)) return;
    try {
      const rec = new SpeechClass();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = voiceRecognitionLang();
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        voiceListening = true;
        voiceMicEl?.classList.add("listening");
        voiceMicEl?.setAttribute("aria-label", "Pause listening");
        voiceOrbState("listening");
        voiceStatus("Listening...");
      };
      rec.onresult = (event) => {
        clearTimeout(voiceSilenceTimer);
        let interim = "";
        let final = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = String((result[0] && result[0].transcript) || "");
          if (result.isFinal) final += transcript;
          else interim += transcript;
        }
        if (interim) {
          const provisional = interim.trim();
          voiceStatus("Listening: " + provisional);
          if (provisional) {
            if (!voiceInterim) voiceInterim = voiceBubble("user", provisional, true);
            else voiceInterim.textContent = provisional;
            voiceScroll();
          }
        }
        if (final) {
          removeVoiceInterim();
          voiceFinalText = (voiceFinalText + " " + final).trim();
          voiceStatus("Listening...");
          clearTimeout(voiceSilenceTimer);
          voiceSilenceTimer = setTimeout(() => {
            const text = voiceFinalText.trim();
            voiceFinalText = "";
            if (text) voiceCommit(text);
          }, 850);
        }
      };
      rec.onerror = (event) => {
        const error = event && event.error ? event.error : "";
        if (error === "no-speech" || error === "aborted") return;
        voiceFatalError = true;
        voiceSetStatusError(true);
        if (error === "not-allowed" || error === "service-not-allowed") {
          voiceStatus("Microphone access is blocked. Click the lock icon in the address bar, allow microphone, then tap the mic.");
        } else if (error === "network") {
          voiceStatus("The browser's speech service could not be reached. Check your connection, or type below.");
        } else if (error === "audio-capture") {
          voiceStatus("No microphone was found. Check your device, or type below.");
        } else if (error === "language-not-supported") {
          voiceStatus("Speech recognition does not support this language. Type below.");
        } else {
          voiceStatus("Speech recognition stopped. Tap the mic to retry, or type below.");
        }
        voiceStopRecognition();
      };
      rec.onend = () => {
        voiceListening = false;
        voiceMicEl?.classList.remove("listening");
        voiceMicEl?.setAttribute("aria-label", "Start listening");
        if (voiceOpen && !voiceSending && !voiceFatalError && !(voiceSynth && (voiceSynth.speaking || voiceSynth.pending))) {
          clearTimeout(voiceRestartTimer);
          voiceRestartTimer = setTimeout(() => {
            if (voiceOpen && !voiceSending && !voiceListening) voiceStartRecognition();
          }, 260);
        }
      };
      voiceRec = rec;
      rec.start();
    } catch {
      voiceStatus("Speech recognition is unavailable here. Type below.");
      voiceInputEl?.focus();
    }
  }

  function voiceCommit(text) {
    const clean = String(text || "").trim();
    if (!clean || voiceSending || streaming) return;
    clearTimeout(voiceSilenceTimer);
    removeVoiceInterim();
    voiceFinalText = "";
    voiceStopRecognition();
    voiceCancelRecording();
    voiceStopSpeaking();
    voiceSending = true;
    voiceSpeakBuf = "";
    voiceUtterances = 0;
    voiceBotBubble = null;
    voiceOrbState("thinking");
    voiceStatus("Thinking...");
    voiceBubble("user", clean);

    const voiceObserver = {
      grammar: voiceGrammar,
      roman: !voiceUrduVoice,
      onToken: (delta) => {
        if (!voiceBotBubble) voiceBotBubble = voiceBubble("bot", "");
        if (voiceBotBubble) voiceBotBubble.textContent += delta;
        voiceScroll();
        voiceFeedSpeech(delta);
      },
      onDone: (fullText) => {
        const textOut = String(fullText || "").trim();
        if (!voiceBotBubble) voiceBotBubble = voiceBubble("bot", textOut);
        else if (textOut) voiceBotBubble.textContent = textOut;
        voiceScroll();
        voiceFlushSpeech();
        voiceSending = false;
        if (!voiceSynth || (voiceUtterances === 0 && !voiceSynth.speaking && !voiceSynth.pending)) {
          voiceOrbState("listening");
          voiceStatus("Listening...");
          voiceResumeListening();
        }
      },
      onError: (message) => {
        voiceSending = false;
        const textOut = String(message || "Connection lost. Try again.");
        if (!voiceBotBubble) voiceBotBubble = voiceBubble("bot", textOut);
        else voiceBotBubble.textContent = textOut;
        voiceOrbState(null);
        voiceStatus("Something went wrong. Tap the mic to try again.");
      },
      onEnd: () => {
        voiceSending = false;
        if (!voiceSynth || (voiceUtterances === 0 && !voiceSynth.speaking && !voiceSynth.pending)) {
          if (voiceOpen && !voiceListening) {
            voiceOrbState("listening");
            voiceResumeListening();
          }
        }
      },
    };

    send(clean, "", false, voiceObserver).catch(() => {
      voiceSending = false;
      voiceStatus("Something went wrong. Tap the mic to try again.");
    });
  }

  function voiceOpenMode() {
    if (!voiceModeEl) return;
    if (streaming) return UI.toast("Wait for the current answer to finish");
    voiceOpen = true;
    voiceModeEl.hidden = false;
    document.body.classList.add("voice-open");
    if (voiceLogEl) voiceLogEl.innerHTML = "";
    voiceBotBubble = null;
    voiceSending = false;
    voiceFinalText = "";
    voiceSpeakBuf = "";
    voiceUtterances = 0;
    voiceOrbState(null);
    voiceStatus("Tap the mic and start talking");
    voiceBubble("bot", "Hey, I'm listening. Ask me anything — or ask me to correct your grammar while you talk.");
    voiceUpdateGrammar();
    voiceFatalError = false;
    voiceSetStatusError(false);
    voiceStatus("Tap Allow when your browser asks for the microphone.");
    setTimeout(voiceEnsureMic, 250);
    setTimeout(mountCrystalBall, 900);
  }

  function voiceCloseMode() {
    voiceOpen = false;
    voiceSending = false;
    voiceFatalError = false;
    voiceSetStatusError(false);
    voiceStopRecognition();
    voiceCancelRecording();
    voiceStopSpeaking();
    unmountCrystalBall();
    if (voiceModeEl) voiceModeEl.hidden = true;
    document.body.classList.remove("voice-open");
    voiceOrbState(null);
    voiceStatus("Tap the mic and start talking");
    scroll(true);
  }

  if (voiceBtnEl) voiceBtnEl.addEventListener("click", voiceOpenMode);
  if (voiceCloseEl) voiceCloseEl.addEventListener("click", voiceCloseMode);
  if (voiceGrammarEl) {
    voiceUpdateGrammar();
    voiceGrammarEl.addEventListener("click", () => {
      voiceGrammar = !voiceGrammar;
      voiceUpdateGrammar();
    });
  }
  if (voiceLangEl) {
    voiceLangEl.value = voiceLanguage;
    voiceLangEl.addEventListener("change", () => {
      voiceLanguage = voiceLangEl.value || "auto";
      applyVoiceLanguage();
      if (!voiceOpen || voiceSending) return;
      if (voiceRecording) voiceCancelRecording();
      if (voiceListening) voiceStopRecognition();
      voiceOrbState("listening");
      voiceStatus(voiceLanguage === "ur" ? "اردو کے لیے تیار ہوں..." : "Listening...");
      voiceEnsureMic();
    });
  }
  if (voiceMicEl) {
    voiceMicEl.addEventListener("click", () => {
      if (voiceRecording) {
        voiceStopRecording();
        return;
      }
      if (voiceListening) {
        voiceStopRecognition();
        voiceOrbState(null);
        voiceStatus("Paused. Tap the mic to listen.");
        return;
      }
      if (voiceSynth && (voiceSynth.speaking || voiceSynth.pending)) {
        voiceStopSpeaking();
      }
      voiceFinalText = "";
      voiceFatalError = false;
      voiceSetStatusError(false);
      voiceOrbState("listening");
      voiceStatus(SpeechClass ? "Listening..." : "Starting recording...");
      voiceEnsureMic();
    });
  }
  if (voiceFormEl) {
    voiceFormEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = voiceInputEl ? voiceInputEl.value.trim() : "";
      if (!text) return;
      if (voiceInputEl) voiceInputEl.value = "";
      voiceCommit(text);
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && voiceOpen) voiceCloseMode();
  });

  /* ---------- pending question from the home page ---------- */
  function takePendingAsk() {
    try {
      const raw = sessionStorage.getItem("pb_pending_ask");
      if (!raw) return null;
      sessionStorage.removeItem("pb_pending_ask");
      const p = JSON.parse(raw);
      if (!p || !p.text) return null;
      if (p.at && Date.now() - p.at > 10 * 60 * 1000) return null;
      return p;
    } catch { return null; }
  }

  /* ---------- boot ---------- */
  (async () => {
    try {
      const me = await UI.api("/me");
      if (!me.user) {
        UI.lockPanel(document.querySelector(".c2-main"), "Sign in to chat", "Studify is free with an account.");
        return;
      }
      window.AUTH.user = me.user;
      paintUser(me.user);
    } catch { return; }
    await loadList();

    const pending = takePendingAsk();
    if (pending) {
      if (pending.curriculum) {
        curriculum = pending.curriculum;
        try { localStorage.setItem(CURRICULUM_KEY, curriculum); } catch {}
        applyCurriculum();
      }
      if (pending.programme || pending.semester || pending.course) {
        if (window.IIEE) window.IIEE.apply({
          programme: pending.programme,
          semester: pending.semester,
          course: pending.course,
        });
      }
      syncIieePickers();
      if (pending.think) {
        thinkMode = true;
        try { localStorage.setItem(THINK_KEY, "1"); } catch {}
        applyThink();
      }
      const input = $("input");
      if (input) input.value = pending.text;
      setTimeout(() => send(pending.text), 120);
    }
  })();
})();
