/* ═══════════════════════════════════════════════════════════ */
/*  GOAL ENGINE v1.0 — Lógica principal de la aplicación      */
/*  Gestión de metas y sub-metas con persistencia LocalStorage */
/* ═══════════════════════════════════════════════════════════ */

// ── Utilidades ──
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

// ── Estado de la App ──
class GoalManager {
  constructor() {
    this.goals = this.load();
    this.currentFilter = { category: 'all', priority: 'all', status: 'all', search: '' };
    this.editingGoalId = null;
    this.deletingGoalId = null;
  }

  // Persistencia en LocalStorage
  load() {
    try {
      return JSON.parse(localStorage.getItem('goal_engine_data')) || [];
    } catch {
      return [];
    }
  }

  save() {
    localStorage.setItem('goal_engine_data', JSON.stringify(this.goals));
  }

  // CRUD de metas
  addGoal(goal) {
    this.goals.push({
      id: uuid(),
      name: goal.name,
      description: goal.description || '',
      priority: goal.priority || 'media',
      category: goal.category || '',
      deadline: goal.deadline || '',
      completed: false,
      createdAt: new Date().toISOString(),
      subgoals: (goal.subgoals || []).map(sg => ({
        id: uuid(),
        name: sg.name || sg,
        completed: false
      }))
    });
    this.save();
  }

  updateGoal(id, updates) {
    const goal = this.goals.find(g => g.id === id);
    if (!goal) return;
    Object.assign(goal, updates);
    this.save();
  }

  deleteGoal(id) {
    this.goals = this.goals.filter(g => g.id !== id);
    this.save();
  }

  toggleGoal(id) {
    const goal = this.goals.find(g => g.id === id);
    if (!goal) return;
    goal.completed = !goal.completed;
    if (goal.completed) {
      goal.subgoals.forEach(sg => sg.completed = true);
    }
    this.save();
  }

  // Sub-metas
  addSubgoal(goalId, name) {
    const goal = this.goals.find(g => g.id === goalId);
    if (!goal) return;
    goal.subgoals.push({ id: uuid(), name, completed: false });
    this.save();
  }

  toggleSubgoal(goalId, subgoalId) {
    const goal = this.goals.find(g => g.id === goalId);
    if (!goal) return;
    const sg = goal.subgoals.find(s => s.id === subgoalId);
    if (!sg) return;
    sg.completed = !sg.completed;

    // Recalcular estado de la meta padre
    const allDone = goal.subgoals.length > 0 && goal.subgoals.every(s => s.completed);
    goal.completed = allDone;
    this.save();
  }

  deleteSubgoal(goalId, subgoalId) {
    const goal = this.goals.find(g => g.id === goalId);
    if (!goal) return;
    goal.subgoals = goal.subgoals.filter(s => s.id !== subgoalId);
    this.save();
  }

  // Cálculos
  getProgress(goal) {
    if (goal.subgoals.length === 0) return goal.completed ? 100 : 0;
    const done = goal.subgoals.filter(s => s.completed).length;
    return Math.round((done / goal.subgoals.length) * 100);
  }

  isOverdue(goal) {
    if (!goal.deadline || goal.completed) return false;
    return new Date(goal.deadline) < new Date();
  }

  getFilteredGoals() {
    return this.goals.filter(g => {
      const { category, priority, status, search } = this.currentFilter;

      if (category !== 'all' && g.category !== category) return false;
      if (priority !== 'all' && g.priority !== priority) return false;

      if (status === 'activa' && (g.completed || this.isOverdue(g))) return false;
      if (status === 'completada' && !g.completed) return false;
      if (status === 'vencida' && !this.isOverdue(g)) return false;

      if (search) {
        const q = search.toLowerCase();
        const nameMatch = g.name.toLowerCase().includes(q);
        const descMatch = g.description.toLowerCase().includes(q);
        const catMatch = g.category.toLowerCase().includes(q);
        if (!nameMatch && !descMatch && !catMatch) return false;
      }

      return true;
    });
  }

  getCategories() {
    const cats = new Set();
    this.goals.forEach(g => { if (g.category) cats.add(g.category); });
    return [...cats].sort();
  }

  getStats() {
    const total = this.goals.length;
    const completed = this.goals.filter(g => g.completed).length;
    const overdue = this.goals.filter(g => this.isOverdue(g)).length;
    const inProgress = total - completed - overdue;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

    // Por prioridad
    const byPriority = { alta: 0, media: 0, baja: 0 };
    this.goals.forEach(g => { byPriority[g.priority] = (byPriority[g.priority] || 0) + 1; });

    // Por categoría
    const byCategory = {};
    this.goals.forEach(g => {
      const cat = g.category || 'Sin categoría';
      byCategory[cat] = (byCategory[cat] || 0) + 1;
    });

    // Progreso general promedio
    let totalProgress = 0;
    this.goals.forEach(g => { totalProgress += this.getProgress(g); });
    const avgProgress = total > 0 ? Math.round(totalProgress / total) : 0;

    return { total, completed, overdue, inProgress, pct, byPriority, byCategory, avgProgress };
  }

  // Exportar a CSV
  exportCSV() {
    const headers = ['Nombre', 'Descripción', 'Prioridad', 'Categoría', 'Fecha Límite', 'Completada', 'Progreso', 'Sub-metas'];
    const rows = this.goals.map(g => [
      `"${g.name.replace(/"/g, '""')}"`,
      `"${g.description.replace(/"/g, '""')}"`,
      g.priority,
      g.category || '',
      g.deadline || '',
      g.completed ? 'Sí' : 'No',
      this.getProgress(g) + '%',
      `"${g.subgoals.map(s => `${s.name} (${s.completed ? '✓' : '○'})`).join('; ')}"`,
    ]);

    const bom = '\uFEFF'; // BOM para Excel
    const csv = bom + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `metas_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

// ── Instancia global ──
const manager = new GoalManager();

// ═══════════════════════════════════
//  RENDERIZADO
// ═══════════════════════════════════

function renderGoals() {
  const list = $('#goals-list');
  const empty = $('#empty-state');
  const goals = manager.getFilteredGoals();

  if (goals.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'block';
    return;
  }

  empty.style.display = 'none';
  list.innerHTML = goals.map(g => renderGoalCard(g)).join('');
  attachGoalEvents();
}

function renderGoalCard(goal) {
  const progress = manager.getProgress(goal);
  const overdue = manager.isOverdue(goal);
  const progressColor = progress >= 100 ? 'green' : progress > 50 ? 'cyan' : 'amber';
  const deadlineStr = goal.deadline ? formatDate(goal.deadline) : '';

  return `
    <div class="goal-card ${goal.completed ? 'completed' : ''}" data-id="${goal.id}">
      <div class="goal-card-header">
        <div class="goal-checkbox ${goal.completed ? 'checked' : ''}" data-action="toggle-goal" data-id="${goal.id}"></div>
        <div class="goal-info">
          <div class="goal-title-row">
            <span class="goal-title">${escapeHtml(goal.name)}</span>
            <span class="goal-badge badge-${goal.priority}">${goal.priority.toUpperCase()}</span>
            ${goal.category ? `<span class="goal-badge badge-category">${escapeHtml(goal.category)}</span>` : ''}
            ${overdue ? `<span class="goal-badge badge-overdue">VENCIDA</span>` : ''}
          </div>
          ${goal.description ? `<p class="goal-description">${escapeHtml(goal.description)}</p>` : ''}
          <div class="goal-meta-row">
            ${deadlineStr ? `<span class="goal-meta"><span class="material-symbols-outlined">schedule</span>${deadlineStr}</span>` : ''}
            <span class="goal-meta"><span class="material-symbols-outlined">checklist</span>${goal.subgoals.filter(s => s.completed).length}/${goal.subgoals.length} sub-metas</span>
            ${goal.subgoals.length > 0 ? `<button class="toggle-subgoals" data-action="toggle-subgoals" data-id="${goal.id}">▼ VER SUB-METAS</button>` : ''}
          </div>
        </div>
        <div class="goal-progress">
          <div class="goal-progress-bar">
            <div class="goal-progress-fill ${progressColor}" style="width:${progress}%"></div>
          </div>
          <span class="goal-progress-pct">${progress}%</span>
        </div>
        <div class="goal-actions">
          <button class="goal-action-btn" data-action="edit-goal" data-id="${goal.id}" title="Editar">
            <span class="material-symbols-outlined">edit</span>
          </button>
          <button class="goal-action-btn delete" data-action="delete-goal" data-id="${goal.id}" title="Eliminar">
            <span class="material-symbols-outlined">delete</span>
          </button>
        </div>
      </div>
      <div class="goal-subgoals" id="subgoals-${goal.id}">
        ${goal.subgoals.map(sg => `
          <div class="subgoal-row ${sg.completed ? 'completed' : ''}">
            <div class="subgoal-checkbox ${sg.completed ? 'checked' : ''}" data-action="toggle-subgoal" data-goal-id="${goal.id}" data-subgoal-id="${sg.id}"></div>
            <span class="subgoal-name">${escapeHtml(sg.name)}</span>
            <button class="subgoal-delete" data-action="delete-subgoal" data-goal-id="${goal.id}" data-subgoal-id="${sg.id}">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderMetrics() {
  const stats = manager.getStats();
  $('#stat-total').textContent = stats.total;
  $('#stat-completed').textContent = stats.completed;
  $('#stat-in-progress').textContent = stats.inProgress;
  $('#stat-overdue').textContent = stats.overdue;
  $('#stat-pct').textContent = stats.pct + '%';

  // Barra total
  const bar = $('#stat-total-bar');
  if (bar) {
    bar.style.width = (stats.total > 0 ? Math.min(100, stats.total * 10) : 0) + '%';
  }
}

function renderCategoryFilter() {
  const sel = $('#filter-category');
  const cats = manager.getCategories();
  const currentVal = sel.value;

  // Limpiar opciones existentes excepto "Todas"
  while (sel.options.length > 1) sel.remove(1);

  cats.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    sel.appendChild(opt);
  });

  sel.value = currentVal;
}

function renderCategoriesDatalist() {
  const datalist = $('#categories-datalist');
  datalist.innerHTML = '';
  manager.getCategories().forEach(c => {
    const opt = document.createElement('option');
    opt.value = c;
    datalist.appendChild(opt);
  });
}

function renderStats() {
  const stats = manager.getStats();

  // Donut chart
  renderDonut(stats);

  // Priority bars
  renderPriorityBars(stats);

  // Category stats
  renderCategoryStats(stats);

  // Overall progress
  $('#overall-progress-fill').style.width = stats.avgProgress + '%';
  $('#overall-progress-pct').textContent = stats.avgProgress + '%';

  const details = $('#progress-details');
  details.innerHTML = `
    <span class="progress-detail">Total: <strong>${stats.total}</strong></span>
    <span class="progress-detail">Completadas: <strong>${stats.completed}</strong></span>
    <span class="progress-detail">En progreso: <strong>${stats.inProgress}</strong></span>
    <span class="progress-detail">Vencidas: <strong>${stats.overdue}</strong></span>
  `;
}

function renderDonut(stats) {
  const svg = $('#donut-chart');
  const total = stats.total || 1;
  const circumference = 2 * Math.PI * 40; // r=40

  // Limpiar arcos previos (mantener el bg)
  svg.querySelectorAll('.donut-arc').forEach(el => el.remove());

  const segments = [
    { label: 'ACTIVAS', count: stats.inProgress, color: '#4fcdf8' },
    { label: 'COMPLETADAS', count: stats.completed, color: '#39ff14' },
    { label: 'VENCIDAS', count: stats.overdue, color: '#ef4444' },
  ].filter(s => s.count > 0);

  let offset = 0;
  segments.forEach(seg => {
    const pct = seg.count / total;
    const dashArray = pct * circumference;
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.classList.add('donut-arc');
    circle.setAttribute('cx', '50');
    circle.setAttribute('cy', '50');
    circle.setAttribute('r', '40');
    circle.setAttribute('fill', 'transparent');
    circle.setAttribute('stroke', seg.color);
    circle.setAttribute('stroke-width', '12');
    circle.setAttribute('stroke-dasharray', `${dashArray} ${circumference - dashArray}`);
    circle.setAttribute('stroke-dashoffset', `${-offset}`);
    svg.appendChild(circle);
    offset += dashArray;
  });

  $('#donut-total').textContent = stats.total;

  // Legend
  const legend = $('#donut-legend');
  legend.innerHTML = segments.map(s => `
    <div class="legend-item">
      <div class="legend-dot">
        <span style="background:${s.color}"></span>
        <span style="color:${s.color}">${s.label}</span>
      </div>
      <span style="color:var(--text-secondary)">${Math.round((s.count / total) * 100)}%</span>
    </div>
  `).join('');
}

function renderPriorityBars(stats) {
  const container = $('#priority-bars');
  const total = stats.total || 1;
  const items = [
    { label: '🔴 Alta', count: stats.byPriority.alta, color: 'var(--danger)' },
    { label: '🟡 Media', count: stats.byPriority.media, color: 'var(--amber)' },
    { label: '🟢 Baja', count: stats.byPriority.baja, color: 'var(--neon-green)' },
  ];

  container.innerHTML = items.map(item => `
    <div class="priority-bar-item">
      <div class="priority-bar-label">
        <span>${item.label}</span>
        <span>${item.count}</span>
      </div>
      <div class="priority-bar-track">
        <div class="priority-bar-fill" style="width:${(item.count / total) * 100}%;background:${item.color}"></div>
      </div>
    </div>
  `).join('');
}

function renderCategoryStats(stats) {
  const container = $('#category-stats');
  const entries = Object.entries(stats.byCategory).sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) {
    container.innerHTML = '<p style="font-size:0.8rem;color:var(--text-muted)">Sin categorías definidas</p>';
    return;
  }

  container.innerHTML = entries.map(([cat, count]) => `
    <div class="category-stat-row">
      <span class="category-stat-name">${escapeHtml(cat)}</span>
      <span class="category-stat-count">${count}</span>
    </div>
  `).join('');
}

function renderAll() {
  renderGoals();
  renderMetrics();
  renderCategoryFilter();
  renderCategoriesDatalist();
  renderStats();
}

// ═══════════════════════════════════
//  EVENTOS
// ═══════════════════════════════════

function attachGoalEvents() {
  // Toggle goal completion
  document.querySelectorAll('[data-action="toggle-goal"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      manager.toggleGoal(el.dataset.id);
      renderAll();
    });
  });

  // Toggle subgoals panel
  document.querySelectorAll('[data-action="toggle-subgoals"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const panel = $(`#subgoals-${el.dataset.id}`);
      panel.classList.toggle('open');
      el.textContent = panel.classList.contains('open') ? '▲ OCULTAR SUB-METAS' : '▼ VER SUB-METAS';
    });
  });

  // Toggle subgoal
  document.querySelectorAll('[data-action="toggle-subgoal"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      manager.toggleSubgoal(el.dataset.goalId, el.dataset.subgoalId);
      renderAll();
    });
  });

  // Delete subgoal
  document.querySelectorAll('[data-action="delete-subgoal"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      manager.deleteSubgoal(el.dataset.goalId, el.dataset.subgoalId);
      renderAll();
    });
  });

  // Edit goal
  document.querySelectorAll('[data-action="edit-goal"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditModal(el.dataset.id);
    });
  });

  // Delete goal
  document.querySelectorAll('[data-action="delete-goal"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openConfirmDelete(el.dataset.id);
    });
  });
}

function initEventListeners() {
  // Navegación
  $$('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const view = link.dataset.view;
      $$('.nav-link').forEach(l => l.classList.remove('active'));
      link.classList.add('active');
      $$('.view').forEach(v => v.classList.remove('active'));

      if (view === 'goals' || view === 'dashboard') {
        $('#view-dashboard').classList.add('active');
      } else if (view === 'stats') {
        $('#view-stats').classList.add('active');
        renderStats();
      }
    });
  });

  // Nueva meta
  $('#btn-add-goal').addEventListener('click', () => openNewModal());

  // Cerrar modal meta
  $('#btn-close-modal').addEventListener('click', closeGoalModal);
  $('#btn-cancel-modal').addEventListener('click', closeGoalModal);

  // Submit formulario
  $('#form-goal').addEventListener('submit', handleGoalSubmit);

  // Agregar sub-meta en modal
  $('#btn-add-subgoal').addEventListener('click', addSubgoalInput);

  // Cerrar modal confirmación
  $('#btn-close-confirm').addEventListener('click', closeConfirmModal);
  $('#btn-cancel-confirm').addEventListener('click', closeConfirmModal);
  $('#btn-confirm-delete').addEventListener('click', handleConfirmDelete);

  // Filtros
  $('#filter-category').addEventListener('change', (e) => {
    manager.currentFilter.category = e.target.value;
    renderGoals();
  });

  $('#filter-priority').addEventListener('change', (e) => {
    manager.currentFilter.priority = e.target.value;
    renderGoals();
  });

  $('#filter-status').addEventListener('change', (e) => {
    manager.currentFilter.status = e.target.value;
    renderGoals();
  });

  $('#search-input').addEventListener('input', (e) => {
    manager.currentFilter.search = e.target.value;
    renderGoals();
  });

  // Tema
  $('#btn-theme-toggle').addEventListener('click', toggleTheme);

  // Exportar CSV
  $('#btn-export-csv').addEventListener('click', () => manager.exportCSV());

  // Cerrar modales con click fuera
  $('#modal-goal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeGoalModal();
  });
  $('#modal-confirm').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeConfirmModal();
  });

  // Tecla Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeGoalModal();
      closeConfirmModal();
    }
  });
}

// ═══════════════════════════════════
//  MODAL DE META (Crear / Editar)
// ═══════════════════════════════════

function openNewModal() {
  manager.editingGoalId = null;
  $('#modal-title').textContent = 'Nueva Meta';
  $('#goal-id').value = '';
  $('#goal-name').value = '';
  $('#goal-description').value = '';
  $('#goal-priority').value = 'media';
  $('#goal-category').value = '';
  $('#goal-deadline').value = '';
  $('#subgoals-container').innerHTML = '';
  renderCategoriesDatalist();
  $('#modal-goal').style.display = 'flex';
  $('#goal-name').focus();
}

function openEditModal(goalId) {
  const goal = manager.goals.find(g => g.id === goalId);
  if (!goal) return;

  manager.editingGoalId = goalId;
  $('#modal-title').textContent = 'Editar Meta';
  $('#goal-id').value = goal.id;
  $('#goal-name').value = goal.name;
  $('#goal-description').value = goal.description;
  $('#goal-priority').value = goal.priority;
  $('#goal-category').value = goal.category;
  $('#goal-deadline').value = goal.deadline;

  const container = $('#subgoals-container');
  container.innerHTML = '';
  goal.subgoals.forEach(sg => {
    addSubgoalInput(null, sg.name);
  });

  renderCategoriesDatalist();
  $('#modal-goal').style.display = 'flex';
  $('#goal-name').focus();
}

function closeGoalModal() {
  $('#modal-goal').style.display = 'none';
  manager.editingGoalId = null;
}

function addSubgoalInput(e, value = '') {
  const container = $('#subgoals-container');
  const row = document.createElement('div');
  row.className = 'subgoal-input-row';
  row.innerHTML = `
    <input type="text" placeholder="Nombre de la sub-meta..." value="${escapeHtml(value)}" />
    <button type="button" class="subgoal-remove-btn" title="Eliminar">
      <span class="material-symbols-outlined">close</span>
    </button>
  `;

  row.querySelector('.subgoal-remove-btn').addEventListener('click', () => row.remove());
  container.appendChild(row);

  const input = row.querySelector('input');
  if (!value) input.focus();
}

function handleGoalSubmit(e) {
  e.preventDefault();

  const name = $('#goal-name').value.trim();
  if (!name) return;

  const description = $('#goal-description').value.trim();
  const priority = $('#goal-priority').value;
  const category = $('#goal-category').value.trim();
  const deadline = $('#goal-deadline').value;

  // Recoger sub-metas
  const subgoalInputs = $$('#subgoals-container input');
  const subgoals = [];
  subgoalInputs.forEach(input => {
    const val = input.value.trim();
    if (val) subgoals.push({ name: val });
  });

  if (manager.editingGoalId) {
    // Editar meta existente
    const existingGoal = manager.goals.find(g => g.id === manager.editingGoalId);
    const updatedSubgoals = subgoals.map(sg => {
      // Intentar mantener el estado completado si el nombre coincide
      const existing = existingGoal?.subgoals.find(esg => esg.name === sg.name);
      return {
        id: existing ? existing.id : uuid(),
        name: sg.name,
        completed: existing ? existing.completed : false
      };
    });

    manager.updateGoal(manager.editingGoalId, {
      name, description, priority, category, deadline,
      subgoals: updatedSubgoals,
    });
  } else {
    // Crear nueva meta
    manager.addGoal({ name, description, priority, category, deadline, subgoals });
  }

  closeGoalModal();
  renderAll();
}

// ═══════════════════════════════════
//  MODAL DE CONFIRMACIÓN
// ═══════════════════════════════════

function openConfirmDelete(goalId) {
  manager.deletingGoalId = goalId;
  $('#modal-confirm').style.display = 'flex';
}

function closeConfirmModal() {
  $('#modal-confirm').style.display = 'none';
  manager.deletingGoalId = null;
}

function handleConfirmDelete() {
  if (manager.deletingGoalId) {
    manager.deleteGoal(manager.deletingGoalId);
    closeConfirmModal();
    renderAll();
  }
}

// ═══════════════════════════════════
//  TEMA (Oscuro / Claro)
// ═══════════════════════════════════

function initTheme() {
  const saved = localStorage.getItem('goal_engine_theme');
  if (saved === 'light') {
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
    $('#theme-icon').textContent = 'dark_mode';
  } else {
    document.documentElement.classList.add('dark');
    document.documentElement.classList.remove('light');
    $('#theme-icon').textContent = 'light_mode';
  }
}

function toggleTheme() {
  document.documentElement.classList.add('transitioning');

  if (document.documentElement.classList.contains('dark')) {
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
    $('#theme-icon').textContent = 'dark_mode';
    localStorage.setItem('goal_engine_theme', 'light');
  } else {
    document.documentElement.classList.remove('light');
    document.documentElement.classList.add('dark');
    $('#theme-icon').textContent = 'light_mode';
    localStorage.setItem('goal_engine_theme', 'dark');
  }

  setTimeout(() => {
    document.documentElement.classList.remove('transitioning');
  }, 400);
}

// ═══════════════════════════════════
//  UTILIDADES
// ═══════════════════════════════════

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatDate(dateStr) {
  const date = new Date(dateStr + 'T00:00:00');
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

// ═══════════════════════════════════
//  INICIALIZACIÓN
// ═══════════════════════════════════

function init() {
  initTheme();
  initEventListeners();

  // Datos de demostración si no hay datos guardados
  if (manager.goals.length === 0) {
    seedDemoData();
  }

  renderAll();
}

function seedDemoData() {
  manager.addGoal({
    name: 'Aprender desarrollo web avanzado',
    description: 'Dominar React, Node.js y bases de datos para construir apps full-stack.',
    priority: 'alta',
    category: 'Desarrollo',
    deadline: '2026-06-30',
    subgoals: [
      { name: 'Completar curso de React' },
      { name: 'Construir proyecto personal con Node.js' },
      { name: 'Aprender PostgreSQL y MongoDB' },
      { name: 'Desplegar app en producción' },
    ]
  });

  manager.addGoal({
    name: 'Mejorar condición física',
    description: 'Establecer una rutina de ejercicio constante y mejorar nutrición.',
    priority: 'media',
    category: 'Salud',
    deadline: '2026-04-15',
    subgoals: [
      { name: 'Ir al gym 4 veces por semana' },
      { name: 'Reducir azúcar y ultraprocesados' },
      { name: 'Correr 5km sin parar' },
    ]
  });

  manager.addGoal({
    name: 'Leer 12 libros este año',
    description: 'Leer al menos un libro por mes, alternando ficción y no-ficción.',
    priority: 'baja',
    category: 'Personal',
    deadline: '2026-12-31',
    subgoals: [
      { name: 'Enero: Atomic Habits' },
      { name: 'Febrero: El marciano' },
      { name: 'Marzo: Deep Work' },
    ]
  });

  manager.addGoal({
    name: 'Lanzar portafolio profesional',
    description: 'Diseñar y publicar un sitio web personal con proyectos destacados.',
    priority: 'alta',
    category: 'Desarrollo',
    deadline: '2026-03-15',
    subgoals: [
      { name: 'Diseñar mockups en Figma' },
      { name: 'Desarrollar frontend con animaciones' },
      { name: 'Escribir contenido y biografía' },
      { name: 'Configurar dominio y hosting' },
      { name: 'Publicar y compartir en redes' },
    ]
  });

  // Marcar algunas como completadas para demostración
  const goals = manager.goals;
  if (goals.length >= 3) {
    // Marcar sub-metas de la primera meta
    goals[0].subgoals[0].completed = true;
    goals[0].subgoals[1].completed = true;

    // Marcar sub-meta del libro
    goals[2].subgoals[0].completed = true;

    manager.save();
  }
}

// Arrancar la app
document.addEventListener('DOMContentLoaded', init);
