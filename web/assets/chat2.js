(function () {
  const UI = window.UI;
  const $ = (id) => document.getElementById(id);
  const msgs = $("msgs");
  let chatId = null;
  let streaming = false;
  let controller = null;
  let pendingImage = null;
  let previewUrl = null;
  let context = { mode: "general", board: "BIEK", klass: "XI", subject: "Physics", chapter: "" };

  /* ---------- helpers ---------- */
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  function md(text) {
    let s = esc(text);
    // fenced code
    s = s.replace(/```(\w*)\n([\s\S]*?)```/g, (m, lang, code) => `<pre><code>${code.trim()}</code></pre>`);
    // headings
    s = s.replace(/^#{1,6}\s*(.+)$/gm, "<strong>$1</strong>");
    // bold / italic
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    // inline code
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    // simple tables
    s = s.replace(/(^\|.+\|\s*\n\|[-: |]+\|\s*\n(?:\|.*\|\s*\n?)+)/gm, (block) => {
      const rows = block.trim().split("\n").filter(Boolean);
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      let html = "<table><thead><tr>" + cells(rows[0]).map((c) => `<th>${c}</th>`).join("") + "</tr></thead><tbody>";
      rows.slice(2).forEach((r) => { html += "<tr>" + cells(r).map((c) => `<td>${c}</td>`).join("") + "</tr>"; });
      return html + "</tbody></table>";
    });
    // lists
    s = s.replace(/(?:^|\n)[-*]\s+(.+)/g, (m, item) => "\n• " + item);
    s = s.replace(/\n/g, "<br>");
    return s;
  }

  function renderMath(node) {
    if (!window.renderMathInElement) return;
    try {
      window.renderMathInElement(node, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
      });
    } catch {}
  }

  function paint(bubble, text) {
    bubble.innerHTML = md(text);
    renderMath(bubble);
  }

  function scroll() { msgs.scrollTop = msgs.scrollHeight; }

  function actions(row, msg) {
    row.querySelectorAll(".m-actions").forEach((n) => n.remove());
    const bar = document.createElement("div");
    bar.className = "m-actions";
    bar.innerHTML = '<button data-a="copy" title="Copy">Copy</button>' +
      '<button data-a="good" title="Helpful">👍</button>' +
      '<button data-a="bad" title="Not helpful">👎</button>';
    bar.querySelector('[data-a="copy"]').onclick = async () => {
      try { await navigator.clipboard.writeText(msg.content || ""); UI.toast("Copied"); } catch {}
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
      const img = metaOf(meta).image;
      if (img) {
        const i = document.createElement("img");
        i.className = "attach";
        i.src = "/api/media/" + img;
        i.alt = "attached image";
        bubble.appendChild(i);
      }
    } else paint(bubble, text);
    msgs.appendChild(row);
    if (role === "assistant") {
      const tag = document.createElement("div");
      tag.className = "msg-tag";
      tag.textContent = (meta && meta.model) || ($("modelText") ? $("modelText").textContent : "PaperBuddy AI");
      row.appendChild(tag);
      actions(row, { content: text, id: meta && meta.id });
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
  function readContext() {
    const modeEl = document.querySelector("#mode button.on");
    context = {
      mode: modeEl ? modeEl.dataset.mode : "general",
      board: $("board").value,
      klass: $("klass").value,
      subject: $("subject").value,
      chapter: $("chapter").value.trim(),
    };
  }

  async function pushContext() {
    readContext();
    if (!chatId) return;
    try {
      await UI.api("/chat2/" + chatId + "/context", { method: "POST", body: JSON.stringify(context) });
    } catch {}
  }

  function syncModeUi() {
    ["board", "klass", "subject", "chapter"].forEach((id) => {
      const el = $(id);
      if (el) { el.style.opacity = "1"; el.disabled = false; }
    });
  }
  ["board", "klass", "subject", "chapter"].forEach((id) => {
    $(id).addEventListener("change", pushContext);
  });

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
        label.textContent = c.title || "New chat";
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
          if (!confirm("Delete this chat?")) return;
          try {
            await fetch("/api/chat2/" + c.id, { method: "DELETE", credentials: "same-origin" });
            if (c.id === chatId) {
              chatId = null;
              msgs.innerHTML = '<div class="c2-empty"><h2>PaperBuddy AI</h2><p class="section-sub">Ask your first question.</p></div>';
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
    try {
      const data = await UI.api("/chat2/" + id);
      chatId = id;
      context = {
        mode: data.chat.mode || "study",
        board: data.chat.board || "BIEK",
        klass: data.chat.klass || "XI",
        subject: data.chat.subject || "Physics",
        chapter: data.chat.chapter || "",
      };
      document.querySelectorAll("#mode button").forEach((x) => x.classList.toggle("on", x.dataset.mode === context.mode));
      $("board").value = context.board; $("klass").value = context.klass;
      $("subject").value = context.subject; $("chapter").value = context.chapter;
      syncModeUi();
      msgs.innerHTML = "";
      (data.messages || []).forEach((m) => {
        const mm = metaOf(m.meta);
        addMessage(m.role, m.content, { id: m.id, image: mm.image, model: mm.image ? "MiMo V2.6 Flash" : null });
      });
      if (!(data.messages || []).length) msgs.innerHTML = '<div class="c2-empty"><h2>PaperBuddy AI</h2><p class="section-sub">Ask your first question.</p></div>';
      loadList($("search").value.trim());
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
    msgs.innerHTML = '<div class="c2-empty"><h2>PaperBuddy AI</h2><p class="section-sub">Pick a board and subject, then ask anything.</p>' +
      '<div class="c2-quick">' +
      '<button data-action="explain">Explain this concept</button>' +
      '<button data-action="steps">Solve step by step</button>' +
      '<button data-action="exam">Exam-style answer</button>' +
      '<button data-action="practice">Give practice questions</button>' +
      '<button data-action="test">Test my understanding</button>' +
      '</div></div>';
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
  $("search").addEventListener("input", (e) => loadList(e.target.value.trim()));


  /* ---------- attachments ---------- */
  let uploading = false;

  const prettyModel = (id) => {
    if (!id) return "AI";
    if (/deepseek/i.test(id)) return "DeepSeek V4.1";
    if (/mimo/i.test(id)) return "MiMo V2.6 Flash";
    if (/gpt-6-luna/i.test(id)) return "GPT-6 Luna";
    return id;
  };

  async function loadModels() {
    try {
      const c = await UI.api("/capabilities");
      $("modelText").textContent = prettyModel(c.model);
      $("modelVision").textContent = "👁 " + prettyModel(c.visionModel || "mimo-v2.6-flash");
    } catch {}
  }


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

  async function handleFile(f) {
    if (!f) return;
    if (uploading) return UI.toast("Still uploading…");
    const isImage = /^image\/(png|jpe?g|webp)$/.test(f.type);
    const isPdf = f.type === "application/pdf";

    if (!isImage && !isPdf) return UI.toast("Only JPG, PNG, WebP or PDF");
    if (isImage && f.size > 4 * 1024 * 1024) return UI.toast("Image must be under 4 MB");
    if (isPdf && f.size > 10 * 1024 * 1024) return UI.toast("PDF must be under 10 MB");

    try {
      let blob = f, ext = "jpg", label = f.name, size = (f.size / 1024).toFixed(0) + " KB";
      let previewUrl = "";

      if (isPdf) {
        UI.toast("Reading PDF…");
        const r = await pdfToImage(f);
        blob = r.blob;
        ext = "jpg";
        label = f.name + " · " + r.used + " page" + (r.used > 1 ? "s" : "");
        size = (blob.size / 1024).toFixed(0) + " KB";
      }

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(blob);
      setPreview(previewUrl, label, size);

      const data = await uploadBlob(blob, ext, label);
      pendingImage = data.id;
      UI.toast(isPdf ? "Document attached — pages sent as images" : "Image attached");
    } catch (e) {
      clearAttachment();
      UI.toast(e.message || "Could not attach file");
    }
  }

  $("attach").onclick = () => $("file").click();
  $("file").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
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
      const attachSrc = image ? previewUrl : null;
      userRow = addMessage("user", content || "📷 Image");
      if (attachSrc) {
        const img = document.createElement("img");
        img.className = "attach";
        img.src = attachSrc;
        img.alt = "attached image";
        userRow.bubble.appendChild(img);
      }
      // clear the composer but keep the blob URL alive for the bubble above
      clearAttachment(false);
    }

    const t = typingBubble();
    const sendBtn = $("send");
    const ac = new AbortController();
    controller = ac;
    streaming = true;
    sendBtn.textContent = "Stop";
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
        const replyText = data.reply || data.error || "No answer.";
        addMessage("assistant", replyText, { model: data.image ? "MiMo V2.6 Flash" : null });
        if (data.image) {
          const last = msgs.querySelector(".msg-row.bot:last-of-type .bubble");
          if (last) {
            const im = document.createElement("img");
            im.className = "attach";
            im.src = "/api/media/" + data.image;
            im.alt = "attachment";
            last.appendChild(im);
          }
        }
        if (data.wall && UI.wallBreak) UI.wallBreak();
        loadList();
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
            bubble.textContent = full;
            scroll();
          }
          if (evt.done) {
            ensureRow();
            paint(bubble, full);
            actions(row, { content: full, id: evt.id });
            loadList();
          }
        }
      }
      if (full && bubble && !row.dataset.painted) {
        paint(bubble, full);
        row.dataset.painted = "1";
      }
    } catch (e) {
      if (e.name === "AbortError") {
        if (full && row) {
          paint(bubble, full);
          const tag = document.createElement("div");
          tag.className = "msg-tag";
          tag.textContent = "stopped";
          row.appendChild(tag);
          actions(row, { content: full });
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
      sendBtn.textContent = "Send";
      sendBtn.classList.remove("stop");
      if (t.isConnected) t.remove();
      if (!row && !full && !handled) addMessage("assistant", "No answer came back. Try again.");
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

  /* ---------- boot ---------- */
  (async () => {
    try {
      const me = await UI.api("/me");
      if (!me.user) {
        UI.lockPanel(document.querySelector(".c2-main"), "Sign in to chat", "PaperBuddy AI is free with an account.");
        return;
      }
    } catch { return; }
    await loadList();
    loadModels();
    syncModeUi();
  })();
})();
