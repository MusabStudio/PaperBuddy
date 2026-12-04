(function () {
  const UI = window.UI;
  const $ = (id) => document.getElementById(id);
  const msgs = $("msgs");
  let chatId = null;
  let streaming = false;
  let controller = null;
  let pendingImage = null;
  let context = { mode: "study", board: "BIEK", klass: "XI", subject: "Physics", chapter: "" };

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

  function addMessage(role, text, meta) {
    $("empty")?.remove();
    const row = document.createElement("div");
    row.className = "msg-row " + (role === "user" ? "user" : "bot");
    const bubble = document.createElement("div");
    bubble.className = "bubble " + (role === "user" ? "user" : "bot");
    row.appendChild(bubble);
    if (role === "user") bubble.textContent = text;
    else paint(bubble, text);
    msgs.appendChild(row);
    scroll();
    if (role === "assistant") actions(row, { content: text, id: meta && meta.id });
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
    context = {
      mode: document.querySelector("#mode button.on").dataset.mode,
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

  document.querySelectorAll("#mode button").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll("#mode button").forEach((x) => x.classList.toggle("on", x === b));
      pushContext();
    };
  });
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
        const b = document.createElement("button");
        b.className = "c2-item" + (c.id === chatId ? " on" : "");
        b.textContent = c.title || "New chat";
        b.onclick = () => openChat(c.id);
        host.appendChild(b);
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
      msgs.innerHTML = "";
      (data.messages || []).forEach((m) => addMessage(m.role, m.content, { id: m.id }));
      if (!(data.messages || []).length) msgs.innerHTML = '<div class="c2-empty"><h2>PaperBuddy AI</h2><p class="section-sub">Ask your first question.</p></div>';
      loadList();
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
    chatId = null;
    msgs.innerHTML = '<div class="c2-empty"><h2>PaperBuddy AI</h2><p class="section-sub">Pick a board and subject, then ask anything.</p><div class="c2-quick" id="quick"></div></div>';
    await ensureChat();
    loadList();
  };

  $("toggleSide").onclick = () => $("side").classList.toggle("open");
  $("search").addEventListener("input", (e) => loadList(e.target.value.trim()));


  /* ---------- image attach ---------- */
  $("attach").onclick = () => $("file").click();

  $("file").addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    e.target.value = "";
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return UI.toast("Only JPG, PNG or WebP");
    if (f.size > 4 * 1024 * 1024) return UI.toast("Image must be under 4 MB");

    $("attach").textContent = "…";
    try {
      const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "x-ext": ext, "content-type": "application/octet-stream" },
        credentials: "same-origin",
        body: f,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Upload failed");
      pendingImage = data.id;
      $("previewImg").src = data.url;
      $("preview").hidden = false;
      UI.toast("Image attached");
    } catch (err) {
      UI.toast(err.message || "Upload failed");
    } finally {
      $("attach").textContent = "📎";
    }
  });

  $("clearImg").onclick = () => {
    pendingImage = null;
    $("preview").hidden = true;
    $("previewImg").src = "";
  };

  /* ---------- send ---------- */
  async function send(text, action, regenerate) {
    if (streaming) return;
    const content = (text || "").trim();
    const image = pendingImage;
    if (!content && !image && !regenerate) return;

    await ensureChat();
    let userRow = null;
    if (!regenerate) {
      userRow = addMessage("user", content || "📷 Image");
      if (image) {
        const img = document.createElement("img");
        img.className = "attach";
        img.src = $("previewImg").src;
        img.alt = "attached image";
        userRow.bubble.appendChild(img);
      }
      pendingImage = null;
      $("preview").hidden = true;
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
        addMessage("assistant", data.reply || data.error || "No answer.");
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
      if (e.name !== "AbortError") {
        t.remove();
        addMessage("assistant", "Connection lost. Try again.");
      }
    } finally {
      streaming = false;
      controller = null;
      sendBtn.textContent = "Send";
      sendBtn.classList.remove("stop");
      if (t.isConnected) t.remove();
      if (!row && !full) addMessage("assistant", "No answer came back. Try again.");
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
  })();
})();
