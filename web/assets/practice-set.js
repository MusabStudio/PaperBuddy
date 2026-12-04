(function () {
  const { el, api } = window.UI;
  const q = new URLSearchParams(location.search);
  const file = q.get("file") || "";
  const subject = q.get("subject") || "Practice";
  const letters = ["A", "B", "C", "D"];
  let checked = 0;
  let isGuest = true;
  let results = [];
  let setData = null;

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  function bump() {
    checked++;
    $("chip").textContent = (isGuest ? "Guest mode · " : "") + checked + " checked";
  }

  function result(node, r) {
    node.className = "result show " + (r.max && r.score / r.max >= 0.7 ? "good" : r.max && r.score / r.max >= 0.4 ? "mid" : "low");
    let html = `<div><span class="score">${r.score} / ${r.max}</span></div>`;
    if (r.feedback) html += `<div style="margin-top:4px">${esc(r.feedback)}</div>`;
    if (r.missing && r.missing.length) {
      html += `<div style="margin-top:6px;font-weight:600">Try to add:</div><ul>` +
        r.missing.map((m) => `<li>${esc(m)}</li>`).join("") + "</ul>";
    }
    node.innerHTML = html;
  }

  async function explainMistake(box, resNode, item, oi) {
    const why = el("button", "btn btn-small", "🤔 Why?");
    why.type = "button";
    why.onclick = async () => {
      why.disabled = true;
      resNode.className = "result show mid";
      resNode.textContent = "Thinking…";
      try {
        const r = await api("/explain", {
          method: "POST",
          body: JSON.stringify({
            subject: (setData && setData.subject) || subject,
            question: item.q,
            chosen: item.o[oi],
            correct: item.o[item.a],
          }),
        });
        resNode.className = "result show mid";
        resNode.textContent = r.explanation || "No explanation available.";
      } catch (e) {
        resNode.className = "result show low";
        resNode.textContent = e.message || "Could not explain right now.";
      }
    };
    resNode.after(why);
  }

  function render(data) {
    setData = data;
    const rtl = !!data.rtl;
    $("title").textContent = data.subject || subject;
    $("crumb").textContent = (data.group ? data.group + " · " : "") + "Part " + (data.part || "") + " · Practice set";
    const host = $("questions");
    host.innerHTML = "";

    (data.sections || []).forEach((sec) => {
      const head = el("div", "panel");
      head.style.marginBottom = "12px";
      head.innerHTML = `<h3>Section ${sec.name} — ${esc(sec.title || "")}</h3>
        <p class="section-sub">${sec.items.length} questions · ${sec.marks} mark${sec.marks > 1 ? "s" : ""} each</p>`;
      host.appendChild(head);

      sec.items.forEach((item, i) => {
        const box = el("div", "qbox");
        const id = sec.name + i;
        box.innerHTML = `<div class="qhead"><div class="qnum">${i + 1}</div>
          <div class="qtext"${rtl ? ' dir="rtl"' : ""}>${esc(item.q)}</div>
          <div class="marks">${sec.marks} mark${sec.marks > 1 ? "s" : ""}</div></div>`;

        if (sec.type === "mcq") {
          const opts = el("div", "opts");
          item.o.forEach((text, oi) => {
            const b = el("button", "opt", `<span class="key">${letters[oi] || "?"}</span><span>${esc(text)}</span>`);
            b.type = "button";
            if (rtl) b.setAttribute("dir", "rtl");
            b.onclick = () => {
              if (box.dataset.done) return;
              box.dataset.done = "1";
              const ok = oi === item.a;
              b.classList.add(ok ? "correct" : "wrong");
              if (!ok) opts.children[item.a]?.classList.add("correct");
              const r = el("div", "result");
              result(r, { score: ok ? 1 : 0, max: 1, feedback: ok ? "Correct." : "Correct option is " + letters[item.a] + "." });
              box.appendChild(r);
              if (!ok) explainMistake(box, r, item, oi);
              results.push({ q: item.q, score: ok ? 1 : 0, max: 1 });
              bump();
            };
            opts.appendChild(b);
          });
          box.appendChild(opts);
        } else {
          box.insertAdjacentHTML("beforeend",
            `<textarea class="answer" ${rtl ? 'dir="rtl"' : ""} placeholder="Write your answer…"></textarea>
             <div class="meter"><span>Ctrl + Enter to check</span></div>
             <button class="btn btn-small btn-gold chk" type="button">✅ Check answer</button>
             <div class="result"></div>`);
          const ta = box.querySelector("textarea");
          const out = box.querySelector(".result");
          const run = async () => {
            if (!ta.value.trim()) { ta.focus(); return; }
            out.className = "result show mid";
            out.textContent = "Checking…";
            try {
              const r = await api("/grade-generic", {
                method: "POST",
                body: JSON.stringify({ subject, question: item.q, ref: item.ref, marks: sec.marks, answer: ta.value }),
              });
              if (r.wall && window.UI.wallBreak) window.UI.wallBreak();
              result(out, r);
              results.push({ q: item.q, score: r.score, max: r.max });
              bump();
            } catch (e) {
              out.className = "result show low";
              out.textContent = e.message || "Could not check this answer.";
              if (e.status === 429) {
                window.UI.gateModal("Sign in to keep going", "You have used today's free checks. An account is free and unlimited.");
              }
            }
          };
          box.querySelector(".chk").onclick = run;
          ta.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
        }
        host.appendChild(box);
      });
    });
    const finish = document.createElement("div");
    finish.style.cssText = "text-align:center;margin:22px 0 10px";
    finish.innerHTML = '<button class="btn btn-gold shine" type="button">🏁 Finish and see my score</button>';
    finish.querySelector("button").onclick = showSummary;
    host.appendChild(finish);

    window.Premium && window.Premium.pointerFx();
  }

  function showSummary() {
    const score = results.reduce((n, r) => n + r.score, 0);
    const total = results.reduce((n, r) => n + r.max, 0);
    const pct = total ? Math.round((score / total) * 100) : 0;
    const weak = results.filter((r) => r.max && r.score / r.max < 0.5);
    const subjectName = (setData && setData.subject) || subject;

    const revise = weak.length
      ? "Revise: " + weak.slice(0, 3).map((r) => r.q.length > 70 ? r.q.slice(0, 67) + "…" : r.q).join(" · ")
      : "Nothing weak stood out — move to a harder set.";

    const summary = `PaperBuddy — ${subjectName}
Score: ${score}/${total} (${pct}%)
${revise}`;

    const old = document.getElementById("score-summary");
    if (old) old.remove();

    const box = document.createElement("div");
    box.id = "score-summary";
    box.className = "panel";
    box.style.marginBottom = "16px";
    box.innerHTML = `
      <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
        <div style="text-align:center;min-width:110px">
          <div style="font-family:'Baloo 2',sans-serif;font-size:34px;color:var(--navy);line-height:1">${pct}%</div>
          <div class="section-sub" style="font-size:12px">${score} / ${total} marks</div>
        </div>
        <div style="flex:1;min-width:200px">
          <h3 style="margin:0 0 4px">Your result</h3>
          <p class="section-sub" style="margin:0 0 8px">${revise}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-small" type="button" id="share-result">🔗 Share result</button>
            ${isGuest ? '<button class="btn btn-small btn-gold" type="button" id="save-prompt">💾 Save this score</button>' : ""}
          </div>
        </div>
      </div>`;

    const host = document.getElementById("questions");
    host.insertBefore(box, host.firstChild);
    box.scrollIntoView({ behavior: "smooth", block: "start" });

    box.querySelector("#share-result").onclick = async () => {
      try {
        await navigator.clipboard.writeText(summary);
        window.UI.toast("Result copied");
      } catch {
        window.UI.toast("Could not copy");
      }
    };

    if (isGuest) {
      box.querySelector("#save-prompt").onclick = () =>
        window.UI.gateModal("Save your score", "Create a free account and this result is stored on your profile, with badges.");
    }
  }

  (async () => {
    try {
      const me = await api("/me");
      isGuest = !me.user;
      const chip = $("chip");
      if (isGuest && chip) chip.textContent = "Guest mode · 0 checked";
    } catch (e) {
      if (e.status === 429) {
        window.UI.lockPanel($("questions"), "Daily guest limit reached", "Create a free account to keep practising and save your score.");
        return;
      }
    }

    if (!file) {
      window.UI.lockPanel($("questions"), "No set selected", "Open a practice set from the library.");
      return;
    }

    try {
      const res = await fetch(file, { credentials: "same-origin" });
      if (!res.ok) throw new Error("Could not load this set.");
      render(await res.json());
    } catch (e) {
      window.UI.lockPanel($("questions"), "Set unavailable", e.message || "Try another set.");
    }
  })();
})();
