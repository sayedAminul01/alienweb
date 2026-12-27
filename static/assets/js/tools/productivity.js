/* To-Do List & Focus Timer: tasks with priorities and due dates, a Pomodoro focus timer, a distraction-free focus mode,
 * and tracking of focus time, daily goals, streaks and weekly progress. Everything is saved in this browser (localStorage). */
(() => {
  const { h, ic, $, $$ } = AT;
  const KEY = 'todo';                                   // stored as localStorage "at-todo"
  const DEF = { focus: 25, short: 5, long: 15, every: 4, goal: 5, sound: true, autoBreak: false, notify: false };
  const MODES = { focus: 'Focus', short: 'Short break', long: 'Long break' };
  const PRI = { high: ['High', 3], med: ['Medium', 2], low: ['Low', 1] };
  const pad = n => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (k, n) => { const [y, m, d] = k.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };
  const clock = s => { s = Math.max(0, Math.round(s)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
  const dur = s => { s = Math.round(s || 0); if (s < 60) return s ? '<1m' : '0m'; const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60); return hh ? `${hh}h ${mm}m` : `${mm}m`; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const shortDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
  // SVG progress ring (r = 45 in a 100×100 box)
  const RING = 2 * Math.PI * 45;
  const ring = cls => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('class', 'td-ring ' + (cls || ''));
    s.innerHTML = `<defs><linearGradient id="tdg-${cls}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs><circle class="td-ring-bg" cx="50" cy="50" r="45"/><circle class="td-ring-fg" cx="50" cy="50" r="45" stroke="url(#tdg-${cls})" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/>`;
    s.set = f => { s.lastChild.setAttribute('stroke-dashoffset', String(RING * (1 - Math.max(0, Math.min(1, f))))); };
    return s;
  };

  AT.tool('todo-list', root => {
    // ------------------------------------------------------------------ state
    const saved = AT.store.get(KEY, null) || {};
    const st = { tasks: Array.isArray(saved.tasks) ? saved.tasks : [], S: { ...DEF, ...(saved.settings || {}) }, log: saved.log || {},
      T: { mode: 'focus', left: 0, running: false, end: 0, last: 0, taskId: null, cycle: 0, ...(saved.timer || {}) } };
    const { S, log, T } = st;
    const len = m => Math.max(1, +S[m] || DEF[m]) * 60;
    if (!T.left) T.left = len(T.mode);
    let filter = 'all', sort = AT.store.get('todo-sort', 'manual'), editing = null, undo = null;
    const today = () => dayKey();
    const day = k => (log[k] = log[k] || { done: 0, focus: 0, pomos: 0 });
    const save = () => AT.store.set(KEY, { tasks: st.tasks, settings: S, log, timer: T });
    const saveSoon = AT.debounce(save, 1500);
    const byId = id => st.tasks.find(t => t.id === id);

    // Tasks sent over from the old app at todo.alienweb.in (#import=…)
    const m = location.hash.match(/^#import=(.+)$/);
    if (m) {
      try {
        const old = JSON.parse(decodeURIComponent(m[1])); let n = 0;
        for (const o of Array.isArray(old) ? old : []) {
          const id = 'aw-' + o.id; if (!o.text || byId(id)) continue;
          st.tasks.push({ id, text: String(o.text).slice(0, 300), done: !!o.completed, pri: o.priority === 'high' ? 'high' : o.priority === 'low' ? 'low' : 'med', due: /^\d{4}-\d\d-\d\d$/.test(o.dueDate || '') ? o.dueDate : null,
            est: 0, pomos: 0, spent: 0, created: o.createdAt || new Date().toISOString(), doneAt: o.completed ? (o.completedAt || new Date().toISOString()) : null });
          n++;
        }
        save(); setTimeout(() => AT.toast(n ? `Moved ${n} task${n > 1 ? 's' : ''} from aW Todo. Welcome back!` : 'Your aW Todo tasks are already here.'), 400);
      } catch { setTimeout(() => AT.toast('Could not read the tasks from aW Todo.', 'err'), 400); }
      history.replaceState(null, '', location.pathname + location.search);
    }

    // ------------------------------------------------------------------ layout
    const goalRing = ring('goal'), timerRing = ring('timer');
    const stat = (icon, label) => { const v = h('b'), sub = h('small'); return { el: h('div', { class: 'td-stat' }, h('span', { class: 'td-si', html: ic(icon) }), h('div', null, h('span', { class: 'td-sl' }, label), v, sub)), v, sub }; };
    const sFocus = stat('timer', 'Focus today'), sStreak = stat('flame', 'Streak'), sOpen = stat('list-checks', 'Open tasks');
    const goalTxt = h('b'), goalSub = h('small');
    const stats = h('div', { class: 'td-stats' },
      h('div', { class: 'td-stat td-goal' }, h('div', { class: 'td-ringwrap' }, goalRing, h('span', { class: 'td-ringtxt' }, goalTxt)), h('div', null, h('span', { class: 'td-sl' }, "Today's goal"), goalSub)),
      sFocus.el, sStreak.el, sOpen.el);

    // add form
    const inText = h('input', { class: 'inp td-in', type: 'text', placeholder: 'What do you need to do?', maxlength: 300, 'aria-label': 'New task', enterkeyhint: 'done' });
    const inPri = h('select', { class: 'inp', 'aria-label': 'Priority' }, ...Object.entries(PRI).map(([v, [l]]) => h('option', { value: v, selected: v === 'med' }, l)));
    const inDue = h('input', { class: 'inp', type: 'date', 'aria-label': 'Due date' });
    const inEst = h('select', { class: 'inp', 'aria-label': 'Focus sessions needed' }, h('option', { value: '0' }, 'Sessions: –'), ...[1, 2, 3, 4, 5, 6, 8].map(n => h('option', { value: String(n) }, `${n} × ${S.focus} min`)));
    const addBtn = h('button', { class: 'btn btn-p', type: 'submit', html: ic('plus') + ' Add task' });
    const form = h('form', { class: 'td-add', onsubmit: e => { e.preventDefault(); addTask(); } }, inText, h('div', { class: 'td-addopts' }, inPri, inDue, inEst, addBtn));
    const quick = h('div', { class: 'td-quick' }, ...[['Today', 0], ['Tomorrow', 1], ['Next week', 7]].map(([l, n]) => h('button', { type: 'button', class: 'td-chip', onclick: () => { inDue.value = addDays(today(), n); inText.focus(); } }, ic('calendar'), ' ' + l)));

    // filters + list
    const tabs = h('div', { class: 'td-tabs', role: 'tablist' });
    const sortSel = h('select', { class: 'inp td-sort', 'aria-label': 'Sort tasks', onchange: () => { sort = sortSel.value; AT.store.set('todo-sort', sort); renderList(); } },
      h('option', { value: 'manual' }, 'My order'), h('option', { value: 'pri' }, 'Priority'), h('option', { value: 'due' }, 'Due date'));
    sortSel.value = sort;
    const list = h('ul', { class: 'td-list' }), empty = h('div', { class: 'td-empty' }), undoBar = h('div', { class: 'td-undo', hidden: true });
    const clearDone = h('button', { type: 'button', class: 'btn btn-s', html: ic('trash-2') + ' Clear completed', onclick: () => { const n = st.tasks.filter(t => t.done).length; if (!n || !confirm(`Delete ${n} completed task${n > 1 ? 's' : ''}?`)) return; st.tasks = st.tasks.filter(t => !t.done); save(); renderAll(); } });

    // timer panel
    const modeTabs = h('div', { class: 'td-modes', role: 'tablist', 'aria-label': 'Timer mode' }, ...Object.entries(MODES).map(([k, l]) => h('button', { type: 'button', 'data-m': k, onclick: () => { if (T.running && !confirm('Stop the running timer?')) return; setMode(k); } }, l)));
    const tTime = h('div', { class: 'td-time', 'aria-live': 'off' }), tMode = h('div', { class: 'td-tmode' }), tDots = h('div', { class: 'td-dots', 'aria-hidden': 'true' });
    const playBtn = h('button', { type: 'button', class: 'td-play', 'aria-label': 'Start timer', onclick: () => (T.running ? pause() : start()) });
    const resetBtn = h('button', { type: 'button', class: 'ibtn', 'aria-label': 'Reset timer', title: 'Reset', html: ic('rotate-ccw'), onclick: reset });
    const skipBtn = h('button', { type: 'button', class: 'ibtn', 'aria-label': 'Skip to next', title: 'Skip', html: ic('skip-forward'), onclick: skip });
    const taskSel = h('select', { class: 'inp', 'aria-label': 'Task you are focusing on', onchange: () => { T.taskId = taskSel.value || null; save(); paintFocusTask(); renderList(); } });
    const focusBtn = h('button', { type: 'button', class: 'btn td-focusbtn', html: ic('focus') + ' Focus mode', onclick: () => openFocus() });
    const announce = h('div', { class: 'sr-only', 'aria-live': 'polite' });
    const pill = h('button', { type: 'button', class: 'td-pill', hidden: true, 'aria-label': 'Open focus mode', onclick: () => openFocus() });
    let cardVisible = true;
    const timerCard = h('section', { class: 'td-timer', 'aria-label': 'Focus timer' }, modeTabs,
      h('div', { class: 'td-ringwrap big' }, timerRing, h('div', { class: 'td-ringtxt' }, tTime, tMode, tDots)),
      h('div', { class: 'td-ctrls' }, resetBtn, playBtn, skipBtn),
      h('label', { class: 'field' }, h('span', null, 'Working on'), taskSel), focusBtn, announce);

    // settings
    const sf = AT.fields([
      { n: 'focus', t: 'number', l: 'Focus (minutes)', v: S.focus, min: 1, max: 120 },
      { n: 'short', t: 'number', l: 'Short break (minutes)', v: S.short, min: 1, max: 60 },
      { n: 'long', t: 'number', l: 'Long break (minutes)', v: S.long, min: 1, max: 90 },
      { n: 'every', t: 'number', l: 'Long break after … sessions', v: S.every, min: 2, max: 10 },
      { n: 'goal', t: 'number', l: 'Daily goal (tasks)', v: S.goal, min: 1, max: 50 },
      { n: 'sound', t: 'check', l: 'Play a sound when a timer ends', v: S.sound, w: 1 },
      { n: 'autoBreak', t: 'check', l: 'Start the next timer automatically', v: S.autoBreak, w: 1 },
      { n: 'notify', t: 'check', l: 'Show a notification when a timer ends', v: S.notify, w: 1 },
    ], v => {
      const was = S.notify; Object.assign(S, { ...v, focus: clamp(v.focus, 1, 120), short: clamp(v.short, 1, 60), long: clamp(v.long, 1, 90), every: clamp(v.every, 2, 10), goal: clamp(v.goal, 1, 50) });
      if (S.notify && !was && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      if (!T.running) T.left = len(T.mode);
      save(); paintTimer(); renderStats();
    });
    function clamp(v, a, b) { return Math.min(b, Math.max(a, Math.round(+v || a))); }
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => importFile(fileIn.files[0]) });
    const data = h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '10px' } },
      h('button', { type: 'button', class: 'btn btn-s', html: ic('download') + ' Back up (JSON)', onclick: exportJson }),
      h('button', { type: 'button', class: 'btn btn-s', html: ic('upload') + ' Restore backup', onclick: () => fileIn.click() }),
      h('button', { type: 'button', class: 'btn btn-s', html: ic('download') + ' Tasks as text', onclick: exportText }), fileIn);
    const settings = h('details', { class: 'td-settings' }, h('summary', { html: ic('settings') + ' Timer settings & backup' }), sf.el, data);

    // progress
    const week = h('div', { class: 'td-week' }), totals = h('p', { class: 'td-totals' });
    const progress = h('section', { class: 'td-card td-progress', 'aria-label': 'Your progress' }, h('h3', { html: ic('chart-column') + ' Last 7 days' }), week, totals);

    root.replaceChildren(h('div', { class: 'td' }, stats,
      h('div', { class: 'td-grid' },
        h('div', { class: 'td-main' }, h('section', { class: 'td-card' }, form, quick), h('div', { class: 'td-bar' }, tabs, sortSel), list, empty, undoBar, h('div', { class: 'td-foot' }, clearDone)),
        h('aside', { class: 'td-side' }, timerCard, settings)),
      progress), pill);
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { cardVisible = e.isIntersecting; paintTimer(); }).observe(timerCard);

    // ------------------------------------------------------------------ tasks
    function addTask() {
      const text = inText.value.trim(); if (!text) { inText.focus(); return; }
      st.tasks.unshift({ id: uid(), text, done: false, pri: inPri.value, due: inDue.value || null, est: +inEst.value || 0, pomos: 0, spent: 0, created: new Date().toISOString(), doneAt: null });
      inText.value = ''; inDue.value = ''; inEst.value = '0'; inPri.value = 'med';
      if (filter === 'done') filter = 'all';
      save(); renderAll(); inText.focus(); AT.track();
    }
    function toggle(t) {
      t.done = !t.done;
      if (t.done) { t.doneAt = new Date().toISOString(); day(today()).done++; }
      else { const k = t.doneAt ? dayKey(new Date(t.doneAt)) : today(); if (log[k] && log[k].done > 0) log[k].done--; t.doneAt = null; }
      const d = day(today());
      if (t.done && d.done >= S.goal && !d.goal) { d.goal = 1; AT.toast(`Daily goal reached: ${d.done} tasks done today!`); }
      save(); renderAll();
    }
    function remove(t) {
      const i = st.tasks.indexOf(t); st.tasks.splice(i, 1); if (T.taskId === t.id) T.taskId = null;
      undo = { t, i }; save(); renderAll();
      undoBar.replaceChildren(h('span', null, `Deleted “${t.text.slice(0, 40)}${t.text.length > 40 ? '…' : ''}”`), h('button', { type: 'button', class: 'btn btn-s', onclick: () => { if (!undo) return; st.tasks.splice(undo.i, 0, undo.t); undo = null; undoBar.hidden = true; save(); renderAll(); } }, 'Undo'));
      undoBar.hidden = false; clearTimeout(remove.t); remove.t = setTimeout(() => { undoBar.hidden = true; undo = null; }, 7000);
    }
    const dueInfo = t => {
      if (!t.due) return null; const k = today();
      if (t.due < k && !t.done) return ['Overdue · ' + shortDate(t.due), 'late'];
      if (t.due === k) return ['Today', 'today'];
      if (t.due === addDays(k, 1)) return ['Tomorrow', ''];
      return [shortDate(t.due), ''];
    };
    const visible = () => {
      const k = today(); let a = st.tasks.slice();
      if (filter === 'today') a = a.filter(t => !t.done && t.due && t.due <= k);
      else if (filter === 'upcoming') a = a.filter(t => !t.done && t.due && t.due > k);
      else if (filter === 'done') a = a.filter(t => t.done).sort((x, y) => String(y.doneAt).localeCompare(String(x.doneAt)));
      if (filter !== 'done') {
        if (sort === 'pri') a.sort((x, y) => PRI[y.pri][1] - PRI[x.pri][1]);
        else if (sort === 'due') a.sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999'));
        if (filter === 'all') a.sort((x, y) => x.done - y.done);   // stable: open tasks first
      }
      return a;
    };
    function renderTabs() {
      const k = today(), open = st.tasks.filter(t => !t.done);
      const n = { all: st.tasks.length, today: open.filter(t => t.due && t.due <= k).length, upcoming: open.filter(t => t.due && t.due > k).length, done: st.tasks.length - open.length };
      tabs.replaceChildren(...[['all', 'All'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['done', 'Done']].map(([f, l]) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': String(f === filter), class: f === filter ? 'on' : '', onclick: () => { filter = f; editing = null; renderList(); renderTabs(); } }, l, h('span', { class: 'td-n' }, String(n[f])))));
    }
    function row(t) {
      const due = dueInfo(t), cur = T.taskId === t.id, li = h('li', { class: `td-task p-${t.pri}${t.done ? ' done' : ''}${cur ? ' cur' : ''}`, 'data-id': t.id });
      if (editing === t.id) {
        const ti = h('input', { class: 'inp', value: t.text, maxlength: 300, 'aria-label': 'Task' });
        const pi = h('select', { class: 'inp', 'aria-label': 'Priority' }, ...Object.entries(PRI).map(([v, [l]]) => h('option', { value: v, selected: v === t.pri }, l)));
        const di = h('input', { class: 'inp', type: 'date', value: t.due || '', 'aria-label': 'Due date' });
        const ei = h('select', { class: 'inp', 'aria-label': 'Focus sessions needed' }, h('option', { value: '0' }, 'Sessions: –'), ...[1, 2, 3, 4, 5, 6, 8].map(n => h('option', { value: String(n), selected: n === t.est }, `${n} sessions`)));
        const done = () => { const v = ti.value.trim(); if (v) Object.assign(t, { text: v, pri: pi.value, due: di.value || null, est: +ei.value || 0 }); editing = null; save(); renderAll(); };
        ti.addEventListener('keydown', e => { if (e.key === 'Enter') done(); else if (e.key === 'Escape') { editing = null; renderList(); } });
        li.classList.add('editing');
        li.append(h('div', { class: 'td-edit' }, ti, h('div', { class: 'td-addopts' }, pi, di, ei, h('button', { type: 'button', class: 'btn btn-p btn-s', onclick: done }, 'Save'), h('button', { type: 'button', class: 'btn btn-s', onclick: () => { editing = null; renderList(); } }, 'Cancel'))));
        setTimeout(() => ti.focus(), 0); return li;
      }
      const dots = t.est ? h('span', { class: 'td-pomo', title: `${t.pomos} of ${t.est} focus sessions` }, ...Array.from({ length: Math.max(t.est, Math.min(t.pomos, 12)) }, (_, i) => h('i', { class: i < t.pomos ? 'on' : '' }))) : (t.pomos ? h('span', { class: 'td-meta', html: ic('timer') + ` ${t.pomos}` }) : null);
      li.append(
        sort === 'manual' && filter === 'all' && !t.done ? h('span', { class: 'td-grip', title: 'Drag to reorder', html: ic('grip-vertical') }) : h('span', { class: 'td-grip off' }),
        h('button', { type: 'button', class: 'td-check', role: 'checkbox', 'aria-checked': String(t.done), 'aria-label': (t.done ? 'Mark as not done: ' : 'Mark as done: ') + t.text, html: ic('check'), onclick: () => toggle(t) }),
        h('div', { class: 'td-body' },
          h('div', { class: 'td-text', ondblclick: () => { editing = t.id; renderList(); } }, t.text),
          h('div', { class: 'td-metas' }, h('span', { class: 'td-pri' }, PRI[t.pri][0]), due ? h('span', { class: 'td-due ' + due[1], html: ic('calendar') + ' ' + AT.esc(due[0]) }) : null, dots,
            t.spent >= 60 ? h('span', { class: 'td-meta', html: ic('clock') + ' ' + dur(t.spent) }) : null)),
        h('div', { class: 'td-acts' },
          !t.done ? h('button', { type: 'button', class: 'ibtn td-go', title: 'Focus on this task', 'aria-label': 'Focus on ' + t.text, html: ic('play'), onclick: () => { T.taskId = t.id; if (T.mode !== 'focus' && !T.running) setMode('focus'); paintTimer(); if (!T.running) start(); renderList(); } }) : null,
          h('button', { type: 'button', class: 'ibtn', title: 'Edit', 'aria-label': 'Edit ' + t.text, html: ic('pencil'), onclick: () => { editing = t.id; renderList(); } }),
          h('button', { type: 'button', class: 'ibtn', title: 'Delete', 'aria-label': 'Delete ' + t.text, html: ic('trash-2'), onclick: () => remove(t) })));
      return li;
    }
    function renderList() {
      const a = visible(); list.replaceChildren(...a.map(row));
      const msg = { all: ['Your list is empty', 'Add your first task above, then press ▶ to focus on it.'], today: ['Nothing due today', 'Tasks due today or overdue appear here.'], upcoming: ['Nothing planned', 'Give a task a future due date to see it here.'], done: ['No completed tasks yet', 'Tick a task when you finish it.'] }[filter];
      empty.hidden = a.length > 0; empty.replaceChildren(h('span', { html: ic(filter === 'done' ? 'award' : 'list-todo') }), h('b', null, msg[0]), h('span', null, msg[1]));
      clearDone.hidden = !st.tasks.some(t => t.done);
      // task picker in the timer
      const open = st.tasks.filter(t => !t.done);
      taskSel.replaceChildren(h('option', { value: '' }, open.length ? '— No task selected —' : '— Add a task first —'), ...open.map(t => h('option', { value: t.id, selected: t.id === T.taskId }, t.text.slice(0, 60))));
      if (T.taskId && !open.some(t => t.id === T.taskId)) taskSel.value = '';
    }
    AT.sortable(list, { item: '.td-task', handle: '.td-grip:not(.off)', onEnd: () => {
      const ids = $$('.td-task', list).map(li => li.dataset.id), pos = ids.map(id => st.tasks.findIndex(t => t.id === id)).sort((a, b) => a - b);
      const moved = ids.map(byId); pos.forEach((p, i) => { st.tasks[p] = moved[i]; }); save();
    } });

    // ------------------------------------------------------------------ timer
    function setMode(mode) { T.mode = mode; T.running = false; T.left = len(mode); save(); paintTimer(); }
    function start() {
      if (!T.left) T.left = len(T.mode);
      T.running = true; T.last = Date.now(); T.end = T.last + T.left * 1000; save(); paintTimer(); unlockAudio();
    }
    function pause() { tick(); T.running = false; save(); paintTimer(); }
    function reset() { if (T.running) tick(); T.running = false; T.left = len(T.mode); save(); paintTimer(); }
    function skip() { if (T.running) tick(); next(false); }
    function addFocus(sec) {
      if (!(sec > 0)) return; day(today()).focus += sec;
      const t = T.taskId && byId(T.taskId); if (t) t.spent = (t.spent || 0) + sec;
    }
    function next(counted) {
      let mode;
      if (T.mode === 'focus') { if (counted) { T.cycle++; } mode = counted && T.cycle % S.every === 0 ? 'long' : 'short'; }
      else mode = 'focus';
      setMode(mode);
      if (counted && S.autoBreak) start();
    }
    function finish() {
      const wasFocus = T.mode === 'focus';
      if (wasFocus) { day(today()).pomos++; const t = T.taskId && byId(T.taskId); if (t) t.pomos = (t.pomos || 0) + 1; }
      T.running = false; chime();
      const msg = wasFocus ? 'Focus session done. Time for a break!' : 'Break over. Ready to focus?';
      AT.toast(msg); announce.textContent = msg; notify(msg);
      if (wasFocus) next(true); else { setMode('focus'); if (S.autoBreak) start(); }
      renderAll();
    }
    function tick() {
      if (!T.running) return;
      const now = Date.now(), until = Math.min(now, T.end);
      if (T.mode === 'focus') addFocus((until - T.last) / 1000);
      T.last = until; T.left = Math.max(0, Math.ceil((T.end - now) / 1000));
      if (now >= T.end) finish(); else saveSoon();
    }
    const baseTitle = document.title;
    function paintTimer() {
      const total = len(T.mode), f = 1 - T.left / total;
      pill.hidden = !T.running || cardVisible || !!fm; pill.innerHTML = ic(T.mode === 'focus' ? 'timer' : 'zap') + ` <b>${clock(T.left)}</b> ${MODES[T.mode]}`;
      tTime.textContent = clock(T.left); tMode.textContent = MODES[T.mode];
      timerRing.set(f); timerCard.dataset.mode = T.mode;
      $$('button', modeTabs).forEach(b => b.classList.toggle('on', b.dataset.m === T.mode));
      playBtn.innerHTML = ic(T.running ? 'pause' : 'play'); playBtn.setAttribute('aria-label', T.running ? 'Pause timer' : 'Start timer');
      const inCycle = T.cycle % S.every; tDots.replaceChildren(...Array.from({ length: S.every }, (_, i) => h('i', { class: i < inCycle ? 'on' : '' })));
      document.title = T.running ? `${clock(T.left)} · ${MODES[T.mode]} – To-Do` : baseTitle;
      paintFocus();
    }
    setInterval(() => { if (T.running) { tick(); paintTimer(); if (T.mode === 'focus') renderStatsSoon(); } }, 500);
    document.addEventListener('visibilitychange', () => { if (T.running) { tick(); paintTimer(); } if (document.hidden) save(); });
    addEventListener('pagehide', () => { tick(); save(); });

    // sound + notification
    let ac;
    function unlockAudio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { /* no audio */ } }
    function chime() {
      if (!S.sound) return; unlockAudio(); if (!ac) return;
      [[660, 0], [880, 0.22], [1046, 0.44]].forEach(([fr, t]) => {
        const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + t; o.type = 'sine'; o.frequency.value = fr;
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.22, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
        o.connect(g).connect(ac.destination); o.start(at); o.stop(at + 0.55);
      });
    }
    function notify(msg) { try { if (S.notify && 'Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification('AlienWeb To-Do', { body: msg, icon: '/img/icon-192.png' }); } catch { /* */ } }

    // ------------------------------------------------------------------ focus mode (full-screen, nothing else on screen)
    let fm = null;
    function openFocus() {
      if (fm) return;
      const fr = ring('fm'), time = h('div', { class: 'td-time' }), mode = h('div', { class: 'td-tmode' }), task = h('div', { class: 'td-fmtask' });
      const play = h('button', { type: 'button', class: 'td-play', 'aria-label': 'Start or pause', onclick: () => (T.running ? pause() : start()) });
      const doneBtn = h('button', { type: 'button', class: 'btn td-fmdone', html: ic('circle-check') + ' Task done', onclick: () => { const t = T.taskId && byId(T.taskId); if (t && !t.done) { toggle(t); AT.toast('Nice work! Task completed.'); } } });
      const close = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); fm.el.remove(); fm = null; document.body.classList.remove('td-noscroll'); removeEventListener('keydown', key); };
      const key = e => { if (e.key === 'Escape' && !document.fullscreenElement) close(); };
      const el = h('div', { class: 'td-fm', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Focus mode' },
        h('div', { class: 'td-fmtop' }, h('span', { class: 'td-fmbrand', html: ic('focus') + ' Focus mode' }),
          h('div', { class: 'row', style: { gap: '6px' } },
            h('button', { type: 'button', class: 'ibtn', title: 'Full screen', 'aria-label': 'Full screen', html: ic('maximize'), onclick: () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.())?.catch?.(() => {}) }),
            h('button', { type: 'button', class: 'ibtn', title: 'Exit focus mode (Esc)', 'aria-label': 'Exit focus mode', html: ic('x'), onclick: () => close() }))),
        h('div', { class: 'td-fmmid' }, task, h('div', { class: 'td-ringwrap huge' }, fr, h('div', { class: 'td-ringtxt' }, time, mode)),
          h('div', { class: 'td-ctrls' }, h('button', { type: 'button', class: 'ibtn', 'aria-label': 'Reset', html: ic('rotate-ccw'), onclick: reset }), play, h('button', { type: 'button', class: 'ibtn', 'aria-label': 'Skip', html: ic('skip-forward'), onclick: skip })), doneBtn),
        h('p', { class: 'td-fmtip' }, 'Space: start or pause · Esc: leave focus mode'));
      document.body.append(el); document.body.classList.add('td-noscroll'); addEventListener('keydown', key);
      fm = { el, fr, time, mode, task, play, doneBtn };
      paintFocus(); setTimeout(() => play.focus(), 30);
    }
    function paintFocus() {
      if (!fm) return;
      fm.time.textContent = clock(T.left); fm.mode.textContent = MODES[T.mode]; fm.fr.set(1 - T.left / len(T.mode)); fm.el.dataset.mode = T.mode;
      fm.play.innerHTML = ic(T.running ? 'pause' : 'play'); paintFocusTask();
    }
    function paintFocusTask() {
      if (!fm) return; const t = T.taskId && byId(T.taskId);
      fm.task.textContent = t ? t.text : 'Pick a task in the list to track your focus time';
      fm.task.classList.toggle('none', !t); fm.doneBtn.hidden = !t || t.done;
    }

    // ------------------------------------------------------------------ stats + progress
    function streak() {
      const has = k => log[k] && (log[k].done > 0 || log[k].pomos > 0);
      let k = today(), n = 0; if (!has(k)) k = addDays(k, -1);
      while (has(k)) { n++; k = addDays(k, -1); }
      return n;
    }
    function renderStats() {
      const d = log[today()] || { done: 0, focus: 0, pomos: 0 }, k = today(), open = st.tasks.filter(t => !t.done), late = open.filter(t => t.due && t.due < k).length;
      goalRing.set(d.done / S.goal); goalTxt.textContent = `${d.done}/${S.goal}`;
      goalSub.textContent = d.done >= S.goal ? 'Goal reached!' : `${S.goal - d.done} more to go`;
      sFocus.v.textContent = dur(d.focus); sFocus.sub.textContent = `${d.pomos} session${d.pomos === 1 ? '' : 's'} completed`;
      const s = streak(); sStreak.v.textContent = `${s} day${s === 1 ? '' : 's'}`; sStreak.sub.textContent = s ? 'Keep it going!' : 'Finish a task to start one';
      sOpen.v.textContent = String(open.length); sOpen.sub.textContent = late ? `${late} overdue` : 'None overdue';
      sOpen.el.classList.toggle('warn', late > 0);
      // last 7 days
      const days = Array.from({ length: 7 }, (_, i) => addDays(k, i - 6)), max = Math.max(1, ...days.map(x => (log[x] || {}).focus || 0));
      week.replaceChildren(...days.map(x => {
        const v = log[x] || { done: 0, focus: 0 }, [y, mo, dd] = x.split('-').map(Number), name = new Date(y, mo - 1, dd).toLocaleDateString(undefined, { weekday: 'short' });
        return h('div', { class: 'td-day' + (x === k ? ' now' : ''), title: `${shortDate(x)}: ${v.done || 0} tasks done, ${dur(v.focus)} focus` },
          h('span', { class: 'td-dn' }, String(v.done || 0)), h('div', { class: 'td-col' }, h('i', { style: { height: Math.max(3, (v.focus || 0) / max * 100) + '%' } })), h('span', { class: 'td-dl' }, name));
      }));
      const all = Object.values(log), doneAll = all.reduce((a, v) => a + (v.done || 0), 0), focusAll = all.reduce((a, v) => a + (v.focus || 0), 0);
      totals.innerHTML = `Bars show focus time; numbers show tasks completed. All time: <b>${doneAll}</b> tasks completed · <b>${dur(focusAll)}</b> focused.`;
    }
    const renderStatsSoon = AT.debounce(renderStats, 1000);
    function renderAll() { renderTabs(); renderList(); renderStats(); paintTimer(); }

    // ------------------------------------------------------------------ backup
    function exportJson() { AT.download(new Blob([JSON.stringify({ app: 'alienweb-todo', v: 1, exported: new Date().toISOString(), tasks: st.tasks, settings: S, log }, null, 1)], { type: 'application/json' }), `todo-backup-${today()}.json`); }
    function exportText() {
      const lines = st.tasks.map(t => `${t.done ? '[x]' : '[ ]'} ${t.text}  (${PRI[t.pri][0]} priority${t.due ? ', due ' + t.due : ''}${t.spent >= 60 ? ', focused ' + dur(t.spent) : ''})`);
      AT.download(new Blob([`My tasks (${today()})\r\n\r\n${lines.join('\r\n')}\r\n`], { type: 'text/plain' }), `my-tasks-${today()}.txt`);
    }
    async function importFile(f) {
      fileIn.value = ''; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.app !== 'alienweb-todo' || !Array.isArray(d.tasks)) throw new Error('not a backup');
        if (!confirm(`Replace your current list with this backup (${d.tasks.length} tasks)?`)) return;
        st.tasks = d.tasks.filter(t => t && t.id && t.text); Object.assign(S, DEF, d.settings || {});
        for (const k of Object.keys(log)) delete log[k]; Object.assign(log, d.log || {});
        Object.entries(S).forEach(([k, v]) => { try { sf.set(k, v); } catch { /* */ } });
        T.left = len(T.mode); save(); renderAll(); AT.toast('Backup restored');
      } catch { AT.toast('That file is not an AlienWeb To-Do backup.', 'err'); }
    }

    // ------------------------------------------------------------------ keyboard shortcuts
    document.addEventListener('keydown', e => {
      if (e.target.closest('input,textarea,select,button,a,summary,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'n' && !fm) { e.preventDefault(); inText.focus(); }
      else if (e.key === 'f' && !fm) { e.preventDefault(); openFocus(); }
      else if (e.key === ' ' && (fm || e.target === document.body)) { e.preventDefault(); T.running ? pause() : start(); }
    });

    // a timer that ran out while the page was closed counts once
    if (T.running) { tick(); }
    renderAll();
  });
})();
