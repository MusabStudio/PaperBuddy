(function () {
  const $ = (id) => document.getElementById(id);
  const set = (id, value) => {
    const el = $(id);
    if (el) el.textContent = value;
  };
  const isPaper = (item) => ["pdf", "docx"].includes(item.ext);

  async function stats() {
    const load = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [zueb, biek, api] = await Promise.all([
      load("/files/all/manifest.json"),
      load("/files/biek/manifest.json"),
      load("/api/papers"),
    ]);

    const zp = (zueb && zueb.items ? zueb.items : []).filter(isPaper);
    const bp = (biek && biek.items ? biek.items : []).filter(isPaper);
    const subjects = new Set();
    zp.forEach((i) => subjects.add("z:" + i.subjectLabel));
    bp.forEach((i) => subjects.add("b:" + i.subjectLabel));
    const practiceSets =
      (biek && biek.items ? biek.items : []).filter((i) => i.type === "practice").length +
      (api && api.papers ? api.papers.length : 0);

    if (zp.length + bp.length) set("about-papers", zp.length + bp.length);
    if (subjects.size) set("about-subjects", subjects.size);
    if (practiceSets) set("about-practice", practiceSets);
  }

  stats();
})();
