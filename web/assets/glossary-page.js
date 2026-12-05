
(function () {
  "use strict";
  var terms = window.GLOSSARY_TERMS || [];
  var list = document.getElementById("list");
  var qEl = document.getElementById("q");
  var chipsEl = document.getElementById("gChips");
  var countEl = document.getElementById("gCount");
  var emptyEl = document.getElementById("empty");
  if (!list) return;

  var ORDER = ["Biology", "Physics", "Chemistry", "Mathematics", "Computer Science"];
  var state = { q: "", subject: "all" };
  var counts = {};
  ORDER.forEach(function (s) { counts[s] = 0; });
  terms.forEach(function (t) {
    if (!counts[t[3]]) counts[t[3]] = 0;
    counts[t[3]]++;
  });

  var statEl = document.getElementById("gStat");
  if (statEl) {
    statEl.textContent = terms.length + " terms across five subjects, with the Urdu word students actually use in class.";
  }

  function makeChip(label, count, id) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "g-chip" + (state.subject === id ? " on" : "");
    b.innerHTML = label + " <b>" + count + "</b>";
    b.onclick = function () {
      state.subject = id;
      Array.prototype.forEach.call(chipsEl.children, function (c) { c.classList.remove("on"); });
      b.classList.add("on");
      render();
    };
    return b;
  }

  chipsEl.appendChild(makeChip("All", terms.length, "all"));
  ORDER.forEach(function (s) { chipsEl.appendChild(makeChip(s, counts[s] || 0, s)); });

  function render() {
    var q = state.q.toLowerCase();
    list.innerHTML = "";
    var frag = document.createDocumentFragment();
    var shown = 0;

    ORDER.forEach(function (subject) {
      if (state.subject !== "all" && state.subject !== subject) return;

      var items = terms.filter(function (t) {
        if (t[3] !== subject) return false;
        if (!q) return true;
        return (t[0] + " " + t[1] + " " + t[2] + " " + t[3]).toLowerCase().indexOf(q) !== -1;
      });
      if (!items.length) return;

      items.sort(function (a, b) { return a[0].localeCompare(b[0]); });

      var group = document.createElement("section");
      group.className = "g-group";

      var head = document.createElement("div");
      head.className = "g-group-head";

      var h2 = document.createElement("h2");
      h2.textContent = subject;

      var badge = document.createElement("span");
      badge.className = "g-badge";
      badge.textContent = items.length + (items.length === 1 ? " term" : " terms");

      head.appendChild(h2);
      head.appendChild(badge);
      group.appendChild(head);

      var grid = document.createElement("div");
      grid.className = "g-items";

      items.forEach(function (t) {
        var item = document.createElement("article");
        item.className = "g-item";

        var top = document.createElement("div");
        top.className = "g-top";

        var h3 = document.createElement("h3");
        h3.textContent = t[0];

        var ur = document.createElement("span");
        ur.className = "ur";
        ur.dir = "rtl";
        ur.lang = "ur";
        ur.textContent = t[1];

        top.appendChild(h3);
        top.appendChild(ur);

        var p = document.createElement("p");
        p.textContent = t[2];

        var tag = document.createElement("span");
        tag.className = "g-sub";
        tag.textContent = t[3];

        item.appendChild(top);
        item.appendChild(p);
        item.appendChild(tag);
        grid.appendChild(item);
        shown++;
      });

      group.appendChild(grid);
      frag.appendChild(group);
    });

    list.appendChild(frag);
    emptyEl.hidden = shown !== 0;
    countEl.textContent = q || state.subject !== "all"
      ? shown + " of " + terms.length + " terms"
      : terms.length + " terms";
  }

  var timer = null;
  qEl.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      state.q = qEl.value.trim();
      render();
    }, 140);
  });

  var printBtn = document.getElementById("gPrint");
  if (printBtn) printBtn.onclick = function () { window.print(); };

  render();
})();
