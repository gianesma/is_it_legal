// Offline prototype only; no requests, timers pretending to scan, or API integrations.
const form = document.querySelector("form");
const statusArea = document.getElementById("scan-status");
const reportArea = document.getElementById("prototype-report");
const urlInput = document.getElementById("website-url");
const countryInput = document.getElementById("legal-country");
const submit = form.querySelector("button[type=submit]");
const marketRoot = form.querySelector("input[type=checkbox]").closest("label").parentElement;
const worldwide = marketRoot.querySelector("input[type=checkbox]");
const marketButton = marketRoot.querySelector("button");
const selected = new Set();
let busy = false;
let panel;
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
  );
const clear = document.createElement("button");
clear.type = "button";
clear.textContent = "svuota";
clear.className =
  "ml-2 min-h-11 rounded-lg px-2 text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-800";
clear.hidden = true;
marketButton.after(clear);
function validate() {
  submit.disabled =
    busy ||
    !urlInput.value.trim() ||
    !countryInput.value ||
    (!worldwide.checked && selected.size === 0);
  submit.setAttribute("aria-busy", String(busy));
  submit.textContent = busy ? "Scansione in corso…" : "Avvia scansione";
  marketButton.disabled = worldwide.checked;
  marketButton.textContent = worldwide.checked
    ? "Mercati: worldwide"
    : selected.size
      ? `Mercati selezionati: ${selected.size}`
      : "Scegli i mercati di destinazione";
  clear.hidden = worldwide.checked || selected.size === 0;
}
function renderCountries(query = "") {
  const list = panel.querySelector("ul");
  const filtered = SD_DATA.countries.filter((c) =>
    `${c.name} ${c.code}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  list.innerHTML =
    filtered
      .map(
        (c) =>
          `<li><label class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm text-zinc-800"><input type="checkbox" value="${c.code}" ${selected.has(c.code) ? "checked" : ""} class="h-4 w-4 shrink-0 accent-indigo-600">${esc(c.name)} (${c.code})</label></li>`,
      )
      .join("") ||
    '<li class="px-1 py-2 text-xs text-zinc-500">Nessun paese corrisponde alla ricerca.</li>';
  list.querySelectorAll("input").forEach((input) =>
    input.addEventListener("change", () => {
      input.checked ? selected.add(input.value) : selected.delete(input.value);
      validate();
    }),
  );
}
marketButton.addEventListener("click", () => {
  if (panel) {
    panel.remove();
    panel = null;
    marketButton.setAttribute("aria-expanded", "false");
    return;
  }
  panel = document.createElement("div");
  panel.className =
    "mt-2 max-h-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-3 shadow-sm";
  panel.innerHTML =
    '<input type="search" aria-label="Cerca un paese" placeholder="Cerca un paese…" class="mb-2 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"><ul class="space-y-0.5"></ul>';
  marketButton.parentElement.append(panel);
  marketButton.setAttribute("aria-expanded", "true");
  renderCountries();
  panel
    .querySelector("input[type=search]")
    .addEventListener("input", (event) => renderCountries(event.target.value));
});
clear.addEventListener("click", () => {
  selected.clear();
  if (panel) renderCountries(panel.querySelector("input[type=search]").value);
  validate();
});
worldwide.addEventListener("change", () => {
  if (worldwide.checked) {
    selected.clear();
    panel?.remove();
    panel = null;
    marketButton.setAttribute("aria-expanded", "false");
  }
  validate();
});
urlInput.addEventListener("input", validate);
countryInput.addEventListener("change", validate);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!submit.disabled) {
    document.getElementById("preview-state").value = "queued";
    setState("queued");
  }
});
const phases = [
  "In attesa di elaborazione",
  "Verifica della destinazione",
  "Raccolta delle osservazioni",
  "Valutazione dei controlli",
  "Finalizzazione del report",
];
const phaseKeys = [
  "queued",
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
];
const notices = {
  disabled: "Le scansioni non sono ancora disponibili su questa istanza.",
  unavailable: "Servizio temporaneamente non disponibile. Riprova più tardi.",
  timeout:
    "La verifica richiede più tempo del previsto ed è stata interrotta qui. Lo stato della scansione non è andato perso.",
  not_found: "La scansione richiesta non è più disponibile.",
};
function setState(state) {
  reportArea.innerHTML = "";
  statusArea.innerHTML = "";
  busy = state === "submitting" || phaseKeys.includes(state);
  validate();
  if (state === "submitting")
    statusArea.innerHTML =
      '<div class="flex items-center justify-center gap-3 py-2"><span class="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700"><span aria-hidden="true" class="h-2 w-2 rounded-full bg-indigo-600 animate-pulse"></span>Invio della richiesta…</span></div>';
  if (phaseKeys.includes(state)) {
    const current = phaseKeys.indexOf(state);
    statusArea.innerHTML = `<div class="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"><div class="flex flex-wrap items-center justify-between gap-3"><p class="font-semibold">${state === "queued" ? "In coda" : "In corso"} — ${phases[current]}</p><span class="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">${phases[current]}</span></div><div aria-hidden="true" class="mt-4 h-1.5 overflow-hidden rounded-full bg-zinc-100"><span class="block h-full rounded-full bg-indigo-600" style="width:${(current + 1) * 20}%"></span></div><ol class="mt-3 flex flex-wrap gap-2">${phases.map((phase, i) => `<li class="rounded-full px-3 py-1 text-xs ${i === current ? "bg-indigo-600 font-medium text-white" : i < current ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-400"}">${phase}</li>`).join("")}</ol></div>`;
  }
  if (notices[state]) {
    const error = state === "unavailable" || state === "not_found";
    statusArea.innerHTML = `<div role="${error ? "alert" : "status"}" class="mt-1 rounded-xl px-4 py-3 ${error ? "bg-red-50" : "bg-blue-50"}"><div class="text-sm leading-relaxed text-zinc-700"><p>${notices[state]}</p>${state === "timeout" || state === "unavailable" ? '<button type="button" id="preview-retry" class="mt-2 inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-100">Aggiorna stato</button>' : ""}</div></div>`;
    document.getElementById("preview-retry")?.addEventListener("click", () => {
      document.getElementById("preview-state").value = "queued";
      setState("queued");
    });
  }
  if (state === "failed")
    reportArea.innerHTML =
      '<div class="no-print pb-12"><div role="alert" class="rounded-xl px-4 py-3 bg-red-50"><p class="text-sm font-semibold text-red-800">Risultato: Non completata</p><div class="text-sm leading-relaxed text-zinc-700"><p>La scansione non ha prodotto un report consultabile.</p><button type="button" data-reset class="mt-3 inline-flex min-h-11 items-center rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold">Nuova scansione</button></div></div></div>';
  if (state === "partial" || state === "completed") {
    reportArea.innerHTML = SD_DATA.report;
    if (state === "completed") {
      reportArea.querySelector(".border-amber-200")?.remove();
      const summary = reportArea.querySelector("[data-print-surface]");
      summary.innerHTML = summary.innerHTML.replace("Completata con limitazioni", "Completata");
    }
    setupReport();
  }
  reportArea.querySelectorAll("[data-reset]").forEach((b) => b.addEventListener("click", reset));
  if (state === "partial" || state === "completed" || state === "failed")
    reportArea.scrollIntoView({ block: "start" });
}
function reset() {
  document.getElementById("preview-state").value = "idle";
  setState("idle");
  document.getElementById("scansione").scrollIntoView();
}
function setupReport() {
  reportArea.querySelectorAll("button").forEach((button) => {
    const label = button.textContent.trim();
    if (label === "Nuova scansione") button.addEventListener("click", reset);
    if (label === "Stampa") button.addEventListener("click", () => window.print());
    if (label === "Scarica report (JSON)")
      button.addEventListener("click", () => {
        const resource = structuredClone(SD_DATA.resource);
        if (document.getElementById("preview-state").value === "completed") {
          resource.status = "completed";
          resource.report.job.status = "completed";
        }
        const blob = new Blob([JSON.stringify(resource, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "site-compliance-report-preview.json";
        anchor.click();
        URL.revokeObjectURL(url);
      });
  });
  const filterLabels = [
    "Tutti",
    "Possibili criticità",
    "Tecnici",
    "Revisione manuale",
    "Inconclusivi",
    "Senza segnali statici",
    "Senza rilievi",
    "Non applicabili",
  ];
  const outcomes = [
    "",
    "Possibile aspetto di attenzione",
    "Controllo non riuscito",
    "Richiede verifica umana",
    "Esito non determinato",
    "Nessun segnale statico osservato",
    "Nessun problema tecnico osservato",
    "Controllo non applicabile",
  ];
  const filters = [...reportArea.querySelectorAll('[aria-label="Filtra i controlli"] button')];
  filters.forEach((button, index) =>
    button.addEventListener("click", () => {
      filters.forEach((item) => {
        const active = item === button;
        item.setAttribute("aria-pressed", String(active));
        item.classList.toggle("bg-zinc-900", active);
        item.classList.toggle("text-white", active);
        item.classList.toggle("bg-white", !active);
        item.classList.toggle("text-zinc-600", !active);
      });
      let count = 0;
      reportArea.querySelectorAll('section[aria-labelledby^="theme-"]').forEach((section) => {
        let visible = 0;
        section.querySelectorAll(":scope > ul > li").forEach((row) => {
          const outcome = row.querySelector("summary .shrink-0.text-xs.font-semibold");
          row.hidden = index > 0 && outcome?.textContent.trim() !== outcomes[index];
          if (!row.hidden) visible++;
        });
        section.hidden = visible === 0;
        count += visible;
      });
      let empty = reportArea.querySelector("#preview-empty-filter");
      if (!empty) {
        empty = document.createElement("p");
        empty.id = "preview-empty-filter";
        empty.className = "text-sm text-zinc-500";
        reportArea.querySelector('[aria-labelledby="attention-title"]').after(empty);
      }
      empty.textContent = count
        ? ""
        : `Nessun controllo in questa categoria. Filtro attivo: ${filterLabels[index]}.`;
      empty.hidden = count > 0;
    }),
  );
}
document
  .getElementById("preview-state")
  .addEventListener("change", (event) => setState(event.target.value));
validate();
