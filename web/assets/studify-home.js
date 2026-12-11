(function () {
  const form = document.getElementById("askForm");
  if (!form) return;

  const input = document.getElementById("askInput");
  const think = document.getElementById("askThink");
  const curriculum = document.getElementById("askCurriculum");
  const THINK_KEY = "pb_think_mode";
  const CURRICULUM_KEY = "pb_curriculum";

  let thinkOn = false;
  try { thinkOn = localStorage.getItem(THINK_KEY) === "1"; } catch {}
  try {
    const saved = localStorage.getItem(CURRICULUM_KEY);
    if (saved && [...curriculum.options].some((o) => o.value === saved)) curriculum.value = saved;
  } catch {}
  if (window.UI && window.UI.syncSelect) window.UI.syncSelect(curriculum);

  const iieePickers = document.getElementById("askIiee");
  function syncIiee() {
    if (!iieePickers) return;
    const on = /^iiee$/i.test(curriculum.value);
    iieePickers.hidden = !on;
    if (on && window.IIEE) {
      window.IIEE.mount({
        programme: document.getElementById("iieeProgramme"),
        semester: document.getElementById("iieeSemester"),
        course: document.getElementById("iieeCourse"),
      });
    }
  }
  function iieePayload() {
    if (!/^iiee$/i.test(curriculum.value) || !window.IIEE) return {};
    return window.IIEE.payload();
  }
  syncIiee();

  function paintThink() {
    think.classList.toggle("on", thinkOn);
    think.setAttribute("aria-pressed", String(thinkOn));
    think.title = thinkOn ? "Think mode on - deeper answer" : "Think: deeper, step-by-step answer";
  }
  paintThink();

  think.addEventListener("click", () => {
    thinkOn = !thinkOn;
    try { localStorage.setItem(THINK_KEY, thinkOn ? "1" : "0"); } catch {}
    paintThink();
  });

  curriculum.addEventListener("change", () => {
    try { localStorage.setItem(CURRICULUM_KEY, curriculum.value); } catch {}
    syncIiee();
  });

  function submitAsk(text) {
    const q = String(text == null ? input.value : text).trim();
    if (!q) {
      input.focus();
      return;
    }
    try {
      sessionStorage.setItem("pb_pending_ask", JSON.stringify({
        text: q.slice(0, 1500),
        think: thinkOn,
        curriculum: curriculum.value,
        ...iieePayload(),
        at: Date.now(),
      }));
    } catch {}
    window.location.href = "chat.html";
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitAsk();
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitAsk();
    }
  });

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 180) + "px";
  });

  document.querySelectorAll("[data-ask]").forEach((btn) => {
    btn.addEventListener("click", () => {
      input.value = btn.dataset.ask || "";
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
  });

  if (location.hash === "#ask") {
    setTimeout(() => input.focus(), 400);
  }
})();
