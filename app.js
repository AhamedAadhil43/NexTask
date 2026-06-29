/* =========================================================
   DayFlow — App Logic (app.js)
   ========================================================= */

'use strict';

// ─── State ────────────────────────────────────────────────
let tasks = [];
let activeFilter = 'all';
let searchQuery = '';
let sortBy = 'created';
let editingId = null;
let reminderTimers = {};

const STORAGE_KEY = 'nextask_tasks';

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
const CAT_COLORS = {
  personal: '#6366f1',
  work: '#0ea5e9',
  health: '#10b981',
  shopping: '#f97316',
  finance: '#8b5cf6',
};

// ─── DOM Refs ─────────────────────────────────────────────
const taskList = document.getElementById('task-list');
const emptyState = document.getElementById('empty-state');
const taskForm = document.getElementById('task-form');
const taskInput = document.getElementById('task-input');
const taskDate = document.getElementById('task-date');
const taskTime = document.getElementById('task-time');
const taskPriority = document.getElementById('task-priority');
const taskCategory = document.getElementById('task-category');
const taskReminder = document.getElementById('task-reminder');
const searchInput = document.getElementById('search-input');
const sortSelect = document.getElementById('sort-select');
const filterTabs = document.querySelectorAll('.filter-tab');
const dateDisplay = document.getElementById('date-display');
const completedCount = document.getElementById('completed-count');
const totalCount = document.getElementById('total-count');
const progressBar = document.getElementById('progress-bar');
const progressPercent = document.getElementById('progress-percent');
const categoryStats = document.getElementById('category-stats');
const notification = document.getElementById('notification');
const notifText = document.getElementById('notification-text');
const notifClose = document.getElementById('notif-close');
const themeSwitch = document.getElementById('theme-switch');
const editModal = document.getElementById('edit-modal');
const editForm = document.getElementById('edit-form');
const editId = document.getElementById('edit-id');
const editName = document.getElementById('edit-name');
const editDate = document.getElementById('edit-date');
const editTime = document.getElementById('edit-time');
const editPriority = document.getElementById('edit-priority');
const editCategory = document.getElementById('edit-category');
const editReminder = document.getElementById('edit-reminder');
const modalClose = document.getElementById('modal-close');

// ─── Utilities ────────────────────────────────────────────
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function formatDateTime(dateStr, timeStr) {
  if (!dateStr && !timeStr) return null;
  const parts = [];
  if (dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    parts.push(d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));
  }
  if (timeStr) {
    const [h, m] = timeStr.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const hr = h % 12 || 12;
    parts.push(`${hr}:${String(m).padStart(2, '0')} ${ampm}`);
  }
  return parts.join(' · ');
}

function isOverdue(task) {
  if (task.completed) return false;
  if (!task.date) return false;
  const taskDT = task.time
    ? new Date(`${task.date}T${task.time}`)
    : new Date(`${task.date}T23:59:59`);
  return taskDT < new Date();
}

function isToday(task) {
  if (!task.date) return false;
  const today = new Date().toISOString().slice(0, 10);
  return task.date === today;
}

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

// ─── Storage ──────────────────────────────────────────────
function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    tasks = raw ? JSON.parse(raw) : [];
  } catch {
    tasks = [];
  }
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

// ─── Theme ────────────────────────────────────────────────
function applyTheme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  localStorage.setItem('nextask_theme', dark ? 'dark' : 'light');
}

function initTheme() {
  const saved = localStorage.getItem('nextask_theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = saved ? saved === 'dark' : prefersDark;
  themeSwitch.checked = dark;
  applyTheme(dark);
}

themeSwitch.addEventListener('change', () => applyTheme(themeSwitch.checked));

// ─── Date Display ─────────────────────────────────────────
function updateDateDisplay() {
  const now = new Date();
  const opts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  const timeOpts = { hour: '2-digit', minute: '2-digit' };
  dateDisplay.textContent = `${now.toLocaleDateString('en-US', opts)} · ${now.toLocaleTimeString('en-US', timeOpts)}`;
}

// ─── Reminders ────────────────────────────────────────────
let notifQueue = [];
let notifShowing = false;

function showNotification(message) {
  notifQueue.push(message);
  if (!notifShowing) flushNotification();
}

function flushNotification() {
  if (notifQueue.length === 0) { notifShowing = false; return; }
  notifShowing = true;
  notifText.textContent = notifQueue.shift();
  notification.classList.add('show');

  // Request browser permission if needed
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }

  setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(flushNotification, 500);
  }, 6000);
}

notifClose.addEventListener('click', () => {
  notification.classList.remove('show');
  setTimeout(flushNotification, 500);
});

function scheduleReminder(task) {
  if (!task.reminder || !task.date || !task.time || task.completed) return;
  const taskDT = new Date(`${task.date}T${task.time}`);
  const now = new Date();
  const msUntil = taskDT - now;

  // 5-minute early reminder
  const msUntilEarly = msUntil - 5 * 60 * 1000;

  if (reminderTimers[task.id]) {
    reminderTimers[task.id].forEach(clearTimeout);
  }
  reminderTimers[task.id] = [];

  if (msUntilEarly > 0) {
    reminderTimers[task.id].push(setTimeout(() => {
      showNotification(`⏰ "${task.name}" starts in 5 minutes!`);
    }, msUntilEarly));
  }

  if (msUntil > 0) {
    reminderTimers[task.id].push(setTimeout(() => {
      showNotification(`🚀 Time for: "${task.name}"!`);
      // Try browser notification
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('NexTask Reminder', { body: task.name, icon: '' });
      }
    }, msUntil));
  }
}

function cancelReminder(taskId) {
  if (reminderTimers[taskId]) {
    reminderTimers[taskId].forEach(clearTimeout);
    delete reminderTimers[taskId];
  }
}

function scheduleAllReminders() {
  tasks.forEach(scheduleReminder);
}

// ─── CRUD ─────────────────────────────────────────────────
function addTask(data) {
  const task = {
    id: uid(),
    name: data.name.trim(),
    date: data.date || '',
    time: data.time || '',
    priority: data.priority || 'medium',
    category: data.category || 'personal',
    reminder: data.reminder || false,
    completed: false,
    createdAt: Date.now(),
  };
  tasks.unshift(task);
  saveTasks();
  scheduleReminder(task);
  return task;
}

function deleteTask(id) {
  cancelReminder(id);
  tasks = tasks.filter(t => t.id !== id);
  saveTasks();
}

function toggleTask(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  if (task.completed) cancelReminder(id);
  else scheduleReminder(task);
  saveTasks();
}

function updateTask(id, data) {
  const idx = tasks.findIndex(t => t.id === id);
  if (idx === -1) return;
  tasks[idx] = { ...tasks[idx], ...data };
  saveTasks();
  cancelReminder(id);
  scheduleReminder(tasks[idx]);
}

// ─── Filtering & Sorting ──────────────────────────────────
function getFilteredTasks() {
  let list = [...tasks];

  // Search
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(t => t.name.toLowerCase().includes(q));
  }

  // Filter
  if (activeFilter === 'pending') list = list.filter(t => !t.completed);
  if (activeFilter === 'completed') list = list.filter(t => t.completed);
  if (activeFilter === 'today') list = list.filter(isToday);

  // Sort
  if (sortBy === 'date') {
    list.sort((a, b) => {
      const da = a.date ? new Date(`${a.date}T${a.time || '00:00'}`) : Infinity;
      const db = b.date ? new Date(`${b.date}T${b.time || '00:00'}`) : Infinity;
      return da - db;
    });
  } else if (sortBy === 'priority') {
    list.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  } else if (sortBy === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    list.sort((a, b) => b.createdAt - a.createdAt);
  }

  return list;
}

// ─── Render Task Item ─────────────────────────────────────
function createTaskEl(task) {
  const li = document.createElement('div');
  li.className = `task-item${task.completed ? ' completed' : ''}`;
  li.setAttribute('data-id', task.id);
  li.setAttribute('data-priority', task.priority);
  li.setAttribute('role', 'listitem');

  const dt = formatDateTime(task.date, task.time);
  const overdue = isOverdue(task);

  li.innerHTML = `
    <div class="task-check-wrap">
      <div class="task-check${task.completed ? ' done' : ''}" role="checkbox" aria-checked="${task.completed}" aria-label="Mark complete" tabindex="0" data-id="${task.id}"></div>
    </div>
    <div class="task-body">
      <p class="task-name">${escapeHtml(task.name)}</p>
      <div class="task-meta">
        <span class="task-meta-chip chip-cat" data-cat="${task.category}">${catIcon(task.category)} ${capitalize(task.category)}</span>
        ${dt ? `<span class="task-meta-chip${overdue ? ' chip-overdue' : ''}">📅 ${dt}${overdue ? ' · Overdue' : ''}</span>` : ''}
        ${task.reminder && task.time ? `<span class="task-meta-chip">🔔</span>` : ''}
        <span class="task-meta-chip" style="background:${priColor(task.priority, 0.1)};color:${priColor(task.priority)};border-color:${priColor(task.priority, 0.25)}">${priDot(task.priority)} ${capitalize(task.priority)}</span>
      </div>
    </div>
    <div class="task-actions">
      <button class="task-btn task-btn--edit"   data-id="${task.id}" title="Edit task"   aria-label="Edit task">✏️</button>
      <button class="task-btn task-btn--delete" data-id="${task.id}" title="Delete task" aria-label="Delete task">🗑</button>
    </div>
  `;

  return li;
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.appendChild(document.createTextNode(str));
  return d.innerHTML;
}
function catIcon(cat) {
  return { personal: '👤', work: '💼', health: '💪', shopping: '🛒', finance: '💰' }[cat] || '📌';
}
function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function priColor(p, alpha = 1) {
  const map = { high: `rgba(239,68,68,${alpha})`, medium: `rgba(245,158,11,${alpha})`, low: `rgba(16,185,129,${alpha})` };
  return map[p] || map.medium;
}
function priDot(p) { return { high: '🔴', medium: '🟡', low: '🟢' }[p] || '⚪'; }

// ─── Render All Tasks ─────────────────────────────────────
function render() {
  const filtered = getFilteredTasks();

  taskList.innerHTML = '';

  if (filtered.length === 0) {
    emptyState.classList.remove('hidden');
  } else {
    emptyState.classList.add('hidden');
    filtered.forEach(task => {
      taskList.appendChild(createTaskEl(task));
    });
  }

  updateStats();
}

// ─── Stats & Progress ─────────────────────────────────────
function updateStats() {
  const total = tasks.length;
  const completed = tasks.filter(t => t.completed).length;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  completedCount.textContent = completed;
  totalCount.textContent = total;
  progressBar.style.width = `${pct}%`;
  progressPercent.textContent = `${pct}%`;

  // Category stats
  const cats = {};
  tasks.forEach(t => {
    if (!cats[t.category]) cats[t.category] = { total: 0, done: 0 };
    cats[t.category].total++;
    if (t.completed) cats[t.category].done++;
  });
  categoryStats.innerHTML = Object.entries(cats)
    .map(([cat, { total, done }]) => `
      <span class="cat-stat">
        <span class="cat-dot" style="background:${CAT_COLORS[cat]}"></span>
        ${capitalize(cat)} ${done}/${total}
      </span>
    `).join('');
}

// ─── Event Delegation ─────────────────────────────────────
taskList.addEventListener('click', e => {
  const el = e.target;

  // Toggle complete
  const check = el.closest('.task-check');
  if (check) {
    const id = check.dataset.id;
    toggleTask(id);
    render();
    return;
  }

  // Edit
  const editBtn = el.closest('.task-btn--edit');
  if (editBtn) {
    openEditModal(editBtn.dataset.id);
    return;
  }

  // Delete
  const delBtn = el.closest('.task-btn--delete');
  if (delBtn) {
    const id = delBtn.dataset.id;
    const el2 = document.querySelector(`.task-item[data-id="${id}"]`);
    if (el2) {
      el2.classList.add('removing');
      el2.addEventListener('animationend', () => { deleteTask(id); render(); }, { once: true });
      setTimeout(() => { deleteTask(id); render(); }, 400);
    }
    return;
  }
});

// Keyboard support for checkboxes
taskList.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    const check = e.target.closest('.task-check');
    if (check) { e.preventDefault(); toggleTask(check.dataset.id); render(); }
  }
});

// ─── Add Task Form ────────────────────────────────────────
taskForm.addEventListener('submit', e => {
  e.preventDefault();
  const name = taskInput.value.trim();
  if (!name) return;

  addTask({
    name,
    date: taskDate.value,
    time: taskTime.value,
    priority: taskPriority.value,
    category: taskCategory.value,
    reminder: taskReminder.checked,
  });

  taskForm.reset();
  taskDate.value = getTodayStr(); // default to today
  render();

  // Brief button feedback
  const btn = document.getElementById('add-btn');
  btn.textContent = '✓ Added!';
  btn.style.background = 'linear-gradient(135deg,#10b981,#34d399)';
  setTimeout(() => {
    btn.innerHTML = '<span class="btn-icon">+</span> Add Task';
    btn.style.background = '';
  }, 1400);
});

// ─── Filter Tabs ──────────────────────────────────────────
filterTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    filterTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    activeFilter = tab.dataset.filter;
    render();
  });
});

// ─── Search ───────────────────────────────────────────────
searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  render();
});

// ─── Sort ─────────────────────────────────────────────────
sortSelect.addEventListener('change', () => {
  sortBy = sortSelect.value;
  render();
});

// ─── Edit Modal ───────────────────────────────────────────
function openEditModal(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  editingId = id;
  editId.value = id;
  editName.value = task.name;
  editDate.value = task.date;
  editTime.value = task.time;
  editPriority.value = task.priority;
  editCategory.value = task.category;
  editReminder.checked = task.reminder;
  editModal.classList.add('open');
}

function closeEditModal() {
  editModal.classList.remove('open');
  editingId = null;
}

modalClose.addEventListener('click', closeEditModal);
editModal.addEventListener('click', e => { if (e.target === editModal) closeEditModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeEditModal(); });

editForm.addEventListener('submit', e => {
  e.preventDefault();
  if (!editingId) return;
  updateTask(editingId, {
    name: editName.value.trim(),
    date: editDate.value,
    time: editTime.value,
    priority: editPriority.value,
    category: editCategory.value,
    reminder: editReminder.checked,
  });
  closeEditModal();
  render();
});

// ─── Overdue Pulse Check ──────────────────────────────────
function checkOverdue() {
  const items = document.querySelectorAll('.task-item');
  items.forEach(el => {
    const id = el.dataset.id;
    const task = tasks.find(t => t.id === id);
    if (task && isOverdue(task)) {
      el.style.borderColor = 'rgba(239,68,68,0.40)';
    }
  });
}

// ─── Init ─────────────────────────────────────────────────
function init() {
  loadTasks();
  initTheme();

  // Default date to today
  taskDate.value = getTodayStr();

  // If no tasks loaded, seed with a welcome task
  if (tasks.length === 0) {
    addTask({
      name: '👋 Welcome to DayFlow! Click the checkbox to complete a task.',
      date: getTodayStr(),
      priority: 'low',
      category: 'personal',
      reminder: false,
    });
  }

  render();
  scheduleAllReminders();
  updateDateDisplay();

  // Live clock
  setInterval(updateDateDisplay, 30000);
  // Overdue check every minute
  setInterval(() => { render(); checkOverdue(); }, 60000);

  // Request notification permission on load
  if ('Notification' in window && Notification.permission === 'default') {
    setTimeout(() => Notification.requestPermission(), 3000);
  }
}

init();
