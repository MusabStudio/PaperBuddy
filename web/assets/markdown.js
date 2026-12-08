/* Shared PaperBuddy markdown + KaTeX renderer.
   Used by the chat page and public shared-chat page. */
(function () {
  "use strict";

  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  const texCache = new Map();
  const TEX_CACHE_MAX = 500;

  function texHTML(tex, display) {
    if (!window.katex || !window.katex.renderToString) return "";
    const key = (display ? "D:" : "I:") + tex;
    if (texCache.has(key)) return texCache.get(key);
    let html = "";
    try {
      html = window.katex.renderToString(tex, {
        displayMode: !!display,
        throwOnError: false,
        strict: false,
      });
    } catch {
      html = "";
    }
    texCache.set(key, html);
    if (texCache.size > TEX_CACHE_MAX) {
      const oldest = texCache.keys().next().value;
      texCache.delete(oldest);
    }
    return html;
  }

  // While a token stream is still arriving, hide trailing incomplete
  // constructs instead of flashing raw \[, \(, $$, ** or ``` on screen.
  function trimStreaming(text) {
    let s = String(text || "");
    if (!s) return s;

    const fence = (s.match(/```/g) || []).length;
    if (fence % 2) {
      const i = s.lastIndexOf("```");
      if (i >= 0) s = s.slice(0, i);
    }

    const display = (s.match(/\$\$/g) || []).length;
    if (display % 2) {
      const i = s.lastIndexOf("$$");
      if (i >= 0) s = s.slice(0, i);
    }

    const bracketOpen = (s.match(/\\\[/g) || []).length;
    const bracketClose = (s.match(/\\\]/g) || []).length;
    if (bracketOpen > bracketClose) {
      const i = s.lastIndexOf("\\[");
      if (i >= 0) s = s.slice(0, i);
    }

    const parenOpen = (s.match(/\\\(/g) || []).length;
    const parenClose = (s.match(/\\\)/g) || []).length;
    if (parenOpen > parenClose) {
      const i = s.lastIndexOf("\\(");
      if (i >= 0) s = s.slice(0, i);
    }

    const bold = (s.match(/\*\*/g) || []).length;
    if (bold % 2) {
      const i = s.lastIndexOf("**");
      if (i >= 0) s = s.slice(0, i);
    }

    return s;
  }

  function render(text, options) {
    if (options && options.streaming) text = trimStreaming(text);
    const math = [];
    const code = [];
    let s = String(text == null ? "" : text);

    // Protect code and maths before markdown/newline conversion. Without this,
    // multi-line display maths is split by <br> and KaTeX cannot render it.
    s = s.replace(/```(\w*)\n([\s\S]*?)```/g, (m, lang, body) => {
      const i = code.length;
      code.push(body.trim());
      return "\u0000C" + i + "\u0000";
    });
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, tex) => {
      const i = math.length;
      math.push({ tex: tex.trim(), display: true });
      return "\u0000M" + i + "\u0000";
    });
    s = s.replace(/\\\[([\s\S]+?)\\\]/g, (m, tex) => {
      const i = math.length;
      math.push({ tex: tex.trim(), display: true });
      return "\u0000M" + i + "\u0000";
    });
    s = s.replace(/\\\(([\s\S]+?)\\\)/g, (m, tex) => {
      const i = math.length;
      math.push({ tex: tex.trim(), display: false });
      return "\u0000M" + i + "\u0000";
    });
    s = s.replace(/(^|[^$])\$([^$\n]+?)\$(?!\$)/g, (m, lead, tex) => {
      const i = math.length;
      math.push({ tex: tex.trim(), display: false });
      return lead + "\u0000M" + i + "\u0000";
    });

    s = esc(s);
    // headings
    s = s.replace(/^#{1,6}\s*(.+)$/gm, "<strong>$1</strong>");
    // bold / italic
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    // inline code
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    // simple tables
    s = s.replace(/(^\|.+\|\s*\n\|[-: |]+\|\s*\n(?:\|.*\|\s*\n?)+)/gm, (block) => {
      const rows = block.trim().split("\n").filter(Boolean);
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      let html = "<table><thead><tr>" + cells(rows[0]).map((c) => `<th>${c}</th>`).join("") + "</tr></thead><tbody>";
      rows.slice(2).forEach((r) => { html += "<tr>" + cells(r).map((c) => `<td>${c}</td>`).join("") + "</tr>"; });
      return html + "</tbody></table>";
    });
    // lists
    s = s.replace(/(?:^|\n)[ \t]*[-*+]\s+(.+)/g, (m, item) => "\n\u2022 " + item);
    s = s.replace(/\n/g, "<br>");
    s = s.replace(/\u0000C(\d+)\u0000/g, (m, i) => `<pre><code>${esc(code[+i])}</code></pre>`);
    s = s.replace(/\u0000M(\d+)\u0000/g, (m, i) => {
      const item = math[+i];
      const html = texHTML(item.tex, item.display);
      return html || esc(item.display ? "\\[" + item.tex + "\\]" : "\\(" + item.tex + "\\)");
    });
    return s;
  }

  window.PBMarkdown = { render, trimStreaming };
})();
