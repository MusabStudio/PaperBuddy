/* IIEE (NED) mode controller.
   Loads the official course scheme once, keeps programme / semester / course
   in localStorage, and keeps the three pickers in sync on the home and chat
   pages. Exposed as window.IIEE for studify-home.js and chat2.js. */
(function () {
  const SCHEME_URL = "/api/iiee/scheme";
  const CACHE_KEY = "pb_iiee_scheme_v1";
  const KEYS = {
    programme: "pb_iiee_programme",
    semester: "pb_iiee_semester",
    course: "pb_iiee_course",
  };

  function clean(v) { return String(v == null ? "" : v).trim(); }
  function readSemester(v) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n >= 1 && n <= 8 ? n : 1;
  }
  function readStored() {
    let programme = "IE";
    let semester = 1;
    let course = "";
    try {
      const p = clean(localStorage.getItem(KEYS.programme)).toUpperCase();
      if (p === "IE" || p === "CSE") programme = p;
      semester = readSemester(localStorage.getItem(KEYS.semester));
      course = clean(localStorage.getItem(KEYS.course)).toUpperCase();
    } catch {}
    return { programme, semester, course };
  }

  let state = readStored();
  let scheme = null;
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (cached && cached.programmes) scheme = cached;
  } catch {}
  let fetching = null;
  let loadedAt = 0;
  let controls = null;
  let bound = false;

  function save() {
    try {
      localStorage.setItem(KEYS.programme, state.programme);
      localStorage.setItem(KEYS.semester, String(state.semester));
      localStorage.setItem(KEYS.course, state.course);
    } catch {}
  }

  function programme() { return scheme && scheme.programmes ? scheme.programmes[state.programme] || null : null; }
  function semester() {
    const p = programme();
    return p && p.semesters ? p.semesters[state.semester] || null : null;
  }
  function courses() {
    const s = semester();
    return s && Array.isArray(s.courses) ? s.courses : [];
  }
  function courseInfo() {
    return courses().find((c) => c.code === state.course) || null;
  }
  function ensure() {
    if (!scheme || !scheme.programmes) return;
    if (!scheme.programmes[state.programme]) state.programme = "IE";
    if (!semester()) state.semester = 1;
    if (!courseInfo()) state.course = courses()[0] ? courses()[0].code : "";
  }

  function credits(c) {
    if (c.note === "non-credit") return "NC";
    if (!c.theory && !c.lab) return "NC";
    return c.theory + "+" + c.lab;
  }
  function courseLabel(c) {
    return c.code + " · " + c.title + " (" + credits(c) + ")";
  }
  function semesterLabel(n, s) {
    return "Sem " + n + " · " + s.label.replace(/^Year /, "Y");
  }

  function fill(select, options, value) {
    if (!select) return;
    select.textContent = "";
    for (const [v, label] of options) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = label;
      select.appendChild(o);
    }
    if (value && options.some(([v]) => v === value)) select.value = value;
    if (window.UI && window.UI.refreshSelect) window.UI.refreshSelect(select);
    else if (window.UI && window.UI.syncSelect) window.UI.syncSelect(select);
  }

  function render() {
    if (!scheme || !controls) return;
    ensure();
    const pOpts = Object.keys(scheme.programmes).map((id) => [id, scheme.programmes[id].short]);
    fill(controls.programme, pOpts, state.programme);

    const p = programme();
    const semesters = p ? p.semesters : {};
    const sOpts = Object.keys(semesters).map((n) => [n, semesterLabel(n, semesters[n])]);
    fill(controls.semester, sOpts, String(state.semester));

    fill(controls.course, courses().map((c) => [c.code, courseLabel(c)]), state.course);

    if (typeof controls.onChange === "function") {
      controls.onChange({
        programme: state.programme,
        semester: state.semester,
        course: state.course,
        courseInfo: courseInfo(),
      });
    }
  }

  function bind() {
    if (bound || !controls) return;
    bound = true;
    if (controls.programme) {
      controls.programme.addEventListener("change", () => {
        state.programme = controls.programme.value === "CSE" ? "CSE" : "IE";
        state.course = "";
        ensure();
        save();
        render();
      });
    }
    if (controls.semester) {
      controls.semester.addEventListener("change", () => {
        state.semester = readSemester(controls.semester.value);
        state.course = "";
        ensure();
        save();
        render();
      });
    }
    if (controls.course) {
      controls.course.addEventListener("change", () => {
        state.course = clean(controls.course.value).toUpperCase();
        save();
        render();
      });
    }
  }

  function fetchScheme() {
    if (fetching) return fetching;
    fetching = fetch(SCHEME_URL, { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.programmes) {
          scheme = data;
          loadedAt = Date.now();
          try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch {}
          render();
        }
        return scheme;
      })
      .catch(() => scheme)
      .finally(() => { fetching = null; });
    return fetching;
  }

  function mount(opts) {
    controls = opts || null;
    if (!controls) return;
    bind();
    if (scheme) render();
    if (!scheme || Date.now() - loadedAt > 10 * 60 * 1000) fetchScheme();
  }

  function apply(data) {
    if (!data) return;
    const p = clean(data.programme).toUpperCase();
    if (p === "IE" || p === "CSE") state.programme = p;
    if (data.semester) state.semester = readSemester(data.semester);
    const c = clean(data.course).toUpperCase();
    if (c) state.course = c;
    ensure();
    save();
    if (scheme) render();
  }

  function payload() {
    if (!state.course) return {};
    return { programme: state.programme, semester: state.semester, course: state.course };
  }

  window.IIEE = {
    mount,
    apply,
    payload,
    courseInfo,
    programmeName: () => (programme() ? programme().short : ""),
    getState: () => ({ programme: state.programme, semester: state.semester, course: state.course }),
    isLoaded: () => !!scheme,
  };
})();
