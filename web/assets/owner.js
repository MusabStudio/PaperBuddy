(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (t) => t ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
  let data = null;
  let q = "";

  function gate(text) {
    $("ownerPanel").hidden = true;
    $("ownerGate").hidden = false;
    $("ownerGateText").textContent = text || "Sign in with the owner account to open this page.";
  }

  async function load() {
    $("ownerGate").hidden = false;
    $("ownerGateText").textContent = "Checking your session…";
    try {
      const res = await fetch("/api/owner/overview", { credentials: "same-origin" });
      if (res.status === 401 || res.status === 403) {
        gate("Sign in with the owner account to open this page.");
        return;
      }
      if (!res.ok) throw new Error("Server error " + res.status);
      data = await res.json();
      $("ownerGate").hidden = true;
      $("ownerPanel").hidden = false;
      render();
    } catch (e) {
      gate(e.message || "Could not load the owner console.");
    }
  }

  function render() {
    const s = data.stats || {};
    $("ownerStamp").textContent = "Updated " + fmt(data.generatedAt);
    const cards = [
      ["Users", s.users], ["Joined today", s.newToday], ["Active 7d", s.active7d],
      ["Chats", s.chats], ["Messages", s.messages], ["Attempts", s.attempts],
      ["Images", s.images], ["Shares", s.shares], ["Featured", s.featured]
    ];
    $("ownerStats").innerHTML = cards.map(([k, v]) =>
      `<div class="owner-stat"><span>${k}</span><strong>${v == null ? 0 : v}</strong></div>`).join("");
    renderPeople();
    renderChats();
  }

  function renderPeople() {
    const rows = (data.users || []).filter((u) => {
      if (!q) return true;
      return (String(u.name) + " " + String(u.email)).toLowerCase().includes(q);
    });
    $("ownerRows").innerHTML = rows.length ? rows.map((u) => `
      <tr>
        <td data-label="Look"><span class="owner-look">${window.UI.avatarMarkup({ ...u, featuredRose: u.featured })}</span></td>
        <td data-label="Name">${esc(u.name)}${u.owner ? '<span class="owner-tag owner">OWNER</span>' : ''}${u.featured ? '<span class="owner-tag featured">ROSE</span>' : ''}</td>
        <td data-label="Email">${esc(u.email)}</td>
        <td data-label="Joined">${fmt(u.joined)}</td>
        <td data-label="Chats">${u.chats || 0}</td>
        <td data-label="Messages">${u.messages || 0}</td>
        <td data-label="Attempts">${u.attempts || 0}</td>
        <td data-label="Rose">
          <button class="owner-btn ${u.featured ? "danger" : "gold"}" type="button"
            data-rose="${esc(u.id)}" data-on="${u.featured ? 1 : 0}" data-name="${esc(u.name)}">
            ${u.featured ? "Remove rose" : "Give rose"}
          </button>
        </td>
      </tr>`).join("") : `<tr><td colspan="8" class="owner-empty">No accounts match.</td></tr>`;
  }

  function renderChats() {
    const chats = data.recentChats || [];
    $("ownerChats").innerHTML = chats.length ? chats.map((c) => `
      <div class="owner-chat">
        <span class="owner-look">${window.UI.avatarMarkup({ name: c.name, avatar: c.avatar, frame: c.frame, banner: c.banner, featured: c.featured })}</span>
        <div class="owner-chat-copy">
          <strong>${esc(c.title || "Untitled chat")}</strong>
          <span>${esc(c.name)} · ${esc(c.email)}</span>
        </div>
        <time>${fmt(c.updated_at)}</time>
      </div>`).join("") : `<div class="owner-empty">No chats yet.</div>`;
  }

  $("ownerRows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-rose]");
    if (!btn) return;
    const on = btn.dataset.on === "1";
    const name = btn.dataset.name || "this account";
    const ok = confirm(on
      ? `Remove the exclusive Ring of Roses Blue from ${name}?`
      : `Give ${name} the exclusive Ring of Roses Blue?`);
    if (!ok) return;
    btn.disabled = true;
    try {
      const res = await fetch("/api/owner/featured", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ userId: btn.dataset.rose, featured: !on }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "Could not update the decoration.");
      await load();
    } catch (err) {
      alert(err.message || "Could not update the decoration.");
      btn.disabled = false;
    }
  });

  $("ownerSearch").addEventListener("input", (e) => {
    q = e.target.value.trim().toLowerCase();
    if (data) renderPeople();
  });
  $("ownerRefresh").onclick = load;
  $("ownerAdmin").onclick = () => { location.href = "admin.html"; };
  $("ownerSignin").href = "account.html?next=owner.html";

  load();
})();
