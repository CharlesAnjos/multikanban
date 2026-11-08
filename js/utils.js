export const uid = () => Math.random().toString(36).slice(2, 10);
export const $ = (id) => document.getElementById(id);
export const norm = (s) => (s || "").toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
export const dndTypes = (e) => Array.from(e.dataTransfer.types);