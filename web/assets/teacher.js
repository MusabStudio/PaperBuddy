(function () {
  const $ = (id) => document.getElementById(id);
  const key = () => sessionStorage.getItem("pb_teacher") || "";
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  async function call(path, body) {
    const res = await fetch("/api" + path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-teacher-key": key() },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  function fmt(t) {
    return t ? new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—";
  }

  function render(data) {
    const host = $("classes");
    host.innerHTML = "";
    if (!data.classes.length) {
      host.innerHTML = '<div class="panel"><p class="section-sub">No classes yet. Create one above and share the code with your students.</p></div>';
      return;
    }
    data.classes.forEach((c) => {
      const card = document.createElement("div");
      card.className = "class-card";
      const rows = c.members.length
        ? c.members.map((m) => `<tr>
            <td>${esc(m.name)}</td>
            <td>${esc(m.email)}</td>
            <td>${m.attempts}</td>
            <td>${m.answers}</td>
            <td>${m.best ? Math.round(m.best * 100) + "%" : "—"}</td>
            <td>${fmt(m.last)}</td>
          </tr>`).join("")
        : `<tr><td colspan="6" class="empty-row">No students have joined yet. Share the code above.</td></tr>`;

      card.innerHTML = `
        <div class="class-head">
          <div><strong style="font-family:'Baloo 2',sans-serif;font-size:19px;color:var(--navy)">${esc(c.name)}</strong>
            <div class="section-sub" style="font-size:12px">${c.members.length} student${c.members.length === 1 ? "" : "s"}</div></div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <span class="code-pill">${esc(c.code)}</span>
            <button class="btn btn-small" type="button" data-copy="${esc(c.code)}">Copy</button>
            <button class="btn btn-small" type="button" data-del="${esc(c.id)}">Delete</button>
          </div>
        </div>
        <table class="roster">
          <thead><tr><th>Student</th><th>Email</th><th>Attempts</th><th>Answers</th><th>Best</th><th>Last active</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`;

      card.querySelector("[data-copy]").onclick = async (e) => {
        try { await navigator.clipboard.writeText(e.target.dataset.copy); window.UI.toast("Code copied"); }
        catch { window.UI.toast(e.target.dataset.copy); }
      };
      card.querySelector("[data-del]").onclick = async (e) => {
        if (!confirm("Delete this class? Students keep their accounts.")) return;
        await call("/teacher/delete", { id: e.target.dataset.del });
        load();
      };
      host.appendChild(card);
    });
  }

  async function load() {
    try {
      const data = await call("/teacher/overview", {});
      $("gate").hidden = true;
      $("panel").hidden = false;
      render(data);
    } catch (e) {
      $("gate").hidden = false;
      $("panel").hidden = true;
      $("err").textContent = e.message;
    }
  }

  $("unlock").onclick = () => {
    const v = $("key").value.trim();
    if (!v) return;
    sessionStorage.setItem("pb_teacher", v);
    load();
  };
  $("key").addEventListener("keydown", (e) => { if (e.key === "Enter") $("unlock").click(); });
  $("refresh").onclick = load;
  $("lock").onclick = () => { sessionStorage.removeItem("pb_teacher"); $("panel").hidden = true; $("gate").hidden = false; };
  $("create").onclick = async () => {
    const name = $("class-name").value.trim();
    if (!name) return;
    try {
      const r = await call("/teacher/create", { name });
      $("class-name").value = "";
      $("create-msg").className = "form-msg ok";
      $("create-msg").textContent = "Created. Code: " + r.code;
      load();
    } catch (e) {
      $("create-msg").className = "form-msg err";
      $("create-msg").textContent = e.message;
    }
  };

  if (key()) load();
})();
