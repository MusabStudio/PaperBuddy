
(function () {
  "use strict";
  var blocks = window.FORMULA_BLOCKS || [];
  var grid = document.getElementById("grid");
  var countEl = document.getElementById("fCount");
  var emptyEl = document.getElementById("fEmpty");
  var chipsEl = document.getElementById("fChips");
  var searchEl = document.getElementById("fSearch");
  var statEl = document.getElementById("fStat");
  if (!grid) return;

  var total = 0;
  blocks.forEach(function (b) {
    b._n = 0;
    b.topics.forEach(function (t) { b._n += t.rows.length; });
    total += b._n;
  });
  var topics = blocks.reduce(function (n, b) { return n + b.topics.length; }, 0);
  if (statEl) {
    statEl.textContent = total + " formulas across " + topics +
      " topics for ZUEB, BIEK and Sindh board students. Typeset with KaTeX, the same engine as PaperBuddy AI.";
  }

  var state = { q: "", subject: "all" };
  var mathCache = new Map();

  function mathEl(tex) {
    var span = document.createElement("span");
    span.className = "f-math";
    if (window.katex) {
      var html = mathCache.get(tex);
      if (html === undefined) {
        try {
          html = window.katex.renderToString(tex, {
            throwOnError: false,
            displayMode: false,
            strict: "ignore",
            trust: false
          });
        } catch (e) {
          html = "";
        }
        mathCache.set(tex, html);
      }
      if (html) {
        span.innerHTML = html;
        return span;
      }
    }
    span.textContent = tex;
    return span;
  }

  function matches(row, topic, block, q) {
    if (!q) return true;
    var hay = (row[0] + " " + row[1] + " " + (row[2] || "") + " " + topic + " " + block.name).toLowerCase();
    return hay.indexOf(q) !== -1;
  }

  function buildRow(row, topic, block) {
    var el = document.createElement("div");
    el.className = "f-row";

    var label = document.createElement("span");
    label.className = "f-label";
    label.textContent = row[0];

    el.appendChild(label);
    el.appendChild(mathEl(row[1]));

    if (row[2]) {
      var note = document.createElement("span");
      note.className = "f-note";
      note.textContent = row[2];
      el.appendChild(note);
    }
    return el;
  }

  function render() {
    var q = state.q.toLowerCase();
    grid.innerHTML = "";
    var frag = document.createDocumentFragment();
    var shown = 0;

    blocks.forEach(function (block) {
      if (state.subject !== "all" && block.id !== state.subject) return;

      var visibleTopics = [];
      block.topics.forEach(function (topic) {
        var rows = topic.rows.filter(function (row) { return matches(row, topic.name, block, q); });
        if (rows.length) visibleTopics.push({ topic: topic, rows: rows });
      });
      if (!visibleTopics.length) return;

      var section = document.createElement("section");
      section.className = "f-subject";

      var head = document.createElement("div");
      head.className = "f-subject-head";

      var emoji = document.createElement("span");
      emoji.className = "f-emoji";
      emoji.textContent = block.emoji || "•";

      var h2 = document.createElement("h2");
      h2.textContent = block.name;

      var badge = document.createElement("span");
      badge.className = "f-badge";
      var n = visibleTopics.reduce(function (a, t) { return a + t.rows.length; }, 0);
      badge.textContent = n + (n === 1 ? " formula" : " formulas");

      head.appendChild(emoji);
      head.appendChild(h2);
      head.appendChild(badge);
      section.appendChild(head);

      if (block.blurb) {
        var blurb = document.createElement("p");
        blurb.className = "f-blurb";
        blurb.textContent = block.blurb;
        section.appendChild(blurb);
      }

      var topicGrid = document.createElement("div");
      topicGrid.className = "f-topics";

      visibleTopics.forEach(function (item) {
        var card = document.createElement("div");
        card.className = "f-card";

        var h3 = document.createElement("h3");
        h3.textContent = item.topic.name;
        card.appendChild(h3);

        item.rows.forEach(function (row) {
          card.appendChild(buildRow(row, item.topic.name, block));
          shown++;
        });

        topicGrid.appendChild(card);
      });

      section.appendChild(topicGrid);
      frag.appendChild(section);
    });

    grid.appendChild(frag);
    emptyEl.hidden = shown !== 0;
    countEl.textContent = q || state.subject !== "all"
      ? shown + " of " + total + " formulas"
      : total + " formulas";
  }

  function makeChip(label, count, id) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "f-chip" + (state.subject === id ? " on" : "");
    b.innerHTML = label + " <b>" + count + "</b>";
    b.onclick = function () {
      state.subject = id;
      Array.prototype.forEach.call(chipsEl.children, function (c) { c.classList.remove("on"); });
      b.classList.add("on");
      render();
    };
    return b;
  }

  chipsEl.appendChild(makeChip("All", total, "all"));
  blocks.forEach(function (b) { chipsEl.appendChild(makeChip(b.name, b._n, b.id)); });

  var timer = null;
  searchEl.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      state.q = searchEl.value.trim();
      render();
    }, 140);
  });

  var printBtn = document.getElementById("fPrint");
  if (printBtn) printBtn.onclick = function () { window.print(); };

  render();
})();
