(function () {
  "use strict";

  const messagesEl = document.getElementById("sharedMessages");
  const titleEl = document.getElementById("sharedTitle");
  const metaEl = document.getElementById("sharedMeta");
  const errorEl = document.getElementById("sharedError");
  const errorText = document.getElementById("sharedErrorText");

  try {
    const saved = localStorage.getItem("pb_theme");
    if (saved === "dark") document.documentElement.dataset.theme = "dark";
  } catch {}

  function tokenFromLocation() {
    if (location.pathname.startsWith("/s/")) {
      return decodeURIComponent(location.pathname.slice(3).replace(/\/+$/, ""));
    }
    return new URLSearchParams(location.search).get("t") || "";
  }

  function showError(text) {
    if (messagesEl) messagesEl.hidden = true;
    if (errorEl) errorEl.hidden = false;
    if (errorText && text) errorText.textContent = text;
  }

  function makeImage(mediaId) {
    const img = document.createElement("img");
    img.className = "shared-attach";
    img.src = "/vps/media/" + encodeURIComponent(mediaId);
    img.alt = "Image shared in this chat";
    img.loading = "lazy";
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.title = "Open image";
    const open = () => window.open(img.src, "_blank", "noopener");
    img.addEventListener("click", open);
    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    });
    return img;
  }

  function renderMessage(message) {
    const row = document.createElement("div");
    row.className = "shared-row " + (message.role === "assistant" ? "assistant" : "user");
    const bubble = document.createElement("div");
    bubble.className = "shared-bubble " + (message.role === "assistant" ? "assistant" : "user");

    if (message.role === "assistant") {
      bubble.innerHTML = window.PBMarkdown
        ? window.PBMarkdown.render(message.content || "")
        : String(message.content || "");
    } else {
      bubble.textContent = message.content || "";
      const media = message.meta && message.meta.image;
      if (media) bubble.appendChild(makeImage(media));
    }

    row.appendChild(bubble);
    messagesEl.appendChild(row);
  }

  async function load() {
    const token = tokenFromLocation();
    if (!token) return showError("This share link is incomplete.");

    if (document.getElementById("sharedCopy")) {
      document.getElementById("sharedCopy").addEventListener("click", async () => {
        const url = location.origin + "/s/" + encodeURIComponent(token);
        try {
          await navigator.clipboard.writeText(url);
          document.getElementById("sharedCopy").textContent = "Copied";
          setTimeout(() => { document.getElementById("sharedCopy").textContent = "Copy link"; }, 1500);
        } catch {
          document.getElementById("sharedCopy").textContent = "Copy failed";
        }
      });
    }

    try {
      const res = await fetch("/api/shared/" + encodeURIComponent(token), { credentials: "same-origin" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return showError(data.error || "This shared chat was removed or the link is invalid.");
      }
      const chat = data.chat || {};
      const messages = data.messages || [];
      document.title = (chat.title || "Shared chat") + " — PaperBuddy";
      if (titleEl) titleEl.textContent = chat.title || "Shared chat";
      if (metaEl) {
        const when = chat.created_at ? new Date(chat.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
        metaEl.textContent = "Read-only conversation · " + messages.length + " message" + (messages.length === 1 ? "" : "s") + (when ? " · started " + when : "");
      }
      messages.forEach(renderMessage);
    } catch {
      showError("Could not load this shared chat. Check your connection and try again.");
    }
  }

  load();
})();
