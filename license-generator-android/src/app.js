/* UI generator: mengisi form, menerbitkan token, riwayat, dan backup manual. */
(function () {
  "use strict";
  const gen = window.LicenseGen;
  const $ = (id) => document.getElementById(id);
  const err = (msg) => { $("err").textContent = msg || ""; };

  function localInputValue(date) {
    const d = new Date(date);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function renderHistory() {
    const history = gen.loadHistory();
    const lines = [];
    for (const entry of Object.values(history)) {
      lines.push(`${entry.base}`);
      const epochs = Object.values(entry.epochs || {}).sort((a, b) => a.epoch - b.epoch);
      for (const e of epochs) {
        const issued = (e.issued || []).map((i) => i.tipe).join(",") || "-";
        lines.push(`  #${e.epoch} disetujui ${e.approvedAt} → ${issued}`);
      }
    }
    $("history").textContent = lines.join("\n") || "Belum ada riwayat.";
  }

  function showTokens(parsed, tokens) {
    $("outCard").hidden = false;
    $("outHwid").textContent = parsed.epoch > 1 ? `${parsed.base}#${parsed.epoch}` : parsed.base;
    const box = $("tokens");
    box.textContent = "";
    for (const t of tokens) {
      const wrap = document.createElement("div");
      wrap.className = "token";
      const ta = document.createElement("textarea");
      ta.readOnly = true;
      ta.value = t.token;
      ta.setAttribute("aria-label", `Token ${t.label}`);
      const btn = document.createElement("button");
      btn.textContent = "Copy";
      btn.onclick = async () => {
        await navigator.clipboard.writeText(t.token);
        btn.textContent = "✓";
        setTimeout(() => { btn.textContent = "Copy"; }, 1500);
      };
      wrap.append(ta, btn);
      const title = document.createElement("div");
      title.className = "type";
      title.textContent = `${t.label} · ${t.payload.licenseId}`;
      box.append(title, wrap);
    }
  }

  function issueAll(parsed, atIso) {
    let history = gen.loadHistory();
    history = gen.approve(history, parsed, "all", atIso);
    const tokens = gen.TYPES.map((t) => ({ ...gen.issue(parsed, t.id, atIso), label: t.label }));
    gen.saveHistory(history);
    showTokens(parsed, tokens);
    renderHistory();
  }

  function readForm() {
    const parsed = gen.parseHwid($("hwid").value);
    if (!parsed) throw new Error("HWID harus 16 karakter hex (contoh A1B2-C3D4-E5F6-7890#2)");
    const atIso = gen.isoNoMs($("issuedAt").value ? new Date($("issuedAt").value) : new Date());
    return { parsed, atIso };
  }

  $("approve").onclick = () => {
    err("");
    try {
      const { parsed, atIso } = readForm();
      issueAll(parsed, atIso);
    } catch (e) { err(e.message); }
  };

  $("nextEpoch").onclick = () => {
    err("");
    try {
      const { parsed } = readForm();
      const history = gen.loadHistory();
      const last = Math.max(history[parsed.base]?.lastEpoch || 1, parsed.epoch);
      const next = { ...parsed, epoch: last + 1 };
      $("hwid").value = `${next.base.slice(0, 4)}-${next.base.slice(4, 8)}-${next.base.slice(8, 12)}-${next.base.slice(12, 16)}#${next.epoch}`;
      $("hwidInfo").textContent = `Epoch berikutnya: #${next.epoch}. Tekan "Setujui epoch ini" untuk menerbitkan token.`;
      $("outCard").hidden = true;
    } catch (e) { err(e.message); }
  };

  $("hwid").oninput = () => {
    const parsed = gen.parseHwid($("hwid").value);
    $("hwidInfo").textContent = parsed ? `Epoch #${parsed.epoch}` : "";
  };

  $("export").onclick = () => {
    const blob = new Blob([JSON.stringify(gen.loadHistory(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `denpos-license-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  $("import").onclick = () => $("importFile").click();
  $("importFile").onchange = async (e) => {
    err("");
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const incoming = JSON.parse(await file.text());
      if (!incoming || typeof incoming !== "object") throw new Error("File riwayat tidak valid");
      // Gabung tanpa menurunkan epoch yang sudah tercatat.
      const history = gen.loadHistory();
      for (const [base, entry] of Object.entries(incoming)) {
        if (!entry || typeof entry !== "object" || !/^[0-9A-F]{16}$/.test(base)) continue;
        const prev = history[base] || { base, epochs: {}, lastEpoch: 1 };
        prev.lastEpoch = Math.max(prev.lastEpoch || 1, Number(entry.lastEpoch) || 1);
        for (const [epoch, item] of Object.entries(entry.epochs || {})) {
          if (!prev.epochs[epoch]) prev.epochs[epoch] = item;
        }
        history[base] = prev;
      }
      gen.saveHistory(history);
      renderHistory();
    } catch (err2) { err(err2.message); }
    e.target.value = "";
  };

  $("issuedAt").value = localInputValue(Date.now());
  renderHistory();
})();
