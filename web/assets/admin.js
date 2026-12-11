(function () {
  const $ = (id) => document.getElementById(id);
  let data = null;
  let filter = "all";
  let q = "";

  const fmt = (t) => t ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  function showGate(message) {
    $("panel").hidden = true;
    $("gate").hidden = false;
    $("err").textContent = message || "";
  }

  async function load(initial) {
    $("err").textContent = "";
    try {
      const res = await fetch("/api/admin/overview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
        credentials: "same-origin",
      });
      if (res.status === 401) throw new Error("Wrong admin key.");
      if (res.status === 429) throw new Error("Too many attempts. Try again later.");
      if (!res.ok) throw new Error("Server error " + res.status);
      data = await res.json();
      $("gate").hidden = true;
      $("panel").hidden = false;
      render();
    } catch (e) {
      showGate(initial ? "" : (e.message || "Could not load."));
    }
  }

  function render() {
    const s = data.stats;
    $("stamp").textContent = "Updated " + fmt(data.generatedAt);
    const cards = [
      ["Users", s.users], ["Joined today", s.newToday], ["Last 7 days", s.new7d],
      ["Active 7d", s.active7d], ["Never practised", s.neverPractised],
      ["Attempts", s.attempts], ["Answers", s.answers], ["Chats", s.chats || 0], ["Messages", s.messages || 0],
      ["Featured", s.featured || 0]
    ];
    $("stats").innerHTML = cards.map(([k, v]) =>
      `<div class="stat-card"><span>${k}</span><strong>${v}</strong></div>`).join("");

    const rows = (data.users || []).filter((u) => {
      const okQ = !q || (u.name + " " + u.email).toLowerCase().includes(q);
      const okF = filter === "all" || (filter === "never" ? u.attempts === 0 : u.status === "active");
      return okQ && okF;
    });

    $("rows").innerHTML = rows.length ? rows.map((u) => {
      const tag = u.attempts === 0 ? "never" : (u.status === "active" ? "active" : "inactive");
      const label = u.attempts === 0 ? "never practised" : u.status;
      return `<tr>
        <td data-label="Name">${esc(u.name)}${u.featured ? ' <span class="tag active">featured</span>' : ''}</td>
        <td data-label="Look"><span class="admin-look">${window.UI.avatarMarkup({ ...u, featuredRose: u.featured })}</span></td>
        <td data-label="Email">${esc(u.email)}</td>
        <td data-label="Banner">${u.banner ? `<span class="admin-banner" style="background-image:url('/assets/banners/${encodeURIComponent(u.banner)}')"></span>` : '<span class="admin-muted">&#8212;</span>'}</td>
        <td data-label="Joined">${fmt(u.joined)}</td>
        <td data-label="Last login">${fmt(u.lastLogin)}</td>
        <td data-label="Chats">${u.chats || 0}</td>
        <td data-label="Messages">${u.messages || 0}</td>
        <td data-label="Attempts">${u.attempts}</td>
        <td data-label="Status"><span class="tag ${tag}">${label}</span></td>
      </tr>`;
    }).join("") : `<tr><td colspan="10" style="text-align:center;color:#889;padding:20px">No users match.</td></tr>`;
  }

  async function unlock() {
    const v = $("key").value.trim();
    if (!v) return;
    $("err").textContent = "";
    $("unlock").disabled = true;
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: v }),
        credentials: "same-origin",
      });
      if (res.status === 401) throw new Error("Wrong admin key.");
      if (res.status === 429) throw new Error("Too many attempts. Try again in 15 minutes.");
      if (!res.ok) throw new Error("Server error " + res.status);
      $("key").value = "";
      await load();
    } catch (e) {
      showGate(e.message || "Could not sign in.");
    } finally {
      $("unlock").disabled = false;
    }
  }

  $("unlock").onclick = unlock;
  $("key").addEventListener("keydown", (e) => { if (e.key === "Enter") unlock(); });
  $("refresh").onclick = () => load();
  $("lock").onclick = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin" });
    } catch {}
    data = null;
    showGate("");
  };
  $("search").addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); render(); });
  document.querySelectorAll("[data-f]").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll("[data-f]").forEach((x) => x.classList.toggle("on", x === b));
      filter = b.dataset.f;
      render();
    };
  });
  $("cleanup").onclick = async () => {
    if (!confirm("Delete all accounts ending in @example.com (test accounts)?")) return;
    try {
      const res = await fetch("/api/admin/cleanup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      alert("Removed " + data.removed + " test accounts");
      load();
    } catch (e) {
      alert(e.message);
    }
  };

  $("csv").onclick = () => {
    const head = "name,email,avatar,frame,banner,chat_bg,joined,last_login,chats,messages,attempts,answers,last_attempt,status\n";
    const body = (data.users || []).map((u) => [
      JSON.stringify(u.name), JSON.stringify(u.email), JSON.stringify(u.avatar || ""), JSON.stringify(u.frame || ""),
      JSON.stringify(u.banner || ""), JSON.stringify(u.chatBg || ""), fmt(u.joined), fmt(u.lastLogin),
      u.chats || 0, u.messages || 0, u.attempts, u.answers, fmt(u.lastAttempt), u.status
    ].join(",")).join("\n");
    const blob = new Blob([head + body], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "paperbuddy-users.csv";
    a.click();
  };

  load(true);
})();
