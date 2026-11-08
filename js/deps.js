import { state, getItem, columnOf } from './store.js';

export function dependsOn(id, target, seen = new Set()) {
  if (!target) return false;
  if (id === target) return true;
  if (seen.has(id)) return false;
  seen.add(id);
  const it = getItem(id);
  if (!it) return false;
  return it.deps.some((d) => dependsOn(d, target, seen));
}

export function isBlocked(item) {
  return item.deps.some((d) => {
    const dep = getItem(d);
    if (!dep) return false;
    const col = columnOf(dep);
    return !col || col.type !== "done";
  });
}