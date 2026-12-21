/* ==========================================================================
   NEET Focus OS - Complete Production Application Logic (app.js)
   Offline-First Mobile PWA | IndexedDB | Canvas Charts | Zero Dependencies
   ========================================================================== */

(() => {
  'use strict';

  /* ========================================================================
     1. CONSTANTS & DEFAULT STATE
     ======================================================================== */

  const DB_NAME = 'NEETFocusOS_DB';
  const DB_VERSION = 1;
  const STORES = {
    TASKS: 'tasks',
    CHAPTERS: 'chapters',
    SESSIONS: 'sessions',
    REVIEWS: 'reviews',
    PLANS: 'plans',
    SETTINGS: 'settings'
  };

  const DEFAULT_SETTINGS = {
    key: 'appSettings',
    examName: 'NEET 2027',
    examDate: '2027-05-02',
    dailyGoal: 9,
    theme: 'dark'
  };

  const DEFAULT_TIMER_STATE = {
    key: 'timerState',
    running: false,
    startTimestamp: null,
    accumulatedMs: 0,
    subject: 'Biology'
  };

  const VIEW_TITLES = {
    home: 'Dashboard',
    tasks: 'Task Manager',
    neet: 'NEET Tracker',
    review: 'Review & Plan',
    track: 'Calendar & Analytics'
  };

  const SUBJECT_CONFIG = [
    { name: 'Biology', barClass: 'bar-bio', pillClass: 'pill-bio', color: '#10b981' },
    { name: 'Physics', barClass: 'bar-phy', pillClass: 'pill-phy', color: '#3b82f6' },
    { name: 'Chemistry', barClass: 'bar-chem', pillClass: 'pill-chem', color: '#f59e0b' },
    { name: 'Revision', barClass: 'bar-rev', pillClass: 'pill-rev', color: '#a855f7' }
  ];

  const state = {
    db: null,
    activeView: 'home',
    tasks: [],
    chapters: [],
    sessions: [],
    reviews: [],
    plans: [],
    settings: { ...DEFAULT_SETTINGS },
    timer: { ...DEFAULT_TIMER_STATE },
    timerInterval: null,

    // UI Filters & Navigation State
    taskStatusFilter: 'all',
    taskCategoryFilter: 'All',
    taskSearchQuery: '',
    neetActiveSubject: 'Biology',
    neetStatusFilter: 'all',
    reviewMood: 'Steady',
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),
    selectedCalendarDate: '',
    analyticsDays: 7,

    // PWA Install Prompt
    deferredInstallPrompt: null,
    toastTimeout: null
  };

  /* ========================================================================
     2. DATE & FORMATTING UTILITIES
     ======================================================================== */

  function getLocalDateString(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDays(dateStr, offsetDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + offsetDays);
    return getLocalDateString(dt);
  }

  function parseLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return new Date();
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatDisplayDate(dateStr) {
    const dt = parseLocalDate(dateStr);
    return dt.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function formatHeaderDate(dateObj = new Date()) {
    return dateObj.toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function formatShortDate(dateStr) {
    const dt = parseLocalDate(dateStr);
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  function formatHours(minutes) {
    const hrs = (Number(minutes) || 0) / 60;
    return `${hrs.toFixed(1)}h`;
  }

  function formatTimerMs(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const hrs = String(Math.floor(totalSec / 3600)).padStart(2, '0');
    const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
  }

  function generateId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getCategoryPillClass(cat) {
    switch (cat) {
      case 'Biology': return 'pill-bio';
      case 'Physics': return 'pill-phy';
      case 'Chemistry': return 'pill-chem';
      case 'Revision': return 'pill-rev';
      case 'Personal': return 'pill-personal';
      default: return 'pill-neutral';
    }
  }

  function getStatusPillClass(status) {
    switch (status) {
      case 'Completed': return 'pill-completed';
      case 'In Progress': return 'pill-progress';
      case 'Needs Revision': return 'pill-revision';
      default: return 'pill-notstarted';
    }
  }

  function detectSubjectFromText(text) {
    const lower = (text || '').toLowerCase();
    if (/(bio|botany|zoology|ncert|genetics|human|plant|cell|ecology)/.test(lower)) return 'Biology';
    if (/(phy|optics|mechanics|electro|magnet|wave|modern|thermo|kinematics|numerical)/.test(lower)) return 'Physics';
    if (/(chem|organic|inorganic|physical|mole|periodic|bonding|kinetics|equilibrium|halo)/.test(lower)) return 'Chemistry';
    return 'Revision';
  }

  function el(tag, className, textContent) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (textContent !== undefined && textContent !== null) {
      node.textContent = String(textContent);
    }
    return node;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  /* ========================================================================
     3. INDEXEDDB STORAGE LAYER
     ======================================================================== */

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB is not supported in this browser.'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains(STORES.TASKS)) {
          const taskStore = db.createObjectStore(STORES.TASKS, { keyPath: 'id' });
          taskStore.createIndex('date', 'date', { unique: false });
          taskStore.createIndex('completed', 'completed', { unique: false });
          taskStore.createIndex('category', 'category', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.CHAPTERS)) {
          const chapStore = db.createObjectStore(STORES.CHAPTERS, { keyPath: 'id' });
          chapStore.createIndex('subject', 'subject', { unique: false });
          chapStore.createIndex('status', 'status', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.SESSIONS)) {
          const sessStore = db.createObjectStore(STORES.SESSIONS, { keyPath: 'id' });
          sessStore.createIndex('date', 'date', { unique: false });
          sessStore.createIndex('subject', 'subject', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.REVIEWS)) {
          db.createObjectStore(STORES.REVIEWS, { keyPath: 'date' });
        }

        if (!db.objectStoreNames.contains(STORES.PLANS)) {
          db.createObjectStore(STORES.PLANS, { keyPath: 'date' });
        }

        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
        }
      };

      request.onsuccess = (event) => {
        resolve(event.target.result);
      };

      request.onerror = (event) => {
        reject(event.target.error || new Error('Failed to open IndexedDB.'));
      };
    });
  }

  function dbGetAll(storeName) {
    return new Promise((resolve, reject) => {
      if (!state.db) {
        reject(new Error('Database not initialized'));
        return;
      }
      const tx = state.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  function dbGet(storeName, key) {
    return new Promise((resolve, reject) => {
      if (!state.db) {
        reject(new Error('Database not initialized'));
        return;
      }
      const tx = state.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  function dbPut(storeName, record) {
    return new Promise((resolve, reject) => {
      if (!state.db) {
        reject(new Error('Database not initialized'));
        return;
      }
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(record);
      req.onsuccess = () => resolve(record);
      req.onerror = () => reject(req.error);
    });
  }

  function dbDelete(storeName, key) {
    return new Promise((resolve, reject) => {
      if (!state.db) {
        reject(new Error('Database not initialized'));
        return;
      }
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  function dbClearStore(storeName) {
    return new Promise((resolve, reject) => {
      if (!state.db) {
        reject(new Error('Database not initialized'));
        return;
      }
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadAllData() {
    const [tasks, chapters, sessions, reviews, plans, savedSettings, savedTimer] = await Promise.all([
      dbGetAll(STORES.TASKS),
      dbGetAll(STORES.CHAPTERS),
      dbGetAll(STORES.SESSIONS),
      dbGetAll(STORES.REVIEWS),
      dbGetAll(STORES.PLANS),
      dbGet(STORES.SETTINGS, 'appSettings'),
      dbGet(STORES.SETTINGS, 'timerState')
    ]);

    state.tasks = tasks;
    state.chapters = chapters;
    state.sessions = sessions;
    state.reviews = reviews;
    state.plans = plans;
    state.settings = savedSettings ? { ...DEFAULT_SETTINGS, ...savedSettings } : { ...DEFAULT_SETTINGS };
    state.timer = savedTimer ? { ...DEFAULT_TIMER_STATE, ...savedTimer } : { ...DEFAULT_TIMER_STATE };

    if (!savedSettings) {
      await dbPut(STORES.SETTINGS, state.settings);
    }
  }

  /* ========================================================================
     4. UI HELPERS (TOAST, THEME, MODALS, NAVIGATION)
     ======================================================================== */

  function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    if (state.toastTimeout) clearTimeout(state.toastTimeout);
    state.toastTimeout = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2600);
  }

  function applyTheme(theme) {
    const validTheme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', validTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', validTheme === 'light' ? '#f1f5f9' : '#0f172a');
    }
  }

  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add('hidden');
    const anyOpen = document.querySelector('.modal:not(.hidden)');
    if (!anyOpen) {
      document.body.style.overflow = '';
    }
  }

  function switchView(viewName) {
    if (!VIEW_TITLES[viewName]) return;
    state.activeView = viewName;

    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${viewName}`);
    });

    document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === viewName);
    });

    const headerTitle = document.getElementById('header-title');
    if (headerTitle) headerTitle.textContent = VIEW_TITLES[viewName];

    window.scrollTo({ top: 0, behavior: 'instant' });

    if (viewName === 'home') renderDashboard();
    if (viewName === 'tasks') renderTasksView();
    if (viewName === 'neet') renderNeetView();
    if (viewName === 'review') {
      loadReviewForDate(document.getElementById('review-date').value);
      loadPlanForDate(document.getElementById('plan-date').value);
      renderReviewHistory();
    }
    if (viewName === 'track') {
      renderCalendar();
      renderCalendarDayDetails(state.selectedCalendarDate);
      renderAnalytics();
    }
  }

  /* ========================================================================
     5. DASHBOARD CALCULATIONS & RENDERING
     ======================================================================== */

  function calculateStudyStreak() {
    const studiedDates = new Set(
      state.sessions
        .filter((s) => Number(s.minutes) > 0 && s.date)
        .map((s) => s.date)
    );
    if (studiedDates.size === 0) return 0;

    const today = getLocalDateString();
    const yesterday = addDays(today, -1);

    let cursor = studiedDates.has(today) ? today : (studiedDates.has(yesterday) ? yesterday : null);
    if (!cursor) return 0;

    let streak = 0;
    while (studiedDates.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function renderSubjectBars(container, minutesBySubject) {
    clearNode(container);
    const totalMinutes = Object.values(minutesBySubject).reduce((sum, m) => sum + m, 0);

    SUBJECT_CONFIG.forEach((subj) => {
      const mins = minutesBySubject[subj.name] || 0;
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;

      const row = el('div', 'subject-bar-row');
      const top = el('div', 'subject-bar-top');
      top.appendChild(el('span', '', subj.name));
      top.appendChild(el('span', '', `${formatHours(mins)} (${pct}%)`));

      const track = el('div', 'subject-bar-track');
      const fill = el('div', `subject-bar-fill ${subj.barClass}`);
      fill.style.width = `${pct}%`;
      track.appendChild(fill);

      row.appendChild(top);
      row.appendChild(track);
      container.appendChild(row);
    });
  }

  function renderDashboard() {
    const today = getLocalDateString();
    const headerDate = document.getElementById('header-date');
    if (headerDate) headerDate.textContent = formatHeaderDate();

    // Countdown & Badge
    const badge = document.getElementById('exam-name-badge');
    if (badge) badge.textContent = state.settings.examName || 'NEET Target';

    const examDateObj = parseLocalDate(state.settings.examDate || DEFAULT_SETTINGS.examDate);
    const todayObj = parseLocalDate(today);
    const diffDays = Math.ceil((examDateObj - todayObj) / (1000 * 60 * 60 * 24));
    const daysLeftEl = document.getElementById('days-left');
    if (daysLeftEl) daysLeftEl.textContent = String(Math.max(0, diffDays));

    // Streak
    const streakEl = document.getElementById('home-streak');
    if (streakEl) streakEl.textContent = String(calculateStudyStreak());

    // Today's study hours & PYQs
    const todaySessions = state.sessions.filter((s) => s.date === today);
    const todayMinutes = todaySessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
    const todayHours = todayMinutes / 60;
    const dailyGoal = Number(state.settings.dailyGoal) || 9;
    const goalPct = Math.min(100, Math.round((todayHours / dailyGoal) * 100));

    document.getElementById('home-goal-text').textContent = `${todayHours.toFixed(1)} / ${dailyGoal.toFixed(1)} hrs`;
    document.getElementById('home-goal-fill').style.width = `${goalPct}%`;

    const todayPyqs = todaySessions.reduce((acc, s) => acc + (Number(s.pyqs) || 0), 0);
    document.getElementById('home-pyq-stat').textContent = String(todayPyqs);

    // Today's Tasks KPI
    const todayTasks = state.tasks.filter((t) => t.date === today);
    const todayDone = todayTasks.filter((t) => t.completed).length;
    document.getElementById('home-tasks-stat').textContent = `${todayDone}/${todayTasks.length}`;

    // Syllabus %
    const totalChapters = state.chapters.length;
    const completedChapters = state.chapters.filter((c) => c.status === 'Completed').length;
    const syllabusPct = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;
    document.getElementById('home-syllabus-stat').textContent = `${syllabusPct}%`;

    // Review status
    const hasTodayReview = state.reviews.some((r) => r.date === today);
    document.getElementById('home-review-stat').textContent = hasTodayReview ? 'Done' : 'Pending';

    // Subject split today
    const subjectMins = { Biology: 0, Physics: 0, Chemistry: 0, Revision: 0 };
    todaySessions.forEach((s) => {
      if (Object.prototype.hasOwnProperty.call(subjectMins, s.subject)) {
        subjectMins[s.subject] += Number(s.minutes) || 0;
      } else {
        subjectMins.Revision += Number(s.minutes) || 0;
      }
    });
    renderSubjectBars(document.getElementById('home-subject-bars'), subjectMins);

    // Today's Priority Tasks List
    const homeTaskList = document.getElementById('home-tasks-list');
    clearNode(homeTaskList);

    const priorityWeight = { high: 1, medium: 2, low: 3 };
    const sortedToday = [...todayTasks].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return (priorityWeight[a.priority] || 2) - (priorityWeight[b.priority] || 2);
    });

    if (sortedToday.length === 0) {
      homeTaskList.appendChild(el('div', 'empty-state', 'No tasks scheduled for today. Tap "+ Quick Add" to plan your day.'));
    } else {
      sortedToday.forEach((task) => {
        homeTaskList.appendChild(createTaskElement(task, false));
      });
    }
  }

  /* ========================================================================
     6. STUDY TIMER (ACCURATE TIMESTAMP-BASED, SURVIVES REFRESH)
     ======================================================================== */

  function getTimerElapsedMs() {
    let total = Number(state.timer.accumulatedMs) || 0;
    if (state.timer.running && state.timer.startTimestamp) {
      total += Math.max(0, Date.now() - state.timer.startTimestamp);
    }
    return total;
  }

  function updateTimerUI() {
    const display = document.getElementById('timer-display');
    const subjectSelect = document.getElementById('timer-subject');
    const btnStart = document.getElementById('btn-timer-start');
    const btnPause = document.getElementById('btn-timer-pause');
    const btnSave = document.getElementById('btn-timer-save');

    const elapsed = getTimerElapsedMs();
    if (display) display.textContent = formatTimerMs(elapsed);
    if (subjectSelect && state.timer.subject) subjectSelect.value = state.timer.subject;

    if (state.timer.running) {
      btnStart.disabled = true;
      btnStart.textContent = 'Running';
      btnPause.disabled = false;
      btnSave.disabled = false;
    } else {
      btnStart.disabled = false;
      btnStart.textContent = elapsed > 0 ? 'Resume' : 'Start';
      btnPause.disabled = true;
      btnSave.disabled = elapsed < 1000;
    }
  }

  async function persistTimerState() {
    try {
      await dbPut(STORES.SETTINGS, { ...state.timer, key: 'timerState' });
    } catch (err) {
      console.error('Timer save error:', err);
    }
  }

  function startTimerTicker() {
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
      if (state.timer.running) {
        const display = document.getElementById('timer-display');
        if (display) display.textContent = formatTimerMs(getTimerElapsedMs());
      }
    }, 500);
  }

  async function handleTimerStart() {
    if (state.timer.running) return;
    const subjectSelect = document.getElementById('timer-subject');
    state.timer.subject = subjectSelect ? subjectSelect.value : 'Biology';
    state.timer.running = true;
    state.timer.startTimestamp = Date.now();
    await persistTimerState();
    startTimerTicker();
    updateTimerUI();
    showToast(`Timer started for ${state.timer.subject}`);
  }

  async function handleTimerPause() {
    if (!state.timer.running) return;
    state.timer.accumulatedMs = getTimerElapsedMs();
    state.timer.running = false;
    state.timer.startTimestamp = null;
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    await persistTimerState();
    updateTimerUI();
    showToast('Timer paused');
  }

  async function handleTimerReset() {
    const elapsed = getTimerElapsedMs();
    if (elapsed > 15000 && !window.confirm('Reset current timer without saving?')) {
      return;
    }
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    const currentSubj = document.getElementById('timer-subject')?.value || 'Biology';
    state.timer = {
      key: 'timerState',
      running: false,
      startTimestamp: null,
      accumulatedMs: 0,
      subject: currentSubj
    };
    await persistTimerState();
    updateTimerUI();
    showToast('Timer reset');
  }

  async function handleTimerSave() {
    const elapsedMs = getTimerElapsedMs();
    if (elapsedMs < 10000) {
      showToast('Study at least 10 seconds to save a log.');
      return;
    }

    const minutes = Math.max(1, Math.round(elapsedMs / 60000));
    const subject = document.getElementById('timer-subject')?.value || state.timer.subject || 'Biology';

    // Pause before saving
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }

    const sessionRecord = {
      id: generateId('sess'),
      subject,
      date: getLocalDateString(),
      minutes,
      pyqs: 0,
      topic: `Timer Session (${formatTimerMs(elapsedMs)})`,
      createdAt: Date.now()
    };

    try {
      await dbPut(STORES.SESSIONS, sessionRecord);
      state.sessions.push(sessionRecord);

      state.timer = {
        key: 'timerState',
        running: false,
        startTimestamp: null,
        accumulatedMs: 0,
        subject
      };
      await persistTimerState();
      updateTimerUI();
      refreshAllViews();
      showToast(`Saved ${minutes} min of ${subject}!`);
    } catch (err) {
      console.error(err);
      showToast('Error saving timer session.');
    }
  }

  /* ========================================================================
     7. TASK MANAGER (CRUD, FILTERS, SEARCH)
     ======================================================================== */

  function createTaskElement(task, showDatePill = true) {
    const item = el('div', `task-item${task.completed ? ' completed' : ''}`);
    item.dataset.taskId = task.id;

    const checkBtn = el('button', `task-check${task.completed ? ' checked' : ''}`, task.completed ? '✓' : '');
    checkBtn.type = 'button';
    checkBtn.dataset.action = 'toggle-task';
    checkBtn.setAttribute('aria-label', task.completed ? 'Mark pending' : 'Mark completed');

    const body = el('div', 'task-body');
    body.appendChild(el('div', 'task-title', task.title));

    if (task.notes) {
      body.appendChild(el('div', 'task-notes', task.notes));
    }

    const meta = el('div', 'task-meta');
    meta.appendChild(el('span', `pill ${getCategoryPillClass(task.category)}`, task.category));
    meta.appendChild(el('span', `pill pill-${task.priority || 'medium'}`, (task.priority || 'medium').toUpperCase()));
    if (showDatePill && task.date) {
      meta.appendChild(el('span', 'pill pill-neutral', formatShortDate(task.date)));
    }
    body.appendChild(meta);

    const actions = el('div', 'task-actions');
    const editBtn = el('button', 'mini-btn accent', 'Edit');
    editBtn.type = 'button';
    editBtn.dataset.action = 'edit-task';

    const delBtn = el('button', 'mini-btn danger', 'Del');
    delBtn.type = 'button';
    delBtn.dataset.action = 'delete-task';

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    item.appendChild(checkBtn);
    item.appendChild(body);
    item.appendChild(actions);
    return item;
  }

  function renderTasksView() {
    const container = document.getElementById('task-list');
    clearNode(container);

    const today = getLocalDateString();
    const query = state.taskSearchQuery.trim().toLowerCase();

    const filtered = state.tasks.filter((t) => {
      if (state.taskStatusFilter === 'today' && t.date !== today) return false;
      if (state.taskStatusFilter === 'pending' && t.completed) return false;
      if (state.taskStatusFilter === 'completed' && !t.completed) return false;
      if (state.taskStatusFilter === 'high' && t.priority !== 'high') return false;

      if (state.taskCategoryFilter !== 'All' && t.category !== state.taskCategoryFilter) return false;

      if (query) {
        const hay = `${t.title || ''} ${t.notes || ''} ${t.category || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const priorityWeight = { high: 1, medium: 2, low: 3 };
    filtered.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.date !== b.date) return (a.date || '').localeCompare(b.date || '');
      return (priorityWeight[a.priority] || 2) - (priorityWeight[b.priority] || 2);
    });

    if (filtered.length === 0) {
      container.appendChild(el('div', 'empty-state', 'No matching tasks found. Tap "+ New" to create one.'));
      return;
    }

    filtered.forEach((task) => {
      container.appendChild(createTaskElement(task, true));
    });
  }

  function openTaskModal(task = null, defaultDate = null) {
    document.getElementById('modal-task-title').textContent = task ? 'Edit Task' : 'Add Task';
    document.getElementById('task-id').value = task ? task.id : '';
    document.getElementById('task-title').value = task ? task.title : '';
    document.getElementById('task-category').value = task ? task.category : 'Biology';
    document.getElementById('task-priority').value = task ? task.priority : 'medium';
    document.getElementById('task-date').value = task ? task.date : (defaultDate || getLocalDateString());
    document.getElementById('task-notes').value = task ? (task.notes || '') : '';
    openModal('modal-task');
    document.getElementById('task-title').focus();
  }

  async function handleTaskFormSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('task-id').value.trim();
    const title = document.getElementById('task-title').value.trim();
    const category = document.getElementById('task-category').value;
    const priority = document.getElementById('task-priority').value;
    const date = document.getElementById('task-date').value;
    const notes = document.getElementById('task-notes').value.trim();

    if (!title) {
      showToast('Please enter a task title.');
      return;
    }
    if (!date) {
      showToast('Please select a due date.');
      return;
    }

    const existing = id ? state.tasks.find((t) => t.id === id) : null;
    const taskRecord = {
      id: existing ? existing.id : generateId('task'),
      title,
      category,
      priority,
      date,
      notes,
      completed: existing ? Boolean(existing.completed) : false,
      createdAt: existing ? existing.createdAt : Date.now(),
      updatedAt: Date.now()
    };

    try {
      await dbPut(STORES.TASKS, taskRecord);
      if (existing) {
        const idx = state.tasks.findIndex((t) => t.id === existing.id);
        state.tasks[idx] = taskRecord;
        showToast('Task updated');
      } else {
        state.tasks.push(taskRecord);
        showToast('Task added');
      }
      closeModal('modal-task');
      refreshAllViews();
    } catch (err) {
      console.error(err);
      showToast('Failed to save task.');
    }
  }

  async function handleTaskListAction(e) {
    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;
    const item = actionBtn.closest('.task-item');
    if (!item) return;
    const taskId = item.dataset.taskId;
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const action = actionBtn.dataset.action;

    if (action === 'toggle-task') {
      task.completed = !task.completed;
      task.updatedAt = Date.now();
      try {
        await dbPut(STORES.TASKS, task);
        refreshAllViews();
        showToast(task.completed ? 'Task marked done!' : 'Task marked pending');
      } catch (err) {
        console.error(err);
        showToast('Could not update task.');
      }
    } else if (action === 'edit-task') {
      openTaskModal(task);
    } else if (action === 'delete-task') {
      if (!window.confirm(`Delete task "${task.title}"?`)) return;
      try {
        await dbDelete(STORES.TASKS, task.id);
        state.tasks = state.tasks.filter((t) => t.id !== task.id);
        refreshAllViews();
        showToast('Task deleted');
      } catch (err) {
        console.error(err);
        showToast('Could not delete task.');
      }
    }
  }

  /* ========================================================================
     8. NEET TRACKER (CHAPTERS + STUDY SESSIONS)
     ======================================================================== */

  function getChapterLoggedMinutes(chapter) {
    const chapLower = (chapter.name || '').trim().toLowerCase();
    if (!chapLower) return 0;
    return state.sessions
      .filter((s) => s.subject === chapter.subject && (s.topic || '').toLowerCase().includes(chapLower))
      .reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
  }

  function renderNeetView() {
    const subject = state.neetActiveSubject;
    const heading = document.getElementById('neet-chapter-heading');
    if (heading) heading.textContent = `${subject} Chapters`;

    const subjectChapters = state.chapters.filter((c) => c.subject === subject);
    const completedCount = subjectChapters.filter((c) => c.status === 'Completed').length;
    const ncertCount = subjectChapters.filter((c) => c.ncertDone).length;
    const totalPyqs = subjectChapters.reduce((acc, c) => acc + (Number(c.pyqs) || 0), 0);
    const pct = subjectChapters.length > 0 ? Math.round((completedCount / subjectChapters.length) * 100) : 0;

    document.getElementById('neet-stat-chapters').textContent = `${completedCount}/${subjectChapters.length} (${pct}%)`;
    document.getElementById('neet-stat-ncert').textContent = `${ncertCount}/${subjectChapters.length}`;
    document.getElementById('neet-stat-pyqs').textContent = String(totalPyqs);

    // Chapter List
    const chapterList = document.getElementById('neet-chapter-list');
    clearNode(chapterList);

    const filteredChapters = subjectChapters.filter((c) => {
      if (state.neetStatusFilter === 'all') return true;
      return c.status === state.neetStatusFilter;
    });

    filteredChapters.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    if (filteredChapters.length === 0) {
      chapterList.appendChild(
        el('div', 'empty-state', `No ${subject} chapters in this filter. Tap "+ Add Chapter" to track your syllabus.`)
      );
    } else {
      filteredChapters.forEach((chap) => {
        const card = el('div', 'chapter-card');
        card.dataset.chapterId = chap.id;

        const top = el('div', 'chapter-top');
        top.appendChild(el('div', 'chapter-name', chap.name));
        top.appendChild(el('span', `pill ${getStatusPillClass(chap.status)}`, chap.status));

        const meta = el('div', 'chapter-meta');
        meta.appendChild(el('span', `pill ${chap.ncertDone ? 'pill-completed' : 'pill-notstarted'}`, chap.ncertDone ? 'NCERT ✓' : 'NCERT Pending'));
        meta.appendChild(el('span', `pill ${chap.moduleDone ? 'pill-completed' : 'pill-notstarted'}`, chap.moduleDone ? 'Module ✓' : 'Module Pending'));
        meta.appendChild(el('span', 'pill pill-neutral', `PYQs: ${chap.pyqs || 0}`));
        meta.appendChild(el('span', 'pill pill-neutral', `Rev: ${chap.revisions || 0}`));

        const loggedMins = getChapterLoggedMinutes(chap);
        if (loggedMins > 0) {
          meta.appendChild(el('span', 'pill pill-progress', `Time: ${formatHours(loggedMins)}`));
        }

        const controls = el('div', 'chapter-controls');

        const btnPyq = el('button', 'mini-btn success', '+10 PYQ');
        btnPyq.type = 'button';
        btnPyq.dataset.action = 'inc-pyq';

        const btnRev = el('button', 'mini-btn accent', '+1 Rev');
        btnRev.type = 'button';
        btnRev.dataset.action = 'inc-rev';

        const btnLog = el('button', 'mini-btn', 'Log Time');
        btnLog.type = 'button';
        btnLog.dataset.action = 'log-chap-time';

        const btnEdit = el('button', 'mini-btn', 'Edit');
        btnEdit.type = 'button';
        btnEdit.dataset.action = 'edit-chapter';

        const btnDel = el('button', 'mini-btn danger', 'Del');
        btnDel.type = 'button';
        btnDel.dataset.action = 'delete-chapter';

        controls.append(btnPyq, btnRev, btnLog, btnEdit, btnDel);
        card.append(top, meta, controls);
        chapterList.appendChild(card);
      });
    }

    // Recent Study Sessions List
    const sessionList = document.getElementById('neet-session-list');
    clearNode(sessionList);

    const recentSessions = [...state.sessions]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 20);

    if (recentSessions.length === 0) {
      sessionList.appendChild(el('div', 'empty-state', 'No study sessions logged yet. Start the timer or tap "+ Log Study Session".'));
      return;
    }

    recentSessions.forEach((sess) => {
      const card = el('div', 'session-card');
      card.dataset.sessionId = sess.id;

      const top = el('div', 'session-top');
      const leftMeta = el('div', '');
      leftMeta.appendChild(el('span', `pill ${getCategoryPillClass(sess.subject)}`, sess.subject));

      const rightMeta = el('div', 'task-actions');
      rightMeta.appendChild(el('span', 'pill pill-neutral', `${sess.minutes}m (${formatHours(sess.minutes)})`));
      if (Number(sess.pyqs) > 0) {
        rightMeta.appendChild(el('span', 'pill pill-completed', `${sess.pyqs} Qs`));
      }
      const delBtn = el('button', 'mini-btn danger', 'Del');
      delBtn.type = 'button';
      delBtn.dataset.action = 'delete-session';
      rightMeta.appendChild(delBtn);

      top.append(leftMeta, rightMeta);
      card.appendChild(top);
      card.appendChild(el('div', 'session-topic', sess.topic || 'General Study Session'));
      card.appendChild(el('div', 'session-sub', formatDisplayDate(sess.date)));

      sessionList.appendChild(card);
    });
  }

  function openChapterModal(chapter = null) {
    document.getElementById('modal-chapter-title').textContent = chapter ? 'Edit NEET Chapter' : 'Add NEET Chapter';
    document.getElementById('chapter-id').value = chapter ? chapter.id : '';
    document.getElementById('chapter-subject').value = chapter ? chapter.subject : state.neetActiveSubject;
    document.getElementById('chapter-status').value = chapter ? chapter.status : 'Not Started';
    document.getElementById('chapter-name').value = chapter ? chapter.name : '';
    document.getElementById('chapter-pyqs').value = chapter ? (chapter.pyqs || 0) : 0;
    document.getElementById('chapter-revisions').value = chapter ? (chapter.revisions || 0) : 0;
    document.getElementById('chapter-ncert').checked = chapter ? Boolean(chapter.ncertDone) : false;
    document.getElementById('chapter-module').checked = chapter ? Boolean(chapter.moduleDone) : false;
    openModal('modal-chapter');
    document.getElementById('chapter-name').focus();
  }

  async function handleChapterFormSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('chapter-id').value.trim();
    const subject = document.getElementById('chapter-subject').value;
    const status = document.getElementById('chapter-status').value;
    const name = document.getElementById('chapter-name').value.trim();
    const pyqs = Math.max(0, parseInt(document.getElementById('chapter-pyqs').value, 10) || 0);
    const revisions = Math.max(0, parseInt(document.getElementById('chapter-revisions').value, 10) || 0);
    const ncertDone = document.getElementById('chapter-ncert').checked;
    const moduleDone = document.getElementById('chapter-module').checked;

    if (!name) {
      showToast('Please enter a chapter name.');
      return;
    }

    const existing = id ? state.chapters.find((c) => c.id === id) : null;
    const record = {
      id: existing ? existing.id : generateId('chap'),
      subject,
      status,
      name,
      pyqs,
      revisions,
      ncertDone,
      moduleDone,
      updatedAt: Date.now()
    };

    try {
      await dbPut(STORES.CHAPTERS, record);
      if (existing) {
        const idx = state.chapters.findIndex((c) => c.id === existing.id);
        state.chapters[idx] = record;
        showToast('Chapter updated');
      } else {
        state.chapters.push(record);
        showToast('Chapter added');
      }
      state.neetActiveSubject = subject;
      document.querySelectorAll('#neet-subject-tabs .seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.subject === subject);
      });
      closeModal('modal-chapter');
      refreshAllViews();
    } catch (err) {
      console.error(err);
      showToast('Failed to save chapter.');
    }
  }

  async function handleChapterListAction(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const card = btn.closest('.chapter-card');
    if (!card) return;
    const chap = state.chapters.find((c) => c.id === card.dataset.chapterId);
    if (!chap) return;

    const action = btn.dataset.action;

    if (action === 'inc-pyq') {
      chap.pyqs = (Number(chap.pyqs) || 0) + 10;
      if (chap.status === 'Not Started') chap.status = 'In Progress';
      chap.updatedAt = Date.now();
      await dbPut(STORES.CHAPTERS, chap);
      refreshAllViews();
      showToast(`${chap.name}: ${chap.pyqs} PYQs`);
    } else if (action === 'inc-rev') {
      chap.revisions = (Number(chap.revisions) || 0) + 1;
      chap.updatedAt = Date.now();
      await dbPut(STORES.CHAPTERS, chap);
      refreshAllViews();
      showToast(`${chap.name}: Revision #${chap.revisions}`);
    } else if (action === 'log-chap-time') {
      openSessionModal(chap.subject, chap.name);
    } else if (action === 'edit-chapter') {
      openChapterModal(chap);
    } else if (action === 'delete-chapter') {
      if (!window.confirm(`Delete chapter "${chap.name}"?`)) return;
      await dbDelete(STORES.CHAPTERS, chap.id);
      state.chapters = state.chapters.filter((c) => c.id !== chap.id);
      refreshAllViews();
      showToast('Chapter deleted');
    }
  }

  function openSessionModal(defaultSubject = null, defaultTopic = '') {
    document.getElementById('session-subject').value = defaultSubject || state.neetActiveSubject || 'Biology';
    document.getElementById('session-date').value = getLocalDateString();
    document.getElementById('session-minutes').value = '60';
    document.getElementById('session-pyqs').value = '0';
    document.getElementById('session-topic').value = defaultTopic;
    openModal('modal-session');
  }

  async function handleSessionFormSubmit(e) {
    e.preventDefault();
    const subject = document.getElementById('session-subject').value;
    const date = document.getElementById('session-date').value;
    const minutes = parseInt(document.getElementById('session-minutes').value, 10);
    const pyqs = Math.max(0, parseInt(document.getElementById('session-pyqs').value, 10) || 0);
    const topic = document.getElementById('session-topic').value.trim();

    if (!date) {
      showToast('Please select a date.');
      return;
    }
    if (Number.isNaN(minutes) || minutes < 1 || minutes > 1440) {
      showToast('Enter valid minutes between 1 and 1440.');
      return;
    }

    const record = {
      id: generateId('sess'),
      subject,
      date,
      minutes,
      pyqs,
      topic: topic || `${subject} Study Session`,
      createdAt: Date.now()
    };

    try {
      await dbPut(STORES.SESSIONS, record);
      state.sessions.push(record);

      // Auto-sync PYQs if topic matches an existing chapter in same subject
      if (pyqs > 0 && topic) {
        const matchedChap = state.chapters.find(
          (c) => c.subject === subject && topic.toLowerCase().includes(c.name.toLowerCase())
        );
        if (matchedChap) {
          matchedChap.pyqs = (Number(matchedChap.pyqs) || 0) + pyqs;
          if (matchedChap.status === 'Not Started') matchedChap.status = 'In Progress';
          matchedChap.updatedAt = Date.now();
          await dbPut(STORES.CHAPTERS, matchedChap);
        }
      }

      closeModal('modal-session');
      refreshAllViews();
      showToast(`Logged ${minutes} min (${subject})`);
    } catch (err) {
      console.error(err);
      showToast('Failed to log session.');
    }
  }

  async function handleSessionListAction(e) {
    const btn = e.target.closest('[data-action="delete-session"]');
    if (!btn) return;
    const card = btn.closest('.session-card');
    if (!card) return;
    const sessId = card.dataset.sessionId;
    if (!window.confirm('Delete this study session log?')) return;

    try {
      await dbDelete(STORES.SESSIONS, sessId);
      state.sessions = state.sessions.filter((s) => s.id !== sessId);
      refreshAllViews();
      showToast('Session deleted');
    } catch (err) {
      console.error(err);
      showToast('Could not delete session.');
    }
  }

  /* ========================================================================
     9. DAILY REVIEW & TOMORROW PLANNING
     ======================================================================== */

  function setMoodPicker(mood) {
    state.reviewMood = mood || 'Steady';
    document.querySelectorAll('#review-mood-picker .mood-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mood === state.reviewMood);
    });
  }

  function loadReviewForDate(dateStr) {
    const targetDate = dateStr || getLocalDateString();
    document.getElementById('review-date').value = targetDate;
    const existing = state.reviews.find((r) => r.date === targetDate);

    if (existing) {
      document.getElementById('review-score').value = String(existing.score || 7);
      document.getElementById('review-score-val').textContent = String(existing.score || 7);
      setMoodPicker(existing.mood || 'Steady');
      document.getElementById('review-wins').value = existing.wins || '';
      document.getElementById('review-mistakes').value = existing.mistakes || '';
      document.getElementById('review-fix').value = existing.fix || '';
    } else {
      document.getElementById('review-score').value = '7';
      document.getElementById('review-score-val').textContent = '7';
      setMoodPicker('Steady');
      document.getElementById('review-wins').value = '';
      document.getElementById('review-mistakes').value = '';
      document.getElementById('review-fix').value = '';
    }
  }

  async function handleReviewFormSubmit(e) {
    e.preventDefault();
    const date = document.getElementById('review-date').value || getLocalDateString();
    const score = Math.min(10, Math.max(1, parseInt(document.getElementById('review-score').value, 10) || 7));
    const wins = document.getElementById('review-wins').value.trim();
    const mistakes = document.getElementById('review-mistakes').value.trim();
    const fix = document.getElementById('review-fix').value.trim();

    if (!wins && !mistakes && !fix) {
      showToast('Write at least one reflection note before saving.');
      return;
    }

    // Snapshot that day's logged hours & PYQs alongside reflection
    const daySessions = state.sessions.filter((s) => s.date === date);
    const totalMinutes = daySessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
    const totalPyqs = daySessions.reduce((acc, s) => acc + (Number(s.pyqs) || 0), 0);

    const record = {
      date,
      score,
      mood: state.reviewMood,
      wins,
      mistakes,
      fix,
      studyMinutes: totalMinutes,
      pyqsSolved: totalPyqs,
      updatedAt: Date.now()
    };

    try {
      await dbPut(STORES.REVIEWS, record);
      const idx = state.reviews.findIndex((r) => r.date === date);
      if (idx >= 0) {
        state.reviews[idx] = record;
      } else {
        state.reviews.push(record);
      }
      refreshAllViews();
      showToast(`Daily review saved for ${formatShortDate(date)}`);
    } catch (err) {
      console.error(err);
      showToast('Failed to save review.');
    }
  }

  function renderReviewHistory() {
    const container = document.getElementById('review-history-list');
    clearNode(container);

    const sorted = [...state.reviews].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    if (sorted.length === 0) {
      container.appendChild(el('div', 'empty-state', 'No past daily reviews yet. Complete today\'s reflection above!'));
      return;
    }

    sorted.forEach((rev) => {
      const card = el('div', 'review-card');
      card.dataset.reviewDate = rev.date;

      // Live day stats from sessions
      const daySessions = state.sessions.filter((s) => s.date === rev.date);
      const dayMins = daySessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
      const dayPyqs = daySessions.reduce((acc, s) => acc + (Number(s.pyqs) || 0), 0);

      const top = el('div', 'review-top');
      top.appendChild(el('strong', '', formatDisplayDate(rev.date)));

      const rightWrap = el('div', 'task-actions');
      rightWrap.appendChild(el('span', 'review-score-badge', `${rev.score}/10 • ${rev.mood}`));
      const editBtn = el('button', 'mini-btn accent', 'Edit');
      editBtn.type = 'button';
      editBtn.dataset.action = 'edit-review';
      const delBtn = el('button', 'mini-btn danger', 'Del');
      delBtn.type = 'button';
      delBtn.dataset.action = 'delete-review';
      rightWrap.append(editBtn, delBtn);
      top.appendChild(rightWrap);

      const statsRow = el('div', 'task-meta');
      statsRow.appendChild(el('span', 'pill pill-progress', `Study: ${formatHours(dayMins)}`));
      statsRow.appendChild(el('span', 'pill pill-completed', `PYQs: ${dayPyqs}`));

      const body = el('div', 'review-body');
      if (rev.wins) {
        const line = el('div', '');
        line.appendChild(el('strong', '', 'Wins: '));
        line.appendChild(document.createTextNode(rev.wins));
        body.appendChild(line);
      }
      if (rev.mistakes) {
        const line = el('div', '');
        line.appendChild(el('strong', '', 'Weak Areas: '));
        line.appendChild(document.createTextNode(rev.mistakes));
        body.appendChild(line);
      }
      if (rev.fix) {
        const line = el('div', '');
        line.appendChild(el('strong', '', 'Next-Day Fix: '));
        line.appendChild(document.createTextNode(rev.fix));
        body.appendChild(line);
      }

      card.append(top, statsRow, body);
      container.appendChild(card);
    });
  }

  async function handleReviewHistoryAction(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const card = btn.closest('.review-card');
    if (!card) return;
    const revDate = card.dataset.reviewDate;

    if (btn.dataset.action === 'edit-review') {
      loadReviewForDate(revDate);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`Loaded review for ${formatShortDate(revDate)}`);
    } else if (btn.dataset.action === 'delete-review') {
      if (!window.confirm(`Delete review for ${formatDisplayDate(revDate)}?`)) return;
      await dbDelete(STORES.REVIEWS, revDate);
      state.reviews = state.reviews.filter((r) => r.date !== revDate);
      refreshAllViews();
      showToast('Review deleted');
    }
  }

  function loadPlanForDate(dateStr) {
    const targetDate = dateStr || addDays(getLocalDateString(), 1);
    document.getElementById('plan-date').value = targetDate;
    const existing = state.plans.find((p) => p.date === targetDate);

    if (existing) {
      document.getElementById('plan-p1').value = existing.p1 || '';
      document.getElementById('plan-p2').value = existing.p2 || '';
      document.getElementById('plan-p3').value = existing.p3 || '';
      document.getElementById('plan-bio-hrs').value = existing.bioHrs ?? 3;
      document.getElementById('plan-phy-hrs').value = existing.phyHrs ?? 2.5;
      document.getElementById('plan-chem-hrs').value = existing.chemHrs ?? 2;
      document.getElementById('plan-morning').value = existing.morning || '';
      document.getElementById('plan-afternoon').value = existing.afternoon || '';
      document.getElementById('plan-evening').value = existing.evening || '';
    } else {
      document.getElementById('plan-p1').value = '';
      document.getElementById('plan-p2').value = '';
      document.getElementById('plan-p3').value = '';
      document.getElementById('plan-bio-hrs').value = '3';
      document.getElementById('plan-phy-hrs').value = '2.5';
      document.getElementById('plan-chem-hrs').value = '2';
      document.getElementById('plan-morning').value = '';
      document.getElementById('plan-afternoon').value = '';
      document.getElementById('plan-evening').value = '';
    }
  }

  async function saveCurrentPlan() {
    const date = document.getElementById('plan-date').value || addDays(getLocalDateString(), 1);
    const record = {
      date,
      p1: document.getElementById('plan-p1').value.trim(),
      p2: document.getElementById('plan-p2').value.trim(),
      p3: document.getElementById('plan-p3').value.trim(),
      bioHrs: Math.max(0, parseFloat(document.getElementById('plan-bio-hrs').value) || 0),
      phyHrs: Math.max(0, parseFloat(document.getElementById('plan-phy-hrs').value) || 0),
      chemHrs: Math.max(0, parseFloat(document.getElementById('plan-chem-hrs').value) || 0),
      morning: document.getElementById('plan-morning').value.trim(),
      afternoon: document.getElementById('plan-afternoon').value.trim(),
      evening: document.getElementById('plan-evening').value.trim(),
      updatedAt: Date.now()
    };

    await dbPut(STORES.PLANS, record);
    const idx = state.plans.findIndex((p) => p.date === date);
    if (idx >= 0) {
      state.plans[idx] = record;
    } else {
      state.plans.push(record);
    }
    return record;
  }

  async function handlePlanFormSubmit(e) {
    e.preventDefault();
    try {
      const plan = await saveCurrentPlan();
      refreshAllViews();
      showToast(`Plan saved for ${formatShortDate(plan.date)}`);
    } catch (err) {
      console.error(err);
      showToast('Failed to save plan.');
    }
  }

  async function handlePushPlanToTasks() {
    try {
      const plan = await saveCurrentPlan();
      const candidates = [
        { title: plan.p1, priority: 'high', slot: plan.morning ? `Morning: ${plan.morning}` : 'Priority #1' },
        { title: plan.p2, priority: 'medium', slot: plan.afternoon ? `Afternoon: ${plan.afternoon}` : 'Priority #2' },
        { title: plan.p3, priority: 'medium', slot: plan.evening ? `Evening: ${plan.evening}` : 'Priority #3' }
      ].filter((item) => item.title.length > 0);

      if (candidates.length === 0) {
        showToast('Enter at least one priority first.');
        return;
      }

      const targetSummary = `Targets: Bio ${plan.bioHrs}h | Phy ${plan.phyHrs}h | Chem ${plan.chemHrs}h`;
      let addedCount = 0;

      for (const item of candidates) {
        const alreadyExists = state.tasks.some(
          (t) => t.date === plan.date && t.title.trim().toLowerCase() === item.title.toLowerCase()
        );
        if (alreadyExists) continue;

        const newTask = {
          id: generateId('task'),
          title: item.title,
          category: detectSubjectFromText(item.title),
          priority: item.priority,
          date: plan.date,
          notes: `${item.slot} • ${targetSummary}`,
          completed: false,
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        await dbPut(STORES.TASKS, newTask);
        state.tasks.push(newTask);
        addedCount += 1;
      }

      refreshAllViews();
      if (addedCount > 0) {
        showToast(`Added ${addedCount} priority task(s) for ${formatShortDate(plan.date)}`);
      } else {
        showToast('Those priorities are already in Tasks for this date.');
      }
    } catch (err) {
      console.error(err);
      showToast('Could not add priorities to tasks.');
    }
  }

  /* ========================================================================
     10. CALENDAR VIEW
     ======================================================================== */

  function renderCalendar() {
    const grid = document.getElementById('calendar-grid');
    const label = document.getElementById('cal-month-label');
    clearNode(grid);

    const year = state.calendarYear;
    const month = state.calendarMonth;
    const firstDayDate = new Date(year, month, 1);
    const startWeekday = firstDayDate.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    label.textContent = firstDayDate.toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric'
    });

    const todayStr = getLocalDateString();
    const studyDates = new Set(state.sessions.map((s) => s.date));
    const taskDates = new Set(state.tasks.map((t) => t.date));
    const reviewDates = new Set(state.reviews.map((r) => r.date));

    for (let i = 0; i < startWeekday; i += 1) {
      grid.appendChild(el('div', 'cal-cell empty'));
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const classes = ['cal-cell'];
      if (dateStr === todayStr) classes.push('today');
      if (dateStr === state.selectedCalendarDate) classes.push('selected');

      const cell = el('button', classes.join(' '));
      cell.type = 'button';
      cell.dataset.date = dateStr;

      cell.appendChild(el('span', 'cal-cell-num', String(day)));

      const dots = el('div', 'cal-cell-dots');
      if (studyDates.has(dateStr)) dots.appendChild(el('i', 'dot dot-study'));
      if (taskDates.has(dateStr)) dots.appendChild(el('i', 'dot dot-task'));
      if (reviewDates.has(dateStr)) dots.appendChild(el('i', 'dot dot-review'));
      cell.appendChild(dots);

      grid.appendChild(cell);
    }
  }

  function renderCalendarDayDetails(dateStr) {
    const titleEl = document.getElementById('cal-selected-date-title');
    const container = document.getElementById('cal-day-details');
    clearNode(container);

    const targetDate = dateStr || getLocalDateString();
    titleEl.textContent = formatDisplayDate(targetDate);

    const daySessions = state.sessions.filter((s) => s.date === targetDate);
    const dayTasks = state.tasks.filter((t) => t.date === targetDate);
    const dayReview = state.reviews.find((r) => r.date === targetDate);
    const dayPlan = state.plans.find((p) => p.date === targetDate);

    if (daySessions.length === 0 && dayTasks.length === 0 && !dayReview && !dayPlan) {
      container.appendChild(el('div', 'empty-state', 'No study sessions, tasks, plans, or reviews recorded on this date.'));
      return;
    }

    // Study Block
    if (daySessions.length > 0) {
      const block = el('div', 'detail-block');
      const totalMins = daySessions.reduce((a, s) => a + (Number(s.minutes) || 0), 0);
      const totalPyqs = daySessions.reduce((a, s) => a + (Number(s.pyqs) || 0), 0);
      block.appendChild(el('h4', '', `Study Logged — ${formatHours(totalMins)} (${totalPyqs} PYQs)`));

      const ul = el('ul', 'detail-list');
      daySessions.forEach((s) => {
        const text = `${s.subject}: ${s.minutes}m${s.pyqs ? ` • ${s.pyqs} Qs` : ''} — ${s.topic || 'Session'}`;
        ul.appendChild(el('li', '', text));
      });
      block.appendChild(ul);
      container.appendChild(block);
    }

    // Tasks Block
    if (dayTasks.length > 0) {
      const block = el('div', 'detail-block');
      const done = dayTasks.filter((t) => t.completed).length;
      block.appendChild(el('h4', '', `Tasks — ${done}/${dayTasks.length} Completed`));
      const ul = el('ul', 'detail-list');
      dayTasks.forEach((t) => {
        ul.appendChild(el('li', '', `${t.completed ? '[Done]' : '[Pending]'} ${t.title} (${t.category})`));
      });
      block.appendChild(ul);
      container.appendChild(block);
    }

    // Review Block
    if (dayReview) {
      const block = el('div', 'detail-block');
      block.appendChild(el('h4', '', `Daily Review — ${dayReview.score}/10 (${dayReview.mood})`));
      const ul = el('ul', 'detail-list');
      if (dayReview.wins) ul.appendChild(el('li', '', `Wins: ${dayReview.wins}`));
      if (dayReview.mistakes) ul.appendChild(el('li', '', `Weak areas: ${dayReview.mistakes}`));
      if (dayReview.fix) ul.appendChild(el('li', '', `Fix: ${dayReview.fix}`));
      block.appendChild(ul);
      container.appendChild(block);
    }

    // Plan Block
    if (dayPlan) {
      const block = el('div', 'detail-block');
      block.appendChild(el('h4', '', `Saved Plan (Bio ${dayPlan.bioHrs}h / Phy ${dayPlan.phyHrs}h / Chem ${dayPlan.chemHrs}h)`));
      const ul = el('ul', 'detail-list');
      [dayPlan.p1, dayPlan.p2, dayPlan.p3].filter(Boolean).forEach((p, idx) => {
        ul.appendChild(el('li', '', `P${idx + 1}: ${p}`));
      });
      if (dayPlan.morning) ul.appendChild(el('li', '', `Morning: ${dayPlan.morning}`));
      if (dayPlan.afternoon) ul.appendChild(el('li', '', `Afternoon: ${dayPlan.afternoon}`));
      if (dayPlan.evening) ul.appendChild(el('li', '', `Evening: ${dayPlan.evening}`));
      block.appendChild(ul);
      container.appendChild(block);
    }
  }

  /* ========================================================================
     11. ANALYTICS & RESPONSIVE HIGH-DPI CANVAS CHARTS
     ======================================================================== */

  function getRangeDateList(days) {
    const today = getLocalDateString();
    const list = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      list.push(addDays(today, -i));
    }
    return list;
  }

  function setupHiDPICanvas(canvas, cssHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const parentWidth = canvas.parentElement ? canvas.parentElement.clientWidth : 320;
    const width = Math.max(260, parentWidth);
    const height = cssHeight;

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  function getThemeColors() {
    const styles = getComputedStyle(document.documentElement);
    return {
      textSecondary: styles.getPropertyValue('--text-secondary').trim() || '#94a3b8',
      textMuted: styles.getPropertyValue('--text-muted').trim() || '#64748b',
      border: styles.getPropertyValue('--border-strong').trim() || 'rgba(148,163,184,0.25)',
      accent: styles.getPropertyValue('--accent').trim() || '#6366f1',
      success: styles.getPropertyValue('--success').trim() || '#10b981',
      warning: styles.getPropertyValue('--warning').trim() || '#f59e0b'
    };
  }

  function drawStudyHoursChart(dates, dailyHours) {
    const canvas = document.getElementById('chart-study-hours');
    if (!canvas) return;
    const { ctx, width, height } = setupHiDPICanvas(canvas, 190);
    const colors = getThemeColors();

    ctx.clearRect(0, 0, width, height);

    const pad = { top: 22, right: 12, bottom: 28, left: 32 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const goal = Number(state.settings.dailyGoal) || 9;
    const maxData = Math.max(...dailyHours, 1);
    const maxY = Math.max(Math.ceil(maxData), Math.ceil(goal), 4);

    // Horizontal grid lines & Y labels
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const steps = 4;
    for (let i = 0; i <= steps; i += 1) {
      const val = (maxY / steps) * i;
      const y = pad.top + plotH - (val / maxY) * plotH;

      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = colors.textMuted;
      ctx.fillText(`${val.toFixed(0)}h`, pad.left - 6, y);
    }

    // Daily goal dashed reference line
    if (goal <= maxY) {
      const goalY = pad.top + plotH - (goal / maxY) * plotH;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = colors.success;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pad.left, goalY);
      ctx.lineTo(width - pad.right, goalY);
      ctx.stroke();
      ctx.restore();
    }

    // Bars
    const count = dates.length;
    const slotW = plotW / count;
    const barW = Math.max(4, Math.min(26, slotW * 0.62));
    const labelEvery = count <= 7 ? 1 : (count <= 14 ? 2 : 5);

    dates.forEach((d, idx) => {
      const hrs = dailyHours[idx];
      const barH = (hrs / maxY) * plotH;
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + plotH - barH;

      if (hrs > 0) {
        ctx.fillStyle = hrs >= goal ? colors.success : colors.accent;
        const r = Math.min(4, barW / 2, barH);
        ctx.beginPath();
        ctx.moveTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.lineTo(x + barW - r, y);
        ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
        ctx.lineTo(x + barW, pad.top + plotH);
        ctx.lineTo(x, pad.top + plotH);
        ctx.closePath();
        ctx.fill();

        if (count <= 7) {
          ctx.fillStyle = colors.textSecondary;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(hrs.toFixed(1), x + barW / 2, y - 4);
        }
      }

      if (idx % labelEvery === 0 || idx === count - 1) {
        const dt = parseLocalDate(d);
        const lbl = count <= 7
          ? dt.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 3)
          : `${dt.getDate()}/${dt.getMonth() + 1}`;
        ctx.fillStyle = colors.textMuted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(lbl, x + barW / 2, pad.top + plotH + 8);
      }
    });
  }

  function drawProductivityChart(dates, scores) {
    const canvas = document.getElementById('chart-productivity');
    if (!canvas) return;
    const { ctx, width, height } = setupHiDPICanvas(canvas, 160);
    const colors = getThemeColors();

    ctx.clearRect(0, 0, width, height);

    const validPoints = [];
    dates.forEach((d, i) => {
      if (scores[i] !== null) validPoints.push({ idx: i, date: d, score: scores[i] });
    });

    if (validPoints.length === 0) {
      ctx.fillStyle = colors.textMuted;
      ctx.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Save daily reviews to see productivity trend', width / 2, height / 2);
      return;
    }

    const pad = { top: 18, right: 14, bottom: 26, left: 28 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    // Grid lines for 0, 5, 10
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    [0, 5, 10].forEach((val) => {
      const y = pad.top + plotH - (val / 10) * plotH;
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = colors.textMuted;
      ctx.fillText(String(val), pad.left - 6, y);
    });

    const getX = (idx) => {
      if (dates.length === 1) return pad.left + plotW / 2;
      return pad.left + (idx / (dates.length - 1)) * plotW;
    };
    const getY = (score) => pad.top + plotH - (score / 10) * plotH;

    // Connecting line
    ctx.strokeStyle = colors.warning;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    validPoints.forEach((pt, i) => {
      const x = getX(pt.idx);
      const y = getY(pt.score);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Points & X-axis labels
    validPoints.forEach((pt) => {
      const x = getX(pt.idx);
      const y = getY(pt.score);

      ctx.fillStyle = colors.warning;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = colors.textSecondary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(pt.score), x, y - 6);
    });

    // First & Last date labels on X axis
    ctx.fillStyle = colors.textMuted;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(formatShortDate(dates[0]), pad.left, pad.top + plotH + 8);
    ctx.textAlign = 'right';
    ctx.fillText(formatShortDate(dates[dates.length - 1]), width - pad.right, pad.top + plotH + 8);
  }

  function renderAnalytics() {
    const days = state.analyticsDays;
    const dates = getRangeDateList(days);
    const dateSet = new Set(dates);

    const rangeSessions = state.sessions.filter((s) => dateSet.has(s.date));
    const rangeTasks = state.tasks.filter((t) => dateSet.has(t.date));

    const totalMinutes = rangeSessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
    const totalHours = totalMinutes / 60;
    const avgHours = totalHours / days;
    const totalPyqs = rangeSessions.reduce((acc, s) => acc + (Number(s.pyqs) || 0), 0);

    const completedTasks = rangeTasks.filter((t) => t.completed).length;
    const taskRate = rangeTasks.length > 0 ? Math.round((completedTasks / rangeTasks.length) * 100) : 0;

    // Active study days (consistency)
    const activeStudyDays = new Set(rangeSessions.filter((s) => Number(s.minutes) > 0).map((s) => s.date)).size;

    document.getElementById('an-total-hours').textContent = `${totalHours.toFixed(1)}h`;
    document.getElementById('an-avg-hours').textContent = `${avgHours.toFixed(1)}h (${activeStudyDays}/${days}d)`;
    document.getElementById('an-total-pyqs').textContent = String(totalPyqs);
    document.getElementById('an-task-rate').textContent = `${taskRate}%`;

    // Subject breakdown
    const subjectMins = { Biology: 0, Physics: 0, Chemistry: 0, Revision: 0 };
    rangeSessions.forEach((s) => {
      if (Object.prototype.hasOwnProperty.call(subjectMins, s.subject)) {
        subjectMins[s.subject] += Number(s.minutes) || 0;
      } else {
        subjectMins.Revision += Number(s.minutes) || 0;
      }
    });
    renderSubjectBars(document.getElementById('an-subject-breakdown'), subjectMins);

    // Daily arrays for charts
    const dailyHours = dates.map((d) => {
      const mins = rangeSessions
        .filter((s) => s.date === d)
        .reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
      return Number((mins / 60).toFixed(2));
    });

    const reviewMap = new Map(state.reviews.map((r) => [r.date, Number(r.score)]));
    const dailyScores = dates.map((d) => (reviewMap.has(d) ? reviewMap.get(d) : null));

    // Draw only when analytics subtab is visible or immediately after frame
    requestAnimationFrame(() => {
      const analyticsSubtab = document.getElementById('subtab-analytics');
      if (analyticsSubtab && analyticsSubtab.classList.contains('active') && state.activeView === 'track') {
        drawStudyHoursChart(dates, dailyHours);
        drawProductivityChart(dates, dailyScores);
      }
    });
  }

  /* ========================================================================
     12. SETTINGS, JSON EXPORT / IMPORT & RESET
     ======================================================================== */

  function openSettingsModal() {
    document.getElementById('set-exam-name').value = state.settings.examName || 'NEET 2027';
    document.getElementById('set-exam-date').value = state.settings.examDate || '2027-05-02';
    document.getElementById('set-daily-goal').value = String(state.settings.dailyGoal || 9);
    openModal('modal-settings');
  }

  async function handleSettingsSubmit(e) {
    e.preventDefault();
    const examName = document.getElementById('set-exam-name').value.trim() || 'NEET 2027';
    const examDate = document.getElementById('set-exam-date').value || '2027-05-02';
    const dailyGoal = parseFloat(document.getElementById('set-daily-goal').value);

    if (Number.isNaN(dailyGoal) || dailyGoal < 1 || dailyGoal > 18) {
      showToast('Daily goal must be between 1 and 18 hours.');
      return;
    }

    state.settings = {
      ...state.settings,
      key: 'appSettings',
      examName,
      examDate,
      dailyGoal
    };

    try {
      await dbPut(STORES.SETTINGS, state.settings);
      closeModal('modal-settings');
      refreshAllViews();
      showToast('Settings saved');
    } catch (err) {
      console.error(err);
      showToast('Failed to save settings.');
    }
  }

  async function handleExportBackup() {
    try {
      const payload = {
        app: 'NEET Focus OS',
        schemaVersion: DB_VERSION,
        exportedAt: new Date().toISOString(),
        data: {
          tasks: state.tasks,
          chapters: state.chapters,
          sessions: state.sessions,
          reviews: state.reviews,
          plans: state.plans,
          settings: state.settings
        }
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `neet-focus-os-backup-${getLocalDateString()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast('Backup JSON downloaded');
    } catch (err) {
      console.error(err);
      showToast('Export failed.');
    }
  }

  async function handleImportBackup(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data = parsed && parsed.data ? parsed.data : parsed;

      if (!data || !Array.isArray(data.tasks) || !Array.isArray(data.sessions)) {
        showToast('Invalid backup JSON file.');
        return;
      }

      if (!window.confirm('Importing this backup will replace your current local data. Continue?')) {
        return;
      }

      // Clear and repopulate all stores safely
      await Promise.all([
        dbClearStore(STORES.TASKS),
        dbClearStore(STORES.CHAPTERS),
        dbClearStore(STORES.SESSIONS),
        dbClearStore(STORES.REVIEWS),
        dbClearStore(STORES.PLANS)
      ]);

      const tasks = Array.isArray(data.tasks) ? data.tasks : [];
      const chapters = Array.isArray(data.chapters) ? data.chapters : [];
      const sessions = Array.isArray(data.sessions) ? data.sessions : [];
      const reviews = Array.isArray(data.reviews) ? data.reviews : [];
      const plans = Array.isArray(data.plans) ? data.plans : [];

      for (const item of tasks) if (item && item.id) await dbPut(STORES.TASKS, item);
      for (const item of chapters) if (item && item.id) await dbPut(STORES.CHAPTERS, item);
      for (const item of sessions) if (item && item.id) await dbPut(STORES.SESSIONS, item);
      for (const item of reviews) if (item && item.date) await dbPut(STORES.REVIEWS, item);
      for (const item of plans) if (item && item.date) await dbPut(STORES.PLANS, item);

      if (data.settings && typeof data.settings === 'object') {
        const merged = { ...DEFAULT_SETTINGS, ...data.settings, key: 'appSettings' };
        await dbPut(STORES.SETTINGS, merged);
      }

      await loadAllData();
      applyTheme(state.settings.theme);
      closeModal('modal-settings');
      refreshAllViews();
      showToast('Backup restored successfully!');
    } catch (err) {
      console.error(err);
      showToast('Error reading backup file.');
    }
  }

  async function handleClearAllData() {
    if (!window.confirm('WARNING: This will permanently delete all tasks, chapters, logs, reviews, and plans. Continue?')) {
      return;
    }
    if (!window.confirm('Are you 100% sure? Export a JSON backup first if needed.')) {
      return;
    }

    try {
      await Promise.all(Object.values(STORES).map((storeName) => dbClearStore(storeName)));
      if (state.timerInterval) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
      }

      state.tasks = [];
      state.chapters = [];
      state.sessions = [];
      state.reviews = [];
      state.plans = [];
      state.settings = { ...DEFAULT_SETTINGS };
      state.timer = { ...DEFAULT_TIMER_STATE };

      await dbPut(STORES.SETTINGS, state.settings);
      applyTheme(state.settings.theme);
      updateTimerUI();
      closeModal('modal-settings');
      refreshAllViews();
      showToast('All local data cleared');
    } catch (err) {
      console.error(err);
      showToast('Failed to clear data.');
    }
  }

  /* ========================================================================
     13. MASTER REFRESH & EVENT LISTENERS (ATTACHED ONCE)
     ======================================================================== */

  function refreshAllViews() {
    renderDashboard();
    renderTasksView();
    renderNeetView();
    renderReviewHistory();
    renderCalendar();
    renderCalendarDayDetails(state.selectedCalendarDate);
    renderAnalytics();
  }

  function initEventListeners() {
    // Bottom navigation & inline data-nav links
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.nav;
        switchView(target);
        if (btn.classList.contains('btn-link') && target === 'neet') {
          openSessionModal();
        }
      });
    });

    // Header actions
    document.getElementById('btn-theme-toggle').addEventListener('click', async () => {
      state.settings.theme = state.settings.theme === 'light' ? 'dark' : 'light';
      applyTheme(state.settings.theme);
      await dbPut(STORES.SETTINGS, state.settings);
      if (state.activeView === 'track') renderAnalytics();
      showToast(`Switched to ${state.settings.theme} mode`);
    });

    document.getElementById('btn-open-settings').addEventListener('click', openSettingsModal);

    // PWA Install Button
    const installBtn = document.getElementById('btn-install-pwa');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      installBtn.classList.remove('hidden');
    });

    installBtn.addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      const choice = await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      installBtn.classList.add('hidden');
      if (choice.outcome === 'accepted') {
        showToast('Installing NEET Focus OS...');
      }
    });

    window.addEventListener('appinstalled', () => {
      state.deferredInstallPrompt = null;
      installBtn.classList.add('hidden');
      showToast('App installed on home screen!');
    });

    // Modal close triggers (backdrop & close buttons)
    document.querySelectorAll('[data-close]').forEach((elClose) => {
      elClose.addEventListener('click', () => closeModal(elClose.dataset.close));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal:not(.hidden)').forEach((m) => closeModal(m.id));
      }
    });

    // Timer controls
    document.getElementById('timer-subject').addEventListener('change', async (e) => {
      state.timer.subject = e.target.value;
      await persistTimerState();
    });
    document.getElementById('btn-timer-start').addEventListener('click', handleTimerStart);
    document.getElementById('btn-timer-pause').addEventListener('click', handleTimerPause);
    document.getElementById('btn-timer-save').addEventListener('click', handleTimerSave);
    document.getElementById('btn-timer-reset').addEventListener('click', handleTimerReset);

    // Home quick add task + delegated list actions
    document.getElementById('btn-home-add-task').addEventListener('click', () => openTaskModal(null, getLocalDateString()));
    document.getElementById('home-tasks-list').addEventListener('click', handleTaskListAction);

    // Task Manager view controls
    document.getElementById('btn-open-task-modal').addEventListener('click', () => openTaskModal(null, getLocalDateString()));
    document.getElementById('task-form').addEventListener('submit', handleTaskFormSubmit);
    document.getElementById('task-list').addEventListener('click', handleTaskListAction);

    document.getElementById('task-search').addEventListener('input', (e) => {
      state.taskSearchQuery = e.target.value;
      renderTasksView();
    });

    document.getElementById('task-status-filters').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip[data-filter]');
      if (!chip) return;
      state.taskStatusFilter = chip.dataset.filter;
      document.querySelectorAll('#task-status-filters .chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderTasksView();
    });

    document.getElementById('task-category-filters').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip[data-cat]');
      if (!chip) return;
      state.taskCategoryFilter = chip.dataset.cat;
      document.querySelectorAll('#task-category-filters .chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderTasksView();
    });

    // NEET Tracker view controls
    document.getElementById('btn-open-chapter-modal').addEventListener('click', () => openChapterModal(null));
    document.getElementById('btn-open-session-modal').addEventListener('click', () => openSessionModal());
    document.getElementById('chapter-form').addEventListener('submit', handleChapterFormSubmit);
    document.getElementById('session-form').addEventListener('submit', handleSessionFormSubmit);

    document.getElementById('neet-subject-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn[data-subject]');
      if (!btn) return;
      state.neetActiveSubject = btn.dataset.subject;
      document.querySelectorAll('#neet-subject-tabs .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderNeetView();
    });

    document.getElementById('neet-status-filter').addEventListener('change', (e) => {
      state.neetStatusFilter = e.target.value;
      renderNeetView();
    });

    document.getElementById('neet-chapter-list').addEventListener('click', handleChapterListAction);
    document.getElementById('neet-session-list').addEventListener('click', handleSessionListAction);

    // Review & Tomorrow Plan subtabs
    document.getElementById('review-subtabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn[data-subtab]');
      if (!btn) return;
      const target = btn.dataset.subtab;
      document.querySelectorAll('#review-subtabs .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('#view-review .subtab').forEach((st) => {
        st.classList.toggle('active', st.id === `subtab-${target}`);
      });
    });

    document.getElementById('review-score').addEventListener('input', (e) => {
      document.getElementById('review-score-val').textContent = e.target.value;
    });

    document.getElementById('review-mood-picker').addEventListener('click', (e) => {
      const btn = e.target.closest('.mood-btn[data-mood]');
      if (!btn) return;
      setMoodPicker(btn.dataset.mood);
    });

    document.getElementById('review-date').addEventListener('change', (e) => {
      loadReviewForDate(e.target.value);
    });

    document.getElementById('review-form').addEventListener('submit', handleReviewFormSubmit);
    document.getElementById('review-history-list').addEventListener('click', handleReviewHistoryAction);

    document.getElementById('plan-date').addEventListener('change', (e) => {
      loadPlanForDate(e.target.value);
    });
    document.getElementById('plan-form').addEventListener('submit', handlePlanFormSubmit);
    document.getElementById('btn-push-plan-tasks').addEventListener('click', handlePushPlanToTasks);

    // Track (Calendar & Analytics) subtabs
    document.getElementById('track-subtabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn[data-subtab]');
      if (!btn) return;
      const target = btn.dataset.subtab;
      document.querySelectorAll('#track-subtabs .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('#view-track .subtab').forEach((st) => {
        st.classList.toggle('active', st.id === `subtab-${target}`);
      });
      if (target === 'analytics') renderAnalytics();
    });

    document.getElementById('cal-prev').addEventListener('click', () => {
      state.calendarMonth -= 1;
      if (state.calendarMonth < 0) {
        state.calendarMonth = 11;
        state.calendarYear -= 1;
      }
      renderCalendar();
    });

    document.getElementById('cal-next').addEventListener('click', () => {
      state.calendarMonth += 1;
      if (state.calendarMonth > 11) {
        state.calendarMonth = 0;
        state.calendarYear += 1;
      }
      renderCalendar();
    });

    document.getElementById('calendar-grid').addEventListener('click', (e) => {
      const cell = e.target.closest('.cal-cell[data-date]');
      if (!cell) return;
      state.selectedCalendarDate = cell.dataset.date;
      renderCalendar();
      renderCalendarDayDetails(state.selectedCalendarDate);
    });

    document.getElementById('analytics-range-filters').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip[data-days]');
      if (!chip) return;
      state.analyticsDays = parseInt(chip.dataset.days, 10) || 7;
      document.querySelectorAll('#analytics-range-filters .chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderAnalytics();
    });

    // Settings & Backup
    document.getElementById('settings-form').addEventListener('submit', handleSettingsSubmit);
    document.getElementById('btn-export-data').addEventListener('click', handleExportBackup);
    document.getElementById('input-import-data').addEventListener('change', handleImportBackup);
    document.getElementById('btn-clear-data').addEventListener('click', handleClearAllData);

    // Debounced chart redraw on mobile orientation change / resize
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.activeView === 'track') renderAnalytics();
      }, 150);
    });

    // Re-sync timer display immediately when tab wakes up on Android Chrome
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.timer.running) {
        updateTimerUI();
      }
    });
  }

  /* ========================================================================
     14. SERVICE WORKER REGISTRATION & APP BOOTSTRAP
     ======================================================================== */

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('service-worker.js').catch((err) => {
        console.warn('Service Worker registration skipped:', err.message);
      });
    }
  }

  async function bootstrap() {
    try {
      state.db = await openDatabase();
      await loadAllData();

      const today = getLocalDateString();
      const tomorrow = addDays(today, 1);

      state.selectedCalendarDate = today;
      applyTheme(state.settings.theme);

      // Initialize default dates on inputs
      document.getElementById('review-date').value = today;
      document.getElementById('plan-date').value = tomorrow;
      document.getElementById('task-date').value = today;
      document.getElementById('session-date').value = today;

      initEventListeners();

      // Resume running timer if app was closed while timer was active
      if (state.timer.running && state.timer.startTimestamp) {
        startTimerTicker();
      }
      updateTimerUI();

      loadReviewForDate(today);
      loadPlanForDate(tomorrow);
      refreshAllViews();
      registerServiceWorker();
    } catch (err) {
      console.error('App initialization failed:', err);
      showToast('Storage error: Please enable browser storage and reload.');
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
// Quick Add Button - Action Menu
document.addEventListener('DOMContentLoaded', () => {
  const quickAddBtn = document.getElementById('btn-quick-add');
  if (!quickAddBtn) return;

  // Create the Quick Add popup menu once
  const overlay = document.createElement('div');
  overlay.id = 'quick-add-overlay';
  overlay.style.cssText = `
    position: fixed; inset: 0; background: rgba(0,0,0,0.65);
    display: none; align-items: flex-end; justify-content: center;
    z-index: 9999; padding: 16px;
  `;

  overlay.innerHTML = `
    <div style="
      width: 100%; max-width: 420px; background: #161822;
      border: 1px solid rgba(255,255,255,0.12); border-radius: 16px;
      padding: 16px; display: flex; flex-direction: column; gap: 10px;
    ">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <strong style="color:#fff; font-size:16px;">Quick Add</strong>
        <button id="quick-add-close" style="background:none; border:none; color:#9aa0b4; font-size:20px; cursor:pointer;">✕</button>
      </div>
      <button class="btn btn-secondary" data-jump-tab="Tasks">✅ Add New Task</button>
      <button class="btn btn-secondary" data-jump-tab="NEET">📖 Log NEET Chapter / Revision</button>
      <button class="btn btn-secondary" data-jump-tab="Review">📝 Add Mistake / Review Note</button>
    </div>
  `;

  document.body.appendChild(overlay);

  const closeMenu = () => { overlay.style.display = 'none'; };

  quickAddBtn.addEventListener('click', () => {
    overlay.style.display = 'flex';
  });

  overlay.querySelector('#quick-add-close').addEventListener('click', closeMenu);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeMenu();
  });

  // Switch tabs by triggering the existing bottom nav button
  overlay.querySelectorAll('[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetText = btn.getAttribute('data-jump-tab').toLowerCase();
      const navButtons = Array.from(document.querySelectorAll('nav button, .bottom-nav button, [data-tab]'));
      const match = navButtons.find((b) =>
        b.textContent.toLowerCase().includes(targetText) ||
        (b.getAttribute('data-tab') || '').toLowerCase().includes(targetText)
      );
      if (match) match.click();
      closeMenu();
    });
  });
});

