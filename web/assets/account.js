(function () {
  const API = window.UI.api;
  const $ = (id) => document.getElementById(id);

  const ALL = [
    ["first", "🌱", "First Steps", "Save your first attempt"],
    ["warm", "🔥", "Warmed Up", "Save five attempts"],
    ["grind", "⚙️", "Grinder", "Save fifteen attempts"],
    ["sharp", "🎯", "Sharp Shooter", "Score 70% or more"],
    ["topper", "🏆", "Topper", "Score 85% or more"],
    ["allround", "🧠", "All-Rounder", "Practise three different papers"],
    ["star", "⭐", "Subject Star", "Average 75%+ in one subject"],
    ["bothparts", "🎓", "Both Parts", "Practise Part I and Part II"],
    ["rookie", "✍️", "Answer Rookie", "Check 10 answers"],
    ["century", "🏏", "Half Century", "Check 50 answers"],
    ["halfway", "🌗", "Halfway There", "Finish half of a paper"],
    ["complete", "✅", "Paper Complete", "Answer every question"],
    ["cleared", "🎖️", "Subject Cleared", "Complete with 75%+"],
    ["distinction", "👑", "Distinction", "Complete with 90%+"]
  ];


  const AVATARS = Array.from({ length: 40 }, (_, i) => `avatar-${String(i + 1).padStart(2, "0")}`);
  const FRAMES = Array.from({ length: 41 }, (_, i) => `frame-${String(i + 1).padStart(2, "0")}`);
  const FRAME_NAMES = [
    "Disco",
    "Flower Checkpoint",
    "Cursedjelly Checkpoint",
    "Moon Checkpoint",
    "Fireplace",
    "Moon Checkpoint2",
    "Trick Ghost",
    "Pink Flowers",
    "Ice Cream Frog",
    "Gold Laurel Wreath",
    "Freezer Bunny Lovebug",
    "Angel",
    "Rose Bearer Pink",
    "Rose Bearer Blue",
    "Ring Of Roses Red",
    "Flame",
    "Cyber Katana",
    "Hugh The Rainbow",
    "Lovestruck",
    "Jelly",
    "Shy In Love",
    "Demon",
    "Heart To Heart",
    "Crystal Elk",
    "Aim For Love",
    "Ring Of Roses Blue",
    "Starlight Revolver",
    "Midnight Sorceress",
    "Neon Spike Choker",
    "Owlbear Cub Snowy",
    "Neon Spike Choker Black",
    "Jelly Bear",
    "Shadow",
    "Sakura Scholar",
    "Firecrackers",
    "Skully Charms",
    "In Love",
    "Mischievous Kitties Hearts",
    "Starry Eyed",
    "Sakura Warrior",
    "Golden Hex"
  ];
  const FEATURED_FRAME = "frame-featured-ayesha";
  function isFeatured(user) {
    return !!user && user.featuredRose === true;
  }
  function frameAssets(id) {
    if (id === FEATURED_FRAME) return { thumb: "26", deco: "26" };
    const n = String(id || "").slice(6);
    return { thumb: n, deco: n };
  }

  let BANNERS = [];
  let BACKGROUNDS = [];

  function applyBanner(user) {
    const el = $("profileBanner");
    if (!el) return;
    const file = user && user.banner ? String(user.banner) : "";
    if (file && /^[a-z0-9_-]+\.(webp|svg)$/i.test(file)) {
      el.hidden = false;
      el.style.backgroundImage = `url("/assets/banners/${file}")`;
    } else {
      el.hidden = true;
      el.style.backgroundImage = "";
    }
  }

  function renderBanners(user) {
    const grid = $("bannerGrid");
    if (!grid) return;
    const current = user && user.banner ? user.banner : "";
    grid.innerHTML = `<button class="banner-option none${!current ? " on" : ""}" data-banner="" type="button"><span>None</span></button>` +
      BANNERS.map((b) => `
        <button class="banner-option${current === b.file ? " on" : ""}" data-banner="${b.file}" type="button" title="${b.label}">
          <img src="/assets/banners/${b.file}" alt="${b.label}" loading="lazy">
          <small>${b.label}</small>
        </button>`).join("");
    grid.querySelectorAll("[data-banner]").forEach((btn) => {
      btn.onclick = () => saveProfile({ banner: btn.dataset.banner });
    });
  }

  function renderBackgrounds(user) {
    const grid = $("bgGrid");
    if (!grid) return;
    const current = user && user.chatBg ? user.chatBg : "";
    grid.innerHTML = `<button class="bg-option none${!current ? " on" : ""}" data-bg="" type="button"><span>None</span></button>` +
      BACKGROUNDS.map((b) => {
        const thumb = b.thumb ? `/assets/backgrounds/thumbnails/${b.thumb}` : `/assets/backgrounds/${b.file}`;
        return `
        <button class="bg-option${current === b.file ? " on" : ""}" data-bg="${b.file}" type="button" title="${b.label}">
          <img src="${thumb}" alt="${b.label}" loading="lazy">
          <small>${b.label}</small>
        </button>`;
      }).join("");
    grid.querySelectorAll("[data-bg]").forEach((btn) => {
      btn.onclick = () => saveProfile({ chatBg: btn.dataset.bg });
    });
  }

  async function loadLookAssets() {
    try {
      const [b, g] = await Promise.all([
        fetch("/assets/banners/manifest.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch("/assets/backgrounds/manifest.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
      ]);
      BANNERS = Array.isArray(b) ? b : [];
      BACKGROUNDS = Array.isArray(g) ? g : [];
    } catch {
      BANNERS = [];
      BACKGROUNDS = [];
    }
    if (window.AUTH && window.AUTH.user) {
      renderCustomize(window.AUTH.user);
      applyBanner(window.AUTH.user);
    }
  }

  function avatarSrc(user) {
    if (user && /^media:[\w.-]+$/.test(String(user.avatar || ""))) {
      return "/api/media/" + String(user.avatar).slice(6);
    }
    const id = user && /^avatar-(0[1-9]|[1-3][0-9]|40)$/.test(String(user.avatar || "")) ? user.avatar : "avatar-01";
    return "/assets/avatars/" + id + ".png";
  }


  function framePreview(user, id) {
    const src = avatarSrc(user);
    const assets = frameAssets(id);
    const thumb = id ? `/assets/decorations/thumb-${assets.thumb}.png` : "";
    const cls = "avatar-frame" + (id === FEATURED_FRAME ? " frame-featured-ayesha" : "");
    return `<span class="${cls}"><img class="avatar-img" src="${src}" alt="">${thumb ? `<img class="avatar-deco" src="${thumb}" alt="">` : ""}</span>`;
  }

  function renderCustomize(user) {
    const grid = $("avatarGrid");
    const frames = $("frameGrid");
    if (!grid || !frames) return;
    const src = avatarSrc(user);
    const customOn = /^media:/.test(String(user.avatar || ""));
    const customCard = customOn
      ? `<button class="avatar-option custom-avatar on" id="customAvatarBtn" type="button" title="Custom image">
           ${window.UI.avatarMarkup(user)}<small>Custom</small>
         </button>`
      : `<button class="avatar-option custom-avatar" id="customAvatarBtn" type="button" title="Upload custom image">
           <span class="custom-avatar-plus">+</span><small>Upload</small>
         </button>`;
    grid.innerHTML = customCard + AVATARS.map((id, i) => `
      <button class="avatar-option${user.avatar === id ? " on" : ""}" data-avatar="${id}" type="button" title="Avatar ${i + 1}">
        ${window.UI.avatarMarkup({ ...user, avatar: id, frame: "" })}
        <small>${i + 1}</small>
      </button>`).join("");
    const customBtn = grid.querySelector("#customAvatarBtn");
    if (customBtn) customBtn.onclick = () => $("customAvatarFile").click();
    const featured = isFeatured(user);
    const featuredCard = featured ? `
      <button class="frame-option featured${user.frame === FEATURED_FRAME ? " on" : ""}" data-frame="${FEATURED_FRAME}" type="button" title="Ring of Roses Blue - featured decoration">
        <span class="frame-featured-badge">Featured</span>
        ${framePreview(user, FEATURED_FRAME)}<small>Ring of Roses Blue</small>
      </button>` : "";
    const generalFrames = FRAMES.filter((id) => id !== "frame-26");
    frames.innerHTML = featuredCard + `
      <button class="frame-option${!user.frame ? " on" : ""}" data-frame="" type="button">
        ${framePreview(user, "")}<small>None</small>
      </button>` +
      generalFrames.map((id) => {
        const i = FRAMES.indexOf(id);
        return `
      <button class="frame-option${user.frame === id ? " on" : ""}" data-frame="${id}" type="button" title="${FRAME_NAMES[i]}">
        ${framePreview(user, id)}<small>${FRAME_NAMES[i]}</small>
      </button>`;
      }).join("");
    const featuredNote = $("featuredNote");
    if (featuredNote) featuredNote.hidden = !featured;

    grid.querySelectorAll("[data-avatar]").forEach((b) => {
      b.onclick = () => saveProfile({ avatar: b.dataset.avatar });
    });

    frames.querySelectorAll(".frame-option[data-frame]").forEach((b) => {
      const id = b.dataset.frame;
      const deco = b.querySelector(".avatar-deco");
      if (!id || !deco) return;
      const thumb = deco.getAttribute("src");
      b.addEventListener("mouseenter", () => { deco.src = `/assets/decorations/deco-${frameAssets(id).deco}.png`; });
      b.addEventListener("mouseleave", () => { deco.src = thumb; });
    });
    frames.querySelectorAll("[data-frame]").forEach((b) => {
      b.onclick = () => saveProfile({ frame: b.dataset.frame });
    });
    renderBanners(user);
    renderBackgrounds(user);
    applyBanner(user);
  }


  async function uploadCustomAvatar(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return window.UI.toast("Image must be 5 MB or smaller");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext("2d");
      const scale = Math.max(512 / bitmap.width, 512 / bitmap.height);
      const w = bitmap.width * scale;
      const h = bitmap.height * scale;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 512, 512);
      ctx.drawImage(bitmap, (512 - w) / 2, (512 - h) / 2, w, h);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("Could not process image");
      const res = await fetch("/api/upload", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-ext": "jpg", "content-type": "application/octet-stream" },
        body: blob,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.id) throw new Error(data.error || "Upload failed");
      await saveProfile({ avatar: "media:" + data.id });
      window.UI.toast("Profile picture updated");
    } catch (e) {
      window.UI.toast(e.message || "Could not upload image");
    }
  }

  async function saveProfile(patch) {
    const current = window.AUTH && window.AUTH.user;
    if (!current) return;
    const next = { ...current, ...patch };
    try {
      const res = await API("/profile/avatar", {
        method: "POST",
        body: JSON.stringify({
          avatar: next.avatar || "",
          frame: next.frame || "",
          banner: next.banner || "",
          chatBg: next.chatBg || "",
        }),
      });
      Object.assign(current, {
        avatar: res.avatar || "",
        frame: res.frame || "",
        banner: res.banner || "",
        chatBg: res.chatBg || "",
      });
      window.AUTH.user = current;
      if ("banner" in patch) {
        document.querySelectorAll("[data-banner]").forEach((b) => b.classList.toggle("on", (b.dataset.banner || "") === (current.banner || "")));
        applyBanner(current);
      } else if ("chatBg" in patch) {
        document.querySelectorAll("[data-bg]").forEach((b) => b.classList.toggle("on", (b.dataset.bg || "") === (current.chatBg || "")));
      } else {
        const av = $("p-avatar");
        if (av) av.innerHTML = window.UI.avatarMarkup(current);
        renderCustomize(current);
      }
      window.UI.paintAuth();
      window.UI.toast("Profile updated");
    } catch (e) {
      window.UI.toast(e.message || "Could not save profile");
    }
  }

  function renderBadges(earned) {
    const ids = new Set((earned || []).map((b) => b.id.replace(/^star-.*/, "star")));
    const box = $("badges");
    box.innerHTML = "";
    ALL.forEach(([id, icon, label, desc]) => {
      const has = ids.has(id);
      const d = document.createElement("div");
      d.className = "badge-card" + (has ? "" : " locked");
      d.innerHTML = `<div class="ico">${icon}</div><strong>${label}</strong><small>${has ? desc : "Locked"}</small>`;
      box.appendChild(d);
    });
  }

  function show(user, data) {
    document.body.classList.toggle("auth-mode", !user);
    $("guest").hidden = !!user;
    $("profile").hidden = !user;
    const customize = $("customize");
    if (customize) customize.hidden = !user;
    if (!user) return;
    window.AUTH.user = user;
    $("p-avatar").innerHTML = window.UI.avatarMarkup(user);
    renderCustomize(user);
    applyBanner(user);
    $("p-name").textContent = user.name;
    $("p-email").textContent = user.email;
    $("p-attempts").textContent = data.totals.attempts;
    $("p-papers").textContent = data.totals.papers;
    $("p-best").textContent = Math.round((data.totals.best || 0) * 100) + "%";
    let streakEl = document.getElementById("p-streak-row");
    if (!streakEl) {
      streakEl = document.createElement("div");
      streakEl.id = "p-streak-row";
      streakEl.className = "stat";
      streakEl.style.cssText = "display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px dashed #e7ecf6";
      streakEl.innerHTML = "<span>Day streak</span><strong id='p-streak'>0</strong>";
      const anchor = document.getElementById("p-best");
      const stat = anchor && anchor.closest(".stat");
      if (stat) stat.after(streakEl); else streakEl.remove();
    }
    document.getElementById("p-streak").textContent = (data.streak || 0) + " day" + ((data.streak || 0) === 1 ? "" : "s");
    renderBadges(data.badges);

    const tb = $("history");
    tb.innerHTML = "";
    (data.attempts || []).slice(0, 20).forEach((a) => {
      const meta = window.ZUEB.find(a.paper);
      const tr = document.createElement("tr");
      const pct = a.total ? Math.round((a.score / a.total) * 100) : 0;
      tr.innerHTML = `<td>${meta ? meta.emoji + " " + meta.subject + " · Part " + (meta.part === 1 ? "I" : "II") : a.paper}</td>
        <td>${a.score} / ${a.total} <small style="color:#889">(${pct}%)</small></td>
        <td>${new Date(a.created_at).toLocaleDateString()}</td>`;
      tb.appendChild(tr);
    });
    $("no-history").hidden = (data.attempts || []).length > 0;
  }

  /* ---------- auth card ---------- */
  const tabSignin = $("tab-signin");
  const tabSignup = $("tab-signup");
  const paneSignin = $("pane-signin");
  const paneSignup = $("pane-signup");

  function setAuthPane(mode) {
    const signup = mode === "signup";
    if (tabSignin && tabSignup && paneSignin && paneSignup) {
      tabSignin.classList.toggle("on", !signup);
      tabSignup.classList.toggle("on", signup);
      tabSignin.setAttribute("aria-selected", String(!signup));
      tabSignup.setAttribute("aria-selected", String(signup));
      paneSignin.hidden = signup;
      paneSignup.hidden = !signup;
    }
  }

  if (tabSignin && tabSignup) {
    tabSignin.addEventListener("click", () => setAuthPane("signin"));
    tabSignup.addEventListener("click", () => setAuthPane("signup"));
    const requested = new URLSearchParams(location.search).get("mode");
    setAuthPane(requested === "signup" ? "signup" : "signin");
  }

  const REMEMBER_KEY = "pb_remember_email";
  try {
    const remembered = localStorage.getItem(REMEMBER_KEY);
    if (remembered && $("li-email")) {
      $("li-email").value = remembered;
      if ($("li-remember")) $("li-remember").checked = true;
    }
  } catch {}

  document.querySelectorAll("[data-eye]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = $(btn.dataset.eye);
      if (!input) return;
      const showing = input.type === "password";
      input.type = showing ? "text" : "password";
      btn.setAttribute("aria-pressed", String(showing));
      btn.setAttribute("aria-label", showing ? "Hide password" : "Show password");
    });
  });

  const customFile = $("customAvatarFile");
  if (customFile) {
    customFile.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (file) uploadCustomAvatar(file);
    });
  }

  async function load() {
    try {
      const data = await API("/me");
      show(data.user, data);
    } catch {
      show(null, {});
    }
  }

  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("li-msg");
    msg.className = "form-msg";
    msg.textContent = "Signing in…";
    try {
      await API("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: $("li-email").value, password: $("li-pass").value }),
      });
      try {
        if ($("li-remember") && $("li-remember").checked) {
          localStorage.setItem(REMEMBER_KEY, $("li-email").value);
        } else {
          localStorage.removeItem(REMEMBER_KEY);
        }
      } catch {}
      msg.className = "form-msg ok";
      msg.textContent = "Welcome back!";
      const next = new URLSearchParams(location.search).get("next");
      if (next) { location.href = next; return; }
      await load();
      window.UI.paintAuth();
    } catch (err) {
      msg.className = "form-msg err";
      msg.textContent = err.message || "Could not sign in.";
    }
  });

  $("signup-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("su-msg");
    msg.className = "form-msg";
    msg.textContent = "Creating…";
    const pass = $("su-pass").value;
    const pass2 = $("su-pass2").value;
    if (pass !== pass2) {
      msg.className = "form-msg err";
      msg.textContent = "Passwords do not match.";
      return;
    }
    try {
      await API("/auth/signup", {
        method: "POST",
        body: JSON.stringify({ name: $("su-name").value, email: $("su-email").value, password: $("su-pass").value }),
      });
      msg.className = "form-msg ok";
      msg.textContent = "Account created!";
      const next = new URLSearchParams(location.search).get("next");
      if (next) { location.href = next; return; }
      await load();
      window.UI.paintAuth();
    } catch (err) {
      msg.className = "form-msg err";
      msg.textContent = err.message || "Could not create the account.";
    }
  });

  $("logout").addEventListener("click", async () => {
    try { await API("/auth/logout", { method: "POST", body: "{}" }); } catch {}
    await load();
    window.UI.paintAuth();
  });

  const joinBtn = $("join-class");
  if (joinBtn) {
    joinBtn.onclick = async () => {
      const msg = $("class-msg");
      const code = $("class-code").value.trim();
      if (!code) return;
      msg.className = "form-msg";
      msg.textContent = "Joining…";
      try {
        const r = await API("/class/join", { method: "POST", body: JSON.stringify({ code }) });
        msg.className = "form-msg ok";
        msg.textContent = "Joined " + r.className;
        $("class-code").value = "";
        loadClasses();
      } catch (e) {
        msg.className = "form-msg err";
        msg.textContent = e.message || "Could not join.";
      }
    };
  }

  async function loadClasses() {
    const host = $("my-classes");
    if (!host) return;
    try {
      const r = await API("/class/mine");
      host.innerHTML = (r.classes || []).map((c) =>
        `<span class="mini-chip">${c.name}</span>`).join("");
    } catch {}
  }

  const lookTabs = $("lookTabs");
  if (lookTabs) {
    lookTabs.querySelectorAll("[data-look]").forEach((btn) => {
      btn.onclick = () => {
        lookTabs.querySelectorAll("[data-look]").forEach((b) => b.classList.toggle("on", b === btn));
        document.querySelectorAll(".look-pane").forEach((pane) => {
          pane.hidden = pane.dataset.pane !== btn.dataset.look;
        });
      };
    });
  }

  loadLookAssets();
  load();
  loadClasses();
})();
