(function () {
  const UI = window.UI;
  const $ = (id) => document.getElementById(id);
  const msgs = $("msgs");
  let chatId = null;
  let streaming = false;
  let controller = null;
  let pendingImage = null;
  let previewUrl = null;
  let context = {};
  let streamPaintTimer = null;
  let currentImages = [];
  let chatImageCount = 0;
  let imagesScope = "chat";
  let viewerMedia = "";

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

  function emptyHTML() {
    return `<div class="c2-empty" id="empty">
      <div class="c2-mark">Z</div>
      <h2>How can I help today?</h2>
      <p class="section-sub">Ask anything about your HSSC subjects — or start with a suggestion.</p>
      <div class="c2-suggestions">
        <button class="c2-suggestion" data-action="explain" type="button"><span>💡</span><div><strong>Explain a concept</strong><small>Break down a topic step by step</small></div></button>
        <button class="c2-suggestion" data-action="steps" type="button"><span>∑</span><div><strong>Solve a problem</strong><small>Get the working, not just the answer</small></div></button>
        <button class="c2-suggestion" data-action="exam" type="button"><span>📝</span><div><strong>Exam-style answer</strong><small>Write it the way the board wants</small></div></button>
        <button class="c2-suggestion" data-action="practice" type="button"><span>🎯</span><div><strong>Practice questions</strong><small>Test yourself with five questions</small></div></button>
        <button class="c2-suggestion" data-action="test" type="button"><span>🧠</span><div><strong>Test my understanding</strong><small>Let Studify quiz you</small></div></button>
      </div>
    </div>`;
  }

  function showEmpty() {
    msgs.innerHTML = emptyHTML();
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
      $("imagesTitle").textContent = imagesScope === "all" ? "Image library" : "Images in this chat";
    }
    if ($("imagesSub")) {
      $("imagesSub").textContent = imagesScope === "all"
        ? "Every image you have used across your chats."
        : "Saved to your PaperBuddy VPS image library.";
    }
    const grid = $("imagesGrid");
    const empty = $("imagesEmpty");
    if (!grid) return;
    if (!currentImages.length) {
      grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent = imagesScope === "all"
          ? "No images yet. Send one in any chat and it will appear here."
          : "Send an image in this chat and it will appear here.";
      }
      return;
    }
    if (empty) empty.hidden = true;
    grid.innerHTML = currentImages.map((img) => {
      const media = escHTML(img.media_id || "");
      const when = img.created_at ? new Date(img.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
      const prompt = img.prompt ? `<p>${escHTML(img.prompt)}</p>` : "";
      const chat = imagesScope === "all" && img.chat_title ? `<small class="c2-image-chat">${escHTML(img.chat_title)}</small>` : "";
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
        const data = await UI.api("/chat2/" + chatId + "/images");
        currentImages = data.images || [];
        chatImageCount = currentImages.length;
      } catch {
        currentImages = [];
        chatImageCount = 0;
      }
    } else {
      try {
        const data = await UI.api("/images");
        currentImages = data.images || [];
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

  function scheduleStreamPaint(bubble, text) {
    if (streamPaintTimer) return;
    streamPaintTimer = setTimeout(() => {
      streamPaintTimer = null;
      if (bubble && text) paint(bubble, text, true);
    }, 150);
  }

  function scroll() { msgs.scrollTop = msgs.scrollHeight; }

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

  function metaOf(m) {
    if (!m) return {};
    if (typeof m === "object") return m;
    try { return JSON.parse(m); } catch { return {}; }
  }

  function addMessage(role, text, meta) {
    $("empty")?.remove();
    const row = document.createElement("div");
    row.className = "msg-row " + (role === "user" ? "user" : "bot");
    const bubble = document.createElement("div");
    bubble.className = "bubble " + (role === "user" ? "user" : "bot");
    row.appendChild(bubble);
    if (role === "user") {
      bubble.textContent = text;
      if (window.AUTH && window.AUTH.user) {
        const av = document.createElement("span");
        av.className = "msg-avatar";
        av.innerHTML = UI.avatarMarkup(window.AUTH.user);
        row.appendChild(av);
      }
      const img = metaOf(meta).image;
      if (img) {
        const i = document.createElement("img");
        i.className = "attach chat-image";
        i.src = "/api/media/" + img;
        i.alt = "attached image";
        i.dataset.media = img;
        i.tabIndex = 0;
        i.setAttribute("role", "button");
        i.title = "Open image";
        bubble.appendChild(i);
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

  function typingBubble() {
    const row = document.createElement("div");
    row.className = "msg-row bot";
    row.innerHTML = '<div class="bubble bot"><span class="typing"><i></i><i></i><i></i></span></div>';
    msgs.appendChild(row);
    scroll();
    return row;
  }

  /* ---------- context ---------- */
  function readContext() { context = {}; }
  async function pushContext() {}

  /* ---------- chats ---------- */
  async function loadList(filter) {
    try {
      const data = filter
        ? await UI.api("/search?q=" + encodeURIComponent(filter))
        : await UI.api("/chat2/list");
      const host = $("chatList");
      host.innerHTML = "";
      (data.chats || []).forEach((c) => {
        const row = document.createElement("div");
        row.className = "c2-item-row";

        const label = document.createElement("button");
        label.className = "c2-item" + (c.id === chatId ? " on" : "");
        label.textContent = displayTitle(c.title || "New chat");
        label.title = c.title || "";
        label.onclick = () => openChat(c.id);

        const tools = document.createElement("span");
        tools.className = "c2-tools";
        const ren = document.createElement("button");
        ren.type = "button";
        ren.textContent = "✎";
        ren.title = "Rename";
        const del = document.createElement("button");
        del.type = "button";
        del.textContent = "✕";
        del.title = "Delete";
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
    } catch {}
  }

  async function openChat(id) {
    if (streaming && controller) controller.abort();
    try {
      const data = await UI.api("/chat2/" + id);
      chatId = id;
      setTitle(data.chat && data.chat.title);

      msgs.innerHTML = "";
      (data.messages || []).forEach((m) => {
        const mm = metaOf(m.meta);
        addMessage(m.role, m.content, { id: m.id, image: mm.image });
      });
      if (!(data.messages || []).length) msgs.innerHTML = '<div class="c2-empty"><h2>Studify</h2><p class="section-sub">Ask anything — or start with:</p></div>';
      loadList($("search").value.trim());
      loadImages();
      closeDrawer();
      scroll();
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
    chatId = null;
    clearAttachment();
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

  function clearAttachment(revoke = true) {
    pendingImage = null;
    $("preview").hidden = true;
    $("pvBar").style.width = "0%";
    $("pvName").textContent = "file";
    $("pvSize").textContent = "";
    const img = $("previewImg");
    img.removeAttribute("src");
    img.alt = "attachment";
    $("file").value = "";
    if (revoke && previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  }

  function setPreview(src, name, sizeText) {
    $("previewImg").src = src;
    $("pvName").textContent = name;
    $("pvSize").textContent = sizeText;
    $("pvBar").style.width = "0%";
    $("preview").hidden = false;
  }

  function uploadBlob(blob, ext, name) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/upload");
      xhr.setRequestHeader("x-ext", ext);
      xhr.setRequestHeader("content-type", "application/octet-stream");
      uploading = true;
      $("attach").disabled = true;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) $("pvBar").style.width = Math.round((e.loaded / e.total) * 100) + "%";
      };
      xhr.onload = () => {
        uploading = false;
        $("attach").disabled = false;
        try {
          const data = JSON.parse(xhr.responseText || "{}");
          if (xhr.status !== 200 || !data.id) return reject(new Error(data.error || "Upload failed"));
          $("pvBar").style.width = "100%";
          resolve(data);
        } catch (err) { reject(err); }
      };
      xhr.onerror = () => { uploading = false; $("attach").disabled = false; reject(new Error("Network error")); };
      xhr.send(blob);
    });
  }

  async function pdfToImage(file) {
    if (!window.pdfjsLib) throw new Error("PDF reader not loaded");
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const pages = Math.min(pdf.numPages, 3);
    const imgs = [];
    let maxW = 0, totalH = 0;

    for (let n = 1; n <= pages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      imgs.push(canvas);
      maxW = Math.max(maxW, canvas.width);
      totalH += canvas.height;
    }

    const scaleDown = Math.min(1, 3800 / totalH);
    const out = document.createElement("canvas");
    out.width = Math.round(maxW * scaleDown);
    out.height = Math.round(totalH * scaleDown);
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, out.width, out.height);
    let y = 0;
    imgs.forEach((c) => {
      const h = c.height * scaleDown;
      ctx.drawImage(c, 0, y, c.width * scaleDown, h);
      y += h;
    });

    const blob = await new Promise((res) => out.toBlob(res, "image/jpeg", 0.85));
    return { blob, pages: pdf.numPages, used: pages };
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

  async function shrinkImage(file) {
    try {
      const bitmap = await createImageBitmap(file);
      const max = 1800;
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close?.();
      return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    } catch {
      return null;
    }
  }

  async function handleFile(f) {
    if (!f) return;
    if (uploading) return UI.toast("Still uploading...");
    const isImage = String(f.type || "").startsWith("image/");
    const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");

    if (!isImage && !isPdf) return UI.toast("Only JPG, PNG, WebP or PDF");
    if (isPdf && f.size > 10 * 1024 * 1024) return UI.toast("PDF must be under 10 MB");
    if (isImage && f.size > 20 * 1024 * 1024) return UI.toast("Image is too large");

    try {
      let blob = f;
      let ext = isImage ? imageExt(f) : "jpg";
      let label = f.name || (isImage ? "camera.jpg" : "file.pdf");
      let size = (f.size / 1024).toFixed(0) + " KB";

      // Camera photos and large screenshots are resized before upload.
      if (isImage && (!ext || f.size > 4.5 * 1024 * 1024)) {
        const small = await shrinkImage(f);
        if (small) {
          blob = small;
          ext = "jpg";
          label = (f.name || "camera").replace(/\.[^.]+$/, "") + ".jpg";
          size = (blob.size / 1024).toFixed(0) + " KB";
        }
      }
      if (!ext) return UI.toast("Use a JPG, PNG or WebP image");
      if (isImage && blob.size > 5 * 1024 * 1024) return UI.toast("Image must be under 5 MB");

      if (isPdf) {
        UI.toast("Reading PDF...");
        const r = await pdfToImage(f);
        blob = r.blob;
        ext = "jpg";
        label = (f.name || "document.pdf") + " - " + r.used + " page" + (r.used > 1 ? "s" : "");
        size = (blob.size / 1024).toFixed(0) + " KB";
      }
      if (blob.size > 5 * 1024 * 1024) return UI.toast("Attachment must be under 5 MB");

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(blob);
      setPreview(previewUrl, label, size);

      const data = await uploadBlob(blob, ext, label);
      pendingImage = data.id;
      UI.toast(isPdf ? "Document attached - pages sent as images" : "Image attached");
    } catch (e) {
      clearAttachment();
      UI.toast(e.message || "Could not attach file");
    }
  }

  function pastedFile(e) {
    const dt = e.clipboardData;
    if (!dt) return null;
    if (dt.files && dt.files.length) return dt.files[0];
    for (const item of dt.items || []) {
      if (item.kind !== "file") continue;
      const f = item.getAsFile();
      if (f) return f;
    }
    return null;
  }

  $("attach").onclick = () => $("file").click();
  $("file").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    handleFile(f);
  });

  if ($("camera")) $("camera").onclick = () => $("cameraFile").click();
  if ($("cameraFile")) {
    $("cameraFile").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      handleFile(f);
    });
  }

  const chatInput = $("input");
  chatInput.addEventListener("paste", (e) => {
    const f = pastedFile(e);
    if (!f) return;
    e.preventDefault();
    handleFile(f);
  });
  document.addEventListener("paste", (e) => {
    if (e.defaultPrevented) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    const f = pastedFile(e);
    if (!f) return;
    e.preventDefault();
    handleFile(f);
  });

  $("clearImg").onclick = () => clearAttachment();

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
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      handleFile(f);
    });
  })();

  /* ---------- send ---------- */
  async function send(text, action, regenerate) {
    if (streaming) return;
    const content = (text || "").trim();
    const image = pendingImage;
    if (uploading) return UI.toast("Wait for the upload to finish");
    if (!content && !image && !regenerate) return;

    await ensureChat();
    let userRow = null;
    if (!regenerate) {
      const attachSrc = image ? "/api/media/" + image : null;
      userRow = addMessage("user", content || "Image attached");
      if (attachSrc) {
        const img = document.createElement("img");
        img.className = "attach chat-image";
        img.src = attachSrc;
        img.alt = "attached image";
        img.dataset.media = image || "";
        img.tabIndex = 0;
        img.setAttribute("role", "button");
        img.title = "Open image";
        userRow.bubble.appendChild(img);
      }
      clearAttachment();
    }

    const t = typingBubble();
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
        body: JSON.stringify({ content, action: action || "", regenerate: !!regenerate, image: image || "" }),
      });

      const ctype = res.headers.get("content-type") || "";
      if (!res.ok || !ctype.includes("text/event-stream")) {
        const data = await res.json().catch(() => ({}));
        t.remove();
        handled = true;
        const replyText = data.reply || data.message || data.error || "No answer.";
        addMessage("assistant", replyText, { id: data.id });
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
            scroll();
          }
          if (evt.done) {
            ensureRow();
            clearTimeout(streamPaintTimer);
            streamPaintTimer = null;
            if (!full) full = "No answer came back. Try again.";
            paint(bubble, full);
            actions(row, { content: full, id: evt.id, bubble });
            if (evt.title) setTitle(evt.title);
            loadList();
            loadImages();
          }
        }
      }
      clearTimeout(streamPaintTimer);
      streamPaintTimer = null;
      if (full && bubble) {
        paint(bubble, full);
        row.dataset.painted = "1";
      }
    } catch (e) {
      if (e.name === "AbortError") {
        clearTimeout(streamPaintTimer);
        streamPaintTimer = null;
        if (full && row) {
          paint(bubble, full);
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
      }
    } finally {
      streaming = false;
      controller = null;
      sendBtn.textContent = "↑";
      sendBtn.title = "Send";
      sendBtn.setAttribute("aria-label", "Send");
      sendBtn.classList.remove("stop");
      if (t.isConnected) t.remove();
      if (image) loadImages();
      if (!handled && (!row || !full)) {
        if (row && bubble) {
          full = "No answer came back. Try again.";
          paint(bubble, full);
          actions(row, { content: full, bubble });
        } else {
          addMessage("assistant", "No answer came back. Try again.");
        }
      }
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
        else if (action === "delete") deleteCurrent();
      };
    });
    document.addEventListener("click", (e) => {
      if (!moreMenu.hidden && !moreMenu.contains(e.target) && e.target !== moreMenuBtn) moreMenu.hidden = true;
    });
  }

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

  document.addEventListener("pb:auth", (e) => paintUser(e.detail && e.detail.user));
  paintUser(window.AUTH && window.AUTH.user);


  /* ---------- collapsible sidebar ---------- */
  const chatShell = document.querySelector(".c2");
  const sideEl = $("side");
  const sidebarToggle = $("sidebarToggle");
  const SIDEBAR_KEY = "pb_sidebar_pinned_v2";
  let sidebarPinned = false;
  let peekTimer = null;
  try { sidebarPinned = localStorage.getItem(SIDEBAR_KEY) === "1"; } catch {}

  function chatDesktop() { return window.innerWidth > 860; }
  function applySidebar() {
    if (!chatShell) return;
    if (!chatDesktop()) {
      chatShell.classList.remove("sidebar-collapsed", "sidebar-peek");
      return;
    }
    chatShell.classList.toggle("sidebar-collapsed", !sidebarPinned);
    chatShell.classList.remove("sidebar-peek");
    if (sidebarToggle) {
      sidebarToggle.setAttribute("aria-expanded", String(sidebarPinned));
      sidebarToggle.title = sidebarPinned ? "Collapse sidebar" : "Expand sidebar";
      sidebarToggle.setAttribute("aria-label", sidebarToggle.title);
    }
  }
  function peekOn() {
    if (!chatDesktop() || sidebarPinned || !chatShell) return;
    clearTimeout(peekTimer);
    chatShell.classList.add("sidebar-peek");
  }
  function peekOff() {
    if (!chatDesktop() || sidebarPinned || !chatShell) return;
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => {
      if (sideEl && !sideEl.matches(":hover")) chatShell.classList.remove("sidebar-peek");
    }, 160);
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
  })();
})();
