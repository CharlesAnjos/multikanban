import { state, emit, getItem, getKanban, TYPES } from '../store.js';
import { uid, norm, $ } from '../utils.js';
import { dependsOn } from '../deps.js';

let editing = null;

export function openModal(opts) {
  editing = opts;
  editing.selectedDeps = new Set(opts.item ? opts.item.deps.slice() : []);

  const item = opts.item;
  $("modal-title").textContent = item ? "Editar item" : "Novo item";
  $("f-title").value = item ? item.title : "";
  $("f-desc").value = item ? (item.description || "") : "";
  $("f-tags").value = item && item.tags ? item.tags.join(", ") : "";

  const moveSel = $('f-move');
  const moveWrap = $('f-move-wrap');
  if (moveSel && moveWrap) {
    moveSel.innerHTML = '';
    for (const kb of state.kanbans) {
      const group = document.createElement('optgroup');
      group.label = kb.title;
      for (const cc of kb.columns) {
        const o = document.createElement('option');
        o.value = `${kb.id}:${cc.id}`;
        o.textContent = cc.name;
        if (item && item.kanbanId === kb.id && item.columnId === cc.id) o.selected = true;
        group.appendChild(o);
      }
      moveSel.appendChild(group);
    }
    moveWrap.style.display = item ? '' : 'none';
  }

  $("dep-search").value = "";
  renderDepChips();
  renderDepResults("");

  $("f-delete").style.display = item ? "" : "none";
  $("modal").classList.remove("hidden");
  $("f-title").focus();
}

export function closeModal() {
  $("modal").classList.add("hidden");
  editing = null;
}

function renderDepChips() {
  const wrap = $("deps-selected");
  wrap.innerHTML = "";
  if (!editing) return;
  for (const depId of editing.selectedDeps) {
    const dep = getItem(depId);
    if (!dep) continue;
    const chip = document.createElement("span");
    chip.className = "dep-chip";
    chip.textContent = dep.title;
    const x = document.createElement("button");
    x.type = "button"; x.textContent = "×"; x.title = "Remover dependência";
    x.onclick = () => {
      editing.selectedDeps.delete(depId);
      renderDepChips();
      renderDepResults($("dep-search").value);
    };
    chip.appendChild(x);
    wrap.appendChild(chip);
  }
}

function renderDepResults(query) {
  const wrap = $("dep-results");
  wrap.innerHTML = "";
  if (!editing) return;

  const q = norm(query);
  const currentId = editing.item ? editing.item.id : null;
  const all = state.items.filter((it) => it.id !== currentId && !editing.selectedDeps.has(it.id));
  let matches = q ? all.filter((it) => norm(it.title).includes(q)) : all;

  const LIMIT = 20;
  const total = matches.length;
  const truncated = total > LIMIT;
  matches = matches.slice(0, LIMIT);

  if (!matches.length) {
    const p = document.createElement("div");
    p.className = "empty";
    p.textContent = q ? "Nenhum item encontrado." : "Nenhum item disponível.";
    wrap.appendChild(p);
    return;
  }

  for (const it of matches) {
    const k = getKanban(it.kanbanId);
    const row = document.createElement("div");
    row.className = "dep-result";
    row.onclick = () => {
      if (currentId && dependsOn(it.id, currentId)) {
        alert("Isso criaria uma dependência circular.");
        return;
      }
      editing.selectedDeps.add(it.id);
      renderDepChips();
      renderDepResults($("dep-search").value);
    };
    const t = document.createElement("span");
    t.textContent = it.title;
    row.appendChild(t);
    const b = document.createElement("span");
    b.className = "badge"; b.textContent = k ? k.title : "?";
    row.appendChild(b);
    wrap.appendChild(row);
  }

  if (truncated) {
    const hint = document.createElement("div");
    hint.className = "empty";
    hint.textContent = `Mostrando 20 de ${total}. Refine a busca.`;
    wrap.appendChild(hint);
  }
}

function saveModal() {
  if (!editing) return;
  const title = $("f-title").value.trim();
  if (!title) return alert("O título é obrigatório.");

  const description = $("f-desc").value.trim();
  const tags = $("f-tags").value.split(",").map((s) => s.trim()).filter(Boolean);
  const deps = Array.from(editing.selectedDeps || []);
  const item = editing.item;
  const itemId = item ? item.id : null;

  for (const d of deps) {
    if (d === itemId) return alert("Um item não pode depender de si mesmo.");
    if (dependsOn(d, itemId)) return alert("Isso criaria uma dependência circular.");
  }

  if (item) {
    item.title = title;
    item.description = description;
    item.tags = tags;
    item.deps = deps;

    const moveVal = $('f-move') ? $('f-move').value : '';
    if (moveVal) {
      const [kid, cid] = moveVal.split(':');
      const tk = state.kanbans.find((x) => x.id === kid);
      const tc = tk && tk.columns.find((x) => x.id === cid);
      if (tk && tc) { item.kanbanId = kid; item.columnId = cid; }
    }
  } else {
    state.items.push({
      id: uid(), kanbanId: editing.kanbanId, columnId: editing.columnId,
      title, description, tags, deps, createdAt: Date.now()
    });
  }
  closeModal();
  emit();
}

function deleteItem() {
  if (!editing || !editing.item) return;
  const item = editing.item;
  if (!confirm(`Excluir "${item.title}"?`)) return;
  state.items = state.items.filter((i) => i.id !== item.id);
  for (const i of state.items) i.deps = i.deps.filter((d) => d !== item.id);
  closeModal();
  emit();
}

/* wiring dos controles do modal — chamado uma vez por app.js */
export function wireItemModal() {
  $("f-save").onclick = saveModal;
  $("f-cancel").onclick = closeModal;
  $("f-delete").onclick = deleteItem;
  $("dep-search").addEventListener("input", () => renderDepResults($("dep-search").value));
  $("f-title").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); saveModal(); }
  });
  $("modal").addEventListener("click", (e) => { if (e.target === $("modal")) closeModal(); });
}