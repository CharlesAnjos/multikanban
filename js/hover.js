let hoveredKanbanId = null;

export function getHoveredKanbanId() {
  return hoveredKanbanId;
}

export function wireHoverTracking() {
  document.addEventListener('mouseover', (e) => {
    const kanban = e.target.closest && e.target.closest('.kanban');
    hoveredKanbanId = kanban ? kanban.dataset.kanbanId : null;
  });
}