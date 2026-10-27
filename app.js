// ---- Supabase setup ----
const SUPABASE_URL = 'https://hmxjngqxmesqixuxmoel.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhteGpuZ3F4bWVzcWl4dXhtb2VsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQzMzk3NzksImV4cCI6MjA5OTkxNTc3OX0.CVnN_SF81KXbC_1xIWPQRLuzUZE9Ue9NRhAQj5uKRCk';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const syncDot = document.getElementById('syncDot');
function setSync(state) {
  syncDot.classList.remove('ok', 'err');
  if (state) syncDot.classList.add(state);
}

let goals = [];
let tasks = [];
let currentMode = 'personal';
let allMode = false;

// ---- Work categories ----
const CATEGORIES = [
  { id: 'todo', label: 'To-do' },
  { id: 'ticket', label: 'Ticket' },
  { id: 'proposal', label: 'Proposal' }
];
let activeCat = 'all';

function catOf(t) {
  const c = t.category;
  if (c === 'reachout') return 'ticket';
  return CATEGORIES.some(x => x.id === c) ? c : 'todo';
}
function catRank(t) {
  if (t.timeframe !== 'work_now') return 0;
  return CATEGORIES.findIndex(c => c.id === catOf(t));
}

// ---- Date helpers ----
function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function tomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function weekStartStr() {
  const d = new Date();
  const dow = d.getDay(); // 0 = Sunday, 1 = Monday...
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diffToMonday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ---- Load data ----
async function loadAll() {
  setSync(null);
  try {
    const [{ data: g, error: ge }, { data: t, error: te }, { data: s, error: se }] = await Promise.all([
      sb.from('goals').select('*').order('created_at', { ascending: true }),
      sb.from('tasks').select('*').order('created_at', { ascending: true }),
      sb.from('app_settings').select('*').eq('id', 1).single()
    ]);
    if (ge || te) throw ge || te;
    goals = g || [];
    tasks = t || [];
    setSync('ok');
    if (!se && s) applyMode(s.mode, false);
    renderAll();
  } catch (err) {
    console.error(err);
    setSync('err');
  }
}

async function setModeRemote(mode) {
  const { error } = await sb.from('app_settings').update({ mode }).eq('id', 1);
  if (error) { console.error(error); setSync('err'); }
}

// ---- Rendering ----
function renderAll() {
  populateGoalLinks();
  renderTaskList('daily', 'todayList', 'todayEmpty', t => t.due_date === todayStr() || (!t.done && t.due_date && t.due_date < todayStr()));
  renderTaskList('daily', 'tomorrowList', 'tomorrowEmpty', t => t.due_date === tomorrowStr());
  renderTaskList('weekly', 'weekList', 'weekEmpty', t => !t.due_date || t.due_date === weekStartStr() || (!t.done && t.due_date < weekStartStr()));
  renderTaskList('monthly', 'monthList', 'monthEmpty');
  renderWork();
  renderTaskList('work_later', 'worklaterList', 'worklaterEmpty');
  renderGoals();
  document.getElementById('todayDate').textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  const tmrw = new Date();
  tmrw.setDate(tmrw.getDate() + 1);
  document.getElementById('tomorrowDate').textContent = tmrw.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function renderWork() {
  const open = tasks.filter(t => t.timeframe === 'work_now' && !t.done);
  const counts = { all: open.length };
  CATEGORIES.forEach(c => { counts[c.id] = open.filter(t => catOf(t) === c.id).length; });

  const chips = [{ id: 'all', label: 'All' }, ...CATEGORIES];
  document.getElementById('workChips').innerHTML = chips.map(c => `
    <button class="chip chip-${c.id} ${activeCat === c.id ? 'active' : ''}" data-cat="${c.id}" aria-pressed="${activeCat === c.id}">${c.label}${counts[c.id] ? ` <span class="chip-count">${counts[c.id]}</span>` : ''}</button>`).join('');

  renderTaskList('work_now', 'worknowList', 'worknowEmpty', t => activeCat === 'all' || catOf(t) === activeCat);

  const label = (CATEGORIES.find(c => c.id === activeCat) || {}).label;
  document.getElementById('worknowEmpty').textContent =
    activeCat === 'all' ? 'Nothing queued up right now.' : `Nothing under ${label}.`;
}

function populateCategorySelect() {
  const sel = document.getElementById('worknowCategory');
  sel.innerHTML = CATEGORIES.map(c => `<option value="${c.id}">Category: ${c.label}</option>`).join('');
}

function populateGoalLinks() {
  ['today', 'tomorrow', 'week', 'month'].forEach(view => {
    const sel = document.getElementById(view + 'GoalLink');
    const current = sel.value;
    sel.innerHTML = '<option value="">No linked goal</option>' +
      goals.map(g => `<option value="${g.id}">${escapeHtml(g.title)}</option>`).join('');
    sel.value = current;
  });
}

function renderTaskList(timeframe, listId, emptyId, extraFilter) {
  const list = document.getElementById(listId);
  const empty = document.getElementById(emptyId);
  let items = tasks.filter(t => t.timeframe === timeframe);
  if (extraFilter) items = items.filter(extraFilter);
  items = items.slice().sort((a, b) => (a.done - b.done) || (catRank(a) - catRank(b)) || a.created_at.localeCompare(b.created_at));

  list.innerHTML = items.map(t => taskItemHtml(t)).join('');
  empty.classList.toggle('show', items.length === 0);

  list.querySelectorAll('.check').forEach(el => {
    el.addEventListener('click', () => toggleTask(el.dataset.id));
  });
  list.querySelectorAll('.task-del').forEach(el => {
    el.addEventListener('click', () => deleteTask(el.dataset.id));
  });
  list.querySelectorAll('.task-edit').forEach(el => {
    el.addEventListener('click', () => startEditTask(el.dataset.id));
  });
}

function startEditTask(id) {
  const titleEl = document.querySelector(`.task-title[data-id="${id}"]`);
  if (!titleEl) return;
  const t = tasks.find(t => t.id === id);
  if (!t) return;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'task-edit-input';
  input.value = t.title;
  input.maxLength = 140;

  // Work items also get a category picker while editing
  let catSel = null;
  let box = input;
  if (t.timeframe === 'work_now') {
    catSel = document.createElement('select');
    catSel.className = 'task-edit-cat';
    catSel.setAttribute('aria-label', 'Category');
    catSel.innerHTML = CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('');
    catSel.value = catOf(t);
    box = document.createElement('div');
    box.className = 'task-edit-wrap';
    box.append(input, catSel);
  }

  titleEl.replaceWith(box);
  input.focus();
  input.select();

  let finished = false;
  const finish = (save) => {
    if (finished) return;
    finished = true;
    if (save) {
      const newTitle = input.value.trim();
      if (newTitle && newTitle !== t.title) {
        t.title = newTitle;
        updateTaskTitle(id, newTitle);
      }
      if (catSel && catSel.value !== catOf(t)) {
        t.category = catSel.value;
        updateTaskCategory(id, catSel.value);
      }
    }
    renderAll();
  };

  // Save when focus leaves the edit box entirely (tapping the picker keeps it open)
  box.addEventListener('focusout', () => {
    setTimeout(() => { if (!box.contains(document.activeElement)) finish(true); }, 150);
  });
  if (catSel) catSel.addEventListener('change', () => finish(true));
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
}

function taskItemHtml(t) {
  const goal = goals.find(g => g.id === t.goal_id);
  const overdue = !t.done && t.due_date && (
    (t.timeframe === 'daily' && t.due_date < todayStr()) ||
    (t.timeframe === 'weekly' && t.due_date < weekStartStr())
  );
  const catClass = t.timeframe === 'work_now' ? `cat cat-${catOf(t)}` : '';
  return `
    <li class="task-item ${t.done ? 'done' : ''} ${catClass}">
      <div class="check ${t.done ? 'done' : ''}" data-id="${t.id}"></div>
      <div class="task-body" data-id="${t.id}">
        <div class="task-title" data-id="${t.id}">${escapeHtml(t.title)}</div>
        ${goal ? `<span class="task-goal-tag">${escapeHtml(goal.title)}</span>` : ''}
        ${overdue ? `<span class="task-overdue-tag">carried over</span>` : ''}
      </div>
      <button class="task-edit" data-id="${t.id}" aria-label="Edit">✎</button>
      <button class="task-del" data-id="${t.id}" aria-label="Delete">×</button>
    </li>`;
}

function renderGoals() {
  const list = document.getElementById('goalList');
  const empty = document.getElementById('goalEmpty');
  empty.classList.toggle('show', goals.length === 0);

  list.innerHTML = goals.map(g => {
    const linked = tasks.filter(t => t.goal_id === g.id);
    const doneCount = linked.filter(t => t.done).length;
    const pct = linked.length ? Math.round((doneCount / linked.length) * 100) : 0;
    const linkedHtml = linked.length
      ? `<div class="goal-linked-tasks">${linked.map(t => `
          <div class="goal-linked-task ${t.done ? 'done' : ''}">
            <span class="tf-badge">${t.timeframe}</span>
            <span>${escapeHtml(t.title)}</span>
          </div>`).join('')}</div>`
      : '';
    return `
      <li class="goal-card">
        <div class="goal-card-head">
          <span class="goal-title" data-id="${g.id}">${escapeHtml(g.title)}</span>
          <span class="goal-card-actions">
            <button class="task-edit" data-id="${g.id}" data-goal="1" aria-label="Edit goal">✎</button>
            <button class="task-del" data-id="${g.id}" data-goal="1" aria-label="Delete goal">×</button>
          </span>
        </div>
        <div class="goal-progress-track"><div class="goal-progress-fill" style="width:${pct}%"></div></div>
        <div class="goal-progress-label">${doneCount} / ${linked.length} steps complete</div>
        ${linkedHtml}
      </li>`;
  }).join('');

  list.querySelectorAll('.task-del[data-goal]').forEach(el => {
    el.addEventListener('click', () => deleteGoal(el.dataset.id));
  });
  list.querySelectorAll('.task-edit[data-goal]').forEach(el => {
    el.addEventListener('click', () => startEditGoal(el.dataset.id));
  });
}

function startEditGoal(id) {
  const titleEl = document.querySelector(`.goal-title[data-id="${id}"]`);
  if (!titleEl) return;
  const g = goals.find(g => g.id === id);
  if (!g) return;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'task-edit-input';
  input.value = g.title;
  input.maxLength = 140;
  titleEl.replaceWith(input);
  input.focus();
  input.select();

  const commit = () => {
    const newTitle = input.value.trim();
    if (newTitle && newTitle !== g.title) {
      g.title = newTitle;
      updateGoalTitle(id, newTitle);
    }
    renderAll();
  };
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') { input.removeEventListener('blur', commit); renderAll(); }
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ---- Mutations ----
async function addTask(timeframe, title, goalId, dueDate, category) {
  if (!title.trim()) return;
  const row = { title: title.trim(), timeframe, goal_id: goalId || null, due_date: dueDate || null, done: false };
  if (category) row.category = category; // only work items send this, so personal adds never depend on the new column
  const { data, error } = await sb.from('tasks').insert(row).select().single();
  if (error) { console.error(error); setSync('err'); return; }
  tasks.push(data);
  renderAll();
}

async function updateTaskTitle(id, title) {
  const { error } = await sb.from('tasks').update({ title }).eq('id', id);
  if (error) { console.error(error); setSync('err'); }
}

async function updateTaskCategory(id, category) {
  const { error } = await sb.from('tasks').update({ category }).eq('id', id);
  if (error) { console.error(error); setSync('err'); }
}

async function updateGoalTitle(id, title) {
  const { error } = await sb.from('goals').update({ title }).eq('id', id);
  if (error) { console.error(error); setSync('err'); }
}

async function toggleTask(id) {
  const t = tasks.find(t => t.id === id);
  if (!t) return;
  t.done = !t.done;
  renderAll();
  const { error } = await sb.from('tasks').update({ done: t.done }).eq('id', id);
  if (error) { console.error(error); setSync('err'); }
}

async function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  renderAll();
  const { error } = await sb.from('tasks').delete().eq('id', id);
  if (error) { console.error(error); setSync('err'); }
}

async function addGoal(title) {
  if (!title.trim()) return;
  const { data, error } = await sb.from('goals').insert({ title: title.trim() }).select().single();
  if (error) { console.error(error); setSync('err'); return; }
  goals.push(data);
  renderAll();
}

async function deleteGoal(id) {
  goals = goals.filter(g => g.id !== id);
  tasks.forEach(t => { if (t.goal_id === id) t.goal_id = null; });
  renderAll();
  const { error } = await sb.from('goals').delete().eq('id', id);
  if (error) { console.error(error); setSync('err'); }
}

// ---- Wiring: add rows ----
document.getElementById('todayAdd').addEventListener('click', () => {
  const input = document.getElementById('todayInput');
  const goalId = document.getElementById('todayGoalLink').value;
  addTask('daily', input.value, goalId, todayStr());
  input.value = '';
});
document.getElementById('todayInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('todayAdd').click(); });

document.getElementById('tomorrowAdd').addEventListener('click', () => {
  const input = document.getElementById('tomorrowInput');
  const goalId = document.getElementById('tomorrowGoalLink').value;
  addTask('daily', input.value, goalId, tomorrowStr());
  input.value = '';
});
document.getElementById('tomorrowInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('tomorrowAdd').click(); });

document.getElementById('weekAdd').addEventListener('click', () => {
  const input = document.getElementById('weekInput');
  const goalId = document.getElementById('weekGoalLink').value;
  addTask('weekly', input.value, goalId, weekStartStr());
  input.value = '';
});
document.getElementById('weekInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('weekAdd').click(); });

document.getElementById('monthAdd').addEventListener('click', () => {
  const input = document.getElementById('monthInput');
  const goalId = document.getElementById('monthGoalLink').value;
  addTask('monthly', input.value, goalId, null);
  input.value = '';
});
document.getElementById('monthInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('monthAdd').click(); });

document.getElementById('goalAdd').addEventListener('click', () => {
  const input = document.getElementById('goalInput');
  addGoal(input.value);
  input.value = '';
});
document.getElementById('goalInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('goalAdd').click(); });

document.getElementById('worknowAdd').addEventListener('click', () => {
  const input = document.getElementById('worknowInput');
  addTask('work_now', input.value, null, null, document.getElementById('worknowCategory').value);
  input.value = '';
});

// Filter chips: tapping one filters the list and makes it the default category for new items
document.getElementById('workChips').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  activeCat = chip.dataset.cat;
  if (activeCat !== 'all') document.getElementById('worknowCategory').value = activeCat;
  renderWork();
});
document.getElementById('worknowInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('worknowAdd').click(); });

document.getElementById('worklaterAdd').addEventListener('click', () => {
  const input = document.getElementById('worklaterInput');
  addTask('work_later', input.value, null, null);
  input.value = '';
});
document.getElementById('worklaterInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('worklaterAdd').click(); });

// ---- Mode switching ----
function applyMode(mode, resetAll) {
  currentMode = mode;

  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('hidden-tab', t.dataset.mode !== mode);
  });

  if (resetAll) {
    allMode = false;
    document.body.classList.remove('all-mode');
    viewToggle.classList.remove('active');
  }
  document.getElementById('tabs').classList.toggle('hidden', allMode);

  if (allMode) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.dataset.mode === mode));
  } else {
    const firstTab = document.querySelector(`#tabs .tab[data-mode="${mode}"]`);
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    firstTab.classList.add('active');
    document.getElementById('view-' + firstTab.dataset.view).classList.add('active');
  }
}

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    applyMode(btn.dataset.mode, true);
    setModeRemote(btn.dataset.mode);
  });
});

// ---- Tab switching ----
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    if (tab.dataset.mode !== currentMode) return;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const view = tab.dataset.view;
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.dataset.view === view));
  });
});

// ---- All-mode toggle ----
const viewToggle = document.getElementById('viewToggle');
viewToggle.addEventListener('click', () => {
  allMode = !allMode;
  document.body.classList.toggle('all-mode', allMode);
  document.getElementById('tabs').classList.toggle('hidden', allMode);
  viewToggle.classList.toggle('active', allMode);
  if (allMode) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.dataset.mode === currentMode));
  } else {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const firstTab = document.querySelector(`#tabs .tab[data-mode="${currentMode}"]`);
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    firstTab.classList.add('active');
    document.getElementById('view-' + firstTab.dataset.view).classList.add('active');
  }
});

// ---- Init ----
populateCategorySelect();
applyMode(currentMode, false);
loadAll();
