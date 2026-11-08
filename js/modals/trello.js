import { state, emit, TYPES, defaultColumns } from '../store.js';
import { uid, norm, $ } from '../utils.js';

let importData = null;

function guessType(name, pos, total) {
  const n = norm(name);
  const m = (ws) => ws.some((w) => n === w || n.includes(w));
  if (m(["done","feito","concluido","finalizado","completed","complete","finished","entregue","producao"])) return "done";
  if (m(["doing","fazendo","in progress","em andamento","em progresso","wip","working","desenvolvimento","review","em review","revisao","testing","testando","homologacao","em teste","validacao","qa"])) return "doing";
  if (m(["to do","todo","a fazer","afazer","fazer","proximo","proximos","next","planejado","planned","esta semana","essa semana","hoje","today","semana","sprint"])) return "todo";
  if (m(["backlog","ideias","ideia","someday","algum dia","futuro","future","eventual","eventualmente","depois"])) return "backlog";
  if (total === 1) return "todo";
  if (pos === 0) return total >= 4 ? "backlog" : "todo";
  if (pos === total - 1) return "done";
  if (pos === total - 2) return "doing";
  return "todo";
}

function parseTrello(data) {
  if (!data || !Array.isArray(data.lists) || !Array.isArray(data.cards)) {
    throw new Error("JSON não parece ser um board do Trello (faltam 'lists' ou 'cards').");
  }
  const lists = data.lists.filter((l) => !l.closed).sort((a, b) => (a.pos || 0) - (b.pos || 0));
  if (!lists.length) throw new Error("Nenhuma lista aberta encontrada no JSON.");
  const labelMap = {};
  for (const l of (data.labels || [])) labelMap[l.id] = l.name || l.color || "label";
  return {
    boardName: data.name || "Trello",
    lists, cards: data.cards, labelMap,
    mapping: lists.map((l, i) => ({ list: l, type: guessType(l.name, i, lists.length), include: true }))
  };
}

function openImport() {
  $("import-json").value = "";
  $("import-modal").classList.remove("hidden");
  $("import-step1").classList.remove("hidden");
  $("import-step2").classList.add("hidden");
  importData = null;
}

function closeImport() { $("import-modal").classList.add("hidden"); importData = null; }

function startImport() {
  const raw = $("import-json").value.trim();
  if (!raw) return alert("Cole o JSON do board do Trello.");
  let data;
  try { data = JSON.parse(raw); } catch (e) { return alert("JSON inválido: " + e.message); }
  try { importData = parseTrello(data); } catch (e) { return alert(e.message); }

  renderMapping();
  $("import-step1").classList.add("hidden");
  $("import-step2").classList.remove("hidden");
}

function renderMapping() {
  const tb = $("import-rows");
  tb.innerHTML = "";
  const counts = {};
  for (const c of importData.cards) {
    if (c.closed) continue;
    counts[c.idList] = (counts[c.idList] || 0) + 1;
  }
  for (const m of importData.mapping) {
    const tr = document.createElement("tr");

    const tdName = document.createElement("td");
    tdName.textContent = m.list.name || "(sem nome)";
    tr.appendChild(tdName);

    const tdType = document.createElement("td");
    const sel = document.createElement("select");
    for (const [val, label] of Object.entries(TYPES)) {
      const o = document.createElement("option");
      o.value = val; o.textContent = label;
      if (m.type === val) o.selected = true;
      sel.appendChild(o);
    }
    sel.onchange = () => { m.type = sel.value; };
    tdType.appendChild(sel);
    tr.appendChild(tdType);

    const tdCount = document.createElement("td");
    tdCount.textContent = counts[m.list.id] || 0;
    tr.appendChild(tdCount);

    const tdInc = document.createElement("td");
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = m.include;
    cb.onchange = () => { m.include = cb.checked; };
    tdInc.appendChild(cb);
    tr.appendChild(tdInc);

    tb.appendChild(tr);
  }
  $("import-name").value = importData.boardName;
  $("import-summary").textContent =
    `${importData.lists.length} lista(s), ${importData.cards.filter((c) => !c.closed).length} card(s) aberto(s) no board "${importData.boardName}". Ajuste o tipo de cada coluna antes de importar.`;
}

function doImport() {
  if (!importData) return;
  const title = $("import-name").value.trim() || "Trello import";
  const convertLabels = $("import-labels").checked;
  const appendDue = $("import-due").checked;
  const includeArchived = $("import-archived").checked;

  const included = importData.mapping.filter((m) => m.include);
  if (!included.length) return alert("Selecione ao menos uma coluna para importar.");

  const colMap = {};
  const columns = included.map((m) => {
    const id = uid();
    colMap[m.list.id] = id;
    return { id, name: m.list.name || "Coluna", type: m.type };
  });

  const kanban = { id: uid(), title, columns, collapsed: false };
  const includedListIds = new Set(included.map((m) => m.list.id));
  const sorted = importData.cards.slice().sort((a, b) => (a.pos || 0) - (b.pos || 0));
  let imported = 0;

  for (const c of sorted) {
    if (c.closed && !includeArchived) continue;
    if (!c.idList || !includedListIds.has(c.idList)) continue;

    let description = c.desc || "";
    if (appendDue && c.due) {
      description += (description ? "\n\n" : "") + "Vence em: " + new Date(c.due).toLocaleDateString("pt-BR");
    }
    const tags = [];
    if (convertLabels) {
      let labelIds = c.idLabels;
      if (!Array.isArray(labelIds) && Array.isArray(c.labels)) labelIds = c.labels.map((l) => l.id);
      if (Array.isArray(labelIds)) {
        for (const lid of labelIds) {
          const name = importData.labelMap[lid];
          if (name) tags.push(name);
        }
      }
    }
    state.items.push({
      id: uid(), kanbanId: kanban.id, columnId: colMap[c.idList],
      title: c.name || "(sem título)", description, tags, deps: [],
      createdAt: Date.now()
    });
    imported++;
  }

  state.kanbans.push(kanban);
  if (!state.layout.panels.length) {
    state.layout.panels.push({ id: uid(), kanbanIds: [], weight: 1 });
  }
  state.layout.panels[0].kanbanIds.push(kanban.id);

  closeImport();
  emit();
  alert(`${imported} card(s) importado(s) em "${title}".`);
}

export function wireTrelloImport() {
  $("import-open").onclick = openImport;
  $("import-parse").onclick = startImport;
  $("import-back").onclick = () => {
    $("import-step2").classList.add("hidden");
    $("import-step1").classList.remove("hidden");
  };
  $("import-cancel1").onclick = closeImport;
  $("import-cancel2").onclick = closeImport;
  $("import-do").onclick = doImport;
  $("import-file").onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { $("import-json").value = r.result; };
    r.readAsText(f);
  };
  $("import-modal").addEventListener("click", (e) => { if (e.target === $("import-modal")) closeImport(); });
}