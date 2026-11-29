(() => {
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^\d{2}:\d{2}$/;
  const EVENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

  const state = {
    eventName: '',
    participantName: '',
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    useLocalTZ: true,
    startDate: null,
    endDate: null,
    dayStart: '09:00',
    dayEnd: '18:00',
    slotMinutes: 30,
    daysOfWeek: new Set([1,2,3,4,5]),
    // availability map: isoDate -> { timeKey -> Set(participantName) }
    availability: new Map(),
    meKey: null,
    anonymousToken: null,
    participantId: null,
    eventId: null,
    db: null,
    auth: null,
    unsub: null,
    isHost: false,
    calMonth: null,
    persistTimer: null,
    participantCount: 0, // Added for dynamic coloring
    displayNames: new Map(), // participantId -> display name, from the participants snapshot
  };

  const els = {
    eventName: document.getElementById('eventName'),
    eventNameRow: document.getElementById('eventNameRow'),
    pageTitle: document.getElementById('pageTitle'),
    participantName: document.getElementById('participantName'),
    startDate: document.getElementById('startDate'),
    endDate: document.getElementById('endDate'),
    dayStart: document.getElementById('dayStart'),
    dayEnd: document.getElementById('dayEnd'),
    slotMinutes: document.getElementById('slotMinutes'),
    tzDisplay: document.getElementById('tzDisplay'),
    toggleLocalTZ: document.getElementById('toggleLocalTZ'),
    applySettings: document.getElementById('applySettings'),
    dowPicker: document.querySelector('.dow-picker'),
    grid: document.getElementById('availabilityGrid'),
    bestSlots: document.getElementById('bestSlots'),
    selectAll: document.getElementById('selectAll'),
    clearAll: document.getElementById('clearAll'),
    invertSel: document.getElementById('invertSel'),
    copyPrevDay: document.getElementById('copyPrevDay'),
    participantsList: document.getElementById('participantsList'),
    liveBadge: document.getElementById('liveBadge'),
    minAvailable: document.getElementById('minAvailable'),
    statusDisplay: document.getElementById('statusDisplay'),
    eventSettings: document.getElementById('eventSettings'),
    eventSettingsHeader: document.getElementById('eventSettingsHeader'),
    createEventBtn: document.getElementById('createEventBtn'),
    eventLink: document.getElementById('eventLink'),
    copyEventLink: document.getElementById('copyEventLink'),
  };

  init();

  function init() {
    console.log('[Scheduler] Init started.');
    restoreFromURL();
    const isSharedEvent = !!state.eventId;

    if (isSharedEvent) {
      console.log(`[Scheduler] Detected shared event ID: ${state.eventId}`);
      showStatus('Loading event...');
      if (!window.FIREBASE_CONFIG || window.FIREBASE_CONFIG.apiKey === "YOUR_API_KEY") {
        console.error('[Scheduler] Firebase config is missing or invalid.');
        showStatus('Live sharing is not configured. Cannot load event.', true);
        return;
      }
    } else {
      // Not loading a shared event, restore local draft
      restoreDraft();
    }
    state.meKey = getMeKey();
    updateTZDisplay();
    initDOW();

    // Defaults: next 7 days if none provided AND it's not a shared event
    if (!isSharedEvent && (!state.startDate || !state.endDate)) {
      const today = new Date();
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      state.startDate = start;
      state.endDate = end;
      if (els.startDate) els.startDate.value = formatISODate(start);
      if (els.endDate) els.endDate.value = formatISODate(end);
    }

    attachHandlers();
    document.addEventListener('mouseup', () => { isDragging = false; }, { passive: true });
    // Calendar picker
    if (typeof window.initCalendar === 'function') window.initCalendar();
    
    // Only render grid if it's NOT a shared event. Shared events render inside the subscription callback.
    if (!isSharedEvent && state.startDate && state.endDate) {
        renderGrid();
    }

    // Ensure live badge starts hidden (CSS default: none, but guard here too)
    setLive(false);
    
    // Initialize Firebase lazily after UI is ready
    if (typeof window.initFirebase === 'function') window.initFirebase();
    updateControlsForRole();
    console.log('[Scheduler] Init finished.');
  }

  function getMeKey() {
    return state.meKey || `Guest-${getAnonymousToken()}`;
  }

  function getAnonymousToken() {
    if (state.anonymousToken) return state.anonymousToken;
    const storageKey = 'scheduleParticipantToken';
    try {
      const existing = localStorage.getItem(storageKey);
      if (existing && /^[a-z0-9]{8}$/i.test(existing)) {
        state.anonymousToken = existing;
        return existing;
      }
      const bytes = crypto.getRandomValues(new Uint8Array(4));
      const token = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(storageKey, token);
      state.anonymousToken = token;
      return token;
    } catch (_) {
      state.anonymousToken = Math.random().toString(16).slice(2, 10);
      return state.anonymousToken;
    }
  }

  async function computeParticipantId() {
    const uid = state.auth?.currentUser?.uid;
    if (!state.eventId || !uid) return null;
    const previousKey = state.meKey;
    state.participantId = uid;
    state.meKey = uid;
    if (previousKey && previousKey !== uid) {
      for (const dayMap of state.availability.values()) {
        for (const participantSet of dayMap.values()) {
          if (participantSet.delete(previousKey)) participantSet.add(uid);
        }
      }
    }
    return uid;
  }

  function attachHandlers() {
    els.applySettings?.addEventListener('click', () => {
      if (!readSettingsFromForm()) return;
      persistDraft();
      renderGrid();
      if (els.pageTitle) els.pageTitle.textContent = state.eventName || 'Plan a Time Together';
      computeBest();
      // If bound to an event, persist settings
      if (typeof window.persistEventMeta === 'function') window.persistEventMeta();
    });

    els.toggleLocalTZ?.addEventListener('click', () => {
      state.useLocalTZ = true;
      state.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      updateTZDisplay();
    });

    els.participantName?.addEventListener('input', () => {
      state.participantName = (els.participantName?.value || '').trim();
    });

    els.minAvailable?.addEventListener('change', () => computeBest());

    // Manual save button for explicit user action
    const saveAvailabilityBtn = document.getElementById('saveAvailabilityBtn');
    saveAvailabilityBtn?.addEventListener('click', async () => {
      console.log('[Scheduler] Manual save triggered');
      
      // Update state from inputs
      state.participantName = (els.participantName?.value || '').trim();
      
      // If not in an event yet, must create one first
      if (!state.eventId) {
        showToast('⚠️ Please create an event link first (below in "Share" section)', 4000);
        return;
      }
      
      // Ensure Firebase is ready
      if (!state.db || !state.auth) {
        showToast('⚠️ Connection not ready. Please wait and try again.', 3000);
        return;
      }
      
      // Change button to show saving state
      const originalText = saveAvailabilityBtn.textContent;
      saveAvailabilityBtn.textContent = '💾 Saving...';
      saveAvailabilityBtn.disabled = true;
      
      try {
        await window.ensureSignedIn();
        await computeParticipantId();
        
        // Persist to Firestore
        if (typeof window.persistMyAvailability === 'function') {
          await window.persistMyAvailability();
          showToast('✅ Your availability has been saved!', 2000);
          
          // Visual feedback - temporarily change button text
          saveAvailabilityBtn.textContent = '✅ Saved!';
          setTimeout(() => {
            saveAvailabilityBtn.textContent = originalText;
            saveAvailabilityBtn.disabled = false;
          }, 2000);
        } else {
          throw new Error('Save function not available');
        }
      } catch (err) {
        console.error('[Scheduler] Manual save failed:', err);
        showToast('❌ Failed to save. Check your connection.', 3000);
        saveAvailabilityBtn.textContent = originalText;
        saveAvailabilityBtn.disabled = false;
      }
    });

    const createEventBtn = document.getElementById('createEventBtn');
    const eventLink = document.getElementById('eventLink');
    const copyEventLink = document.getElementById('copyEventLink');
    
    copyEventLink?.addEventListener('click', async () => {
      if (!eventLink?.value) return;
      try { await navigator.clipboard.writeText(eventLink.value); showToast('Link copied'); } catch (_) { showToast('Copy failed'); }
    });

    createEventBtn?.addEventListener('click', async () => {
      // Guard: config missing
      if (!window.FIREBASE_CONFIG) {
        alert('Live sharing is not configured. Please add your Firebase config in assets/js/firebase-config.js and reload.');
        return;
      }
      const originalText = createEventBtn.textContent;
      createEventBtn.disabled = true;
      createEventBtn.textContent = 'Creating event…';
      try {
        if (!state.db && typeof window.initFirebase === 'function') await window.initFirebase();
        if (!state.db) throw new Error('Live sharing is still initializing. Please try again in a moment.');
        if (!readSettingsFromForm()) return;
        if (els.pageTitle) els.pageTitle.textContent = state.eventName || 'Plan a Time Together';
        await window.ensureSignedIn();
        const eventId = await window.createOrEnsureEvent();
        if (!eventId) throw new Error('Unable to create an event.');
        state.eventId = eventId;
        state.participantName = (els.participantName?.value || '').trim();
        await computeParticipantId();
        const url = new URL('/schedule/', location.origin);
        url.searchParams.set('event', eventId);
        eventLink.value = url.toString();
        try { await navigator.clipboard.writeText(eventLink.value); } catch (_) {}
        window.subscribeToEvent(eventId);
        await window.persistEventMeta();
        await window.persistMyAvailability();
        updateControlsForRole();
        showToast('Event link created. You can now share it.');
      } catch (error) {
        console.error('[Scheduler] Event creation failed:', error);
        const message = error?.code === 'auth/operation-not-allowed'
          ? 'Anonymous sign-in is disabled in Firebase Authentication.'
          : error?.code === 'permission-denied'
            ? 'Firebase denied this request. Confirm the new Firestore rules are published.'
            : (error?.message || 'Unable to create the event. Please try again.');
        showStatus(message, true);
        showToast(message, 5000);
      } finally {
        createEventBtn.disabled = false;
        createEventBtn.textContent = originalText;
      }
    });

    els.selectAll?.addEventListener('click', () => bulkSelect('all'));
    els.clearAll?.addEventListener('click', () => bulkSelect('clear'));
    els.invertSel?.addEventListener('click', () => bulkSelect('invert'));
    els.copyPrevDay?.addEventListener('click', () => copyPreviousDay());
  }

  function readSettingsFromForm() {
    const startDate = parseDateInput(els.startDate?.value);
    const endDate = parseDateInput(els.endDate?.value);
    const startMinutes = timeStringToMinutes(els.dayStart?.value || '09:00');
    const endMinutes = timeStringToMinutes(els.dayEnd?.value || '18:00');

    if (!startDate || !endDate) {
      showToast('Choose a start and end date first.');
      return false;
    }
    if (endDate < startDate) {
      showToast('End date must be on or after the start date.');
      return false;
    }
    if (startMinutes >= endMinutes) {
      showToast('Daily end time must be later than daily start time.');
      return false;
    }
    if (!state.daysOfWeek.size) {
      showToast('Select at least one day of the week.');
      return false;
    }

    state.eventName = (els.eventName?.value || '').trim();
    state.participantName = (els.participantName?.value || '').trim();
    state.meKey = getMeKey();
    state.startDate = startDate;
    state.endDate = endDate;
    state.dayStart = els.dayStart?.value || '09:00';
    state.dayEnd = els.dayEnd?.value || '18:00';
    state.slotMinutes = Number(els.slotMinutes?.value || 30);
    return true;
  }

  function updateTZDisplay() {
    if (els.tzDisplay) els.tzDisplay.textContent = state.tz + (state.useLocalTZ ? ' (local)' : '');
  }

  function initDOW() {
    if (!els.dowPicker) return;
    els.dowPicker.querySelectorAll('button').forEach(btn => {
      const dow = Number(btn.getAttribute('data-dow'));
      syncDowButton(btn, state.daysOfWeek.has(dow));
      btn.addEventListener('click', () => {
        if (state.daysOfWeek.has(dow)) state.daysOfWeek.delete(dow); else state.daysOfWeek.add(dow);
        syncDowButton(btn, state.daysOfWeek.has(dow));
      });
    });
  }
  function syncDowButton(btn, on) {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
  }

  function parseDateInput(v) {
    if (!v) return null;
    const d = new Date(v + 'T00:00:00');
    return isNaN(d.getTime()) ? null : d;
  }

  function formatISODate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function timeStringToMinutes(t) {
    const [h, m] = (t || '00:00').split(':').map(Number);
    return h * 60 + (m || 0);
  }

  function minutesToTimeString(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0');
  }

  function* dateRange(start, end) {
    const d = new Date(start);
    while (d <= end) {
      yield new Date(d);
      d.setDate(d.getDate() + 1);
    }
  }

  function clearGrid() {
    if (els.grid) els.grid.innerHTML = '';
  }

  function renderGrid(resetMyToggles = true) {
    if (!els.grid || !state.startDate || !state.endDate) {
      console.warn('[Scheduler] renderGrid skipped: missing grid element or dates', {
        hasGrid: !!els.grid,
        hasStartDate: !!state.startDate,
        hasEndDate: !!state.endDate
      });
      return;
    }
    try {
      console.log('[Scheduler] Rendering grid...');
      clearGrid();
      const startMin = timeStringToMinutes(state.dayStart);
      const endMin = timeStringToMinutes(state.dayEnd);
      const slot = Math.max(5, state.slotMinutes);
      const timeKeys = [];
      for (let m = startMin; m < endMin; m += slot) timeKeys.push(minutesToTimeString(m));

      // Header row
      const header = document.createElement('div');
      header.className = 'grid-row header-row';
      header.appendChild(cell('Time', 'time-col head'));
      for (const day of dateRange(state.startDate, state.endDate)) {
        if (!state.daysOfWeek.has(day.getDay())) continue;
        header.appendChild(cell(day.toLocaleDateString(undefined, { weekday:'short', month:'short', day:'numeric' }), 'day-col head'));
      }
      els.grid.appendChild(header);

      // Body rows
      timeKeys.forEach((tk) => {
        const row = document.createElement('div');
        row.className = 'grid-row';
        row.appendChild(cell(tk, 'time-col'));
        for (const day of dateRange(state.startDate, state.endDate)) {
          if (!state.daysOfWeek.has(day.getDay())) continue;
          const iso = formatISODate(day);
          const key = iso + ' ' + tk;
          const c = cell('', 'slot');
          c.setAttribute('role','gridcell');
          c.dataset.key = key;
          if (resetMyToggles) ensureSlot(key, state.meKey, false);
          paintSlot(c);
          attachSlotHandlers(c);
          row.appendChild(c);
        }
        els.grid.appendChild(row);
      });

      computeBest();
      console.log('[Scheduler] Grid rendered successfully');
    } catch (error) {
      console.error('[Scheduler] Error rendering grid:', error);
      showStatus(`Error rendering grid. Check console.`, true);
    }
  }

  function cell(text, cls='') {
    const el = document.createElement('div');
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  }

  let isDragging = false;
  let dragModeSelect = true; // true => add, false => remove
  let slotAlreadyToggledThisSession = false; // avoid double-toggle from mousedown + click

  function attachSlotHandlers(c) {
    c.addEventListener('mousedown', (e) => {
      e.preventDefault();
      isDragging = true;
      slotAlreadyToggledThisSession = true;
      const hasMe = slotHasMe(c.dataset.key);
      dragModeSelect = !hasMe;
      toggleMyAvailability(c.dataset.key, dragModeSelect);
      paintSlot(c);
    });
    c.addEventListener('mouseenter', () => {
      if (!isDragging) return;
      toggleMyAvailability(c.dataset.key, dragModeSelect);
      paintSlot(c);
    });
    c.addEventListener('click', () => {
      if (slotAlreadyToggledThisSession) {
        slotAlreadyToggledThisSession = false;
        return;
      }
      toggleMyAvailability(c.dataset.key, !slotHasMe(c.dataset.key));
      paintSlot(c);
    });

    // Keyboard support
    c.tabIndex = 0;
    c.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        toggleMyAvailability(c.dataset.key, !slotHasMe(c.dataset.key));
        paintSlot(c);
      }
    });
  }

  function ensureSlot(timeKey, participant, make) {
    const [dateIso] = timeKey.split(' ');
    if (!state.availability.has(dateIso)) state.availability.set(dateIso, new Map());
    const dayMap = state.availability.get(dateIso);
    if (!dayMap.has(timeKey)) dayMap.set(timeKey, new Set());
    if (make && participant) dayMap.get(timeKey).add(participant);
    return dayMap.get(timeKey);
  }

  function slotHasMe(timeKey) {
    const [dateIso] = timeKey.split(' ');
    const dayMap = state.availability.get(dateIso);
    const set = dayMap?.get(timeKey);
    return !!set && set.has(state.meKey);
  }

  function toggleMyAvailability(timeKey, on, skipPersist) {
    const set = ensureSlot(timeKey, null, false);
    if (on) set.add(state.meKey);
    else set.delete(state.meKey);
    if (!skipPersist) {
      persistDraft();
      if (typeof window.throttlePersist === 'function') window.throttlePersist();
    }
  }

  function paintSlot(cellEl) {
    const key = cellEl.dataset.key;
    const [dateIso] = key.split(' ');
    const set = state.availability.get(dateIso)?.get(key) || new Set();
    const count = set.size;
    const total = state.participantCount || count;
    const hasMe = set.has(state.meKey);

    cellEl.classList.toggle('me', hasMe);
    cellEl.setAttribute('data-count', String(count));
    cellEl.classList.toggle('everyone', total > 1 && count >= total);
    const who = Array.from(set, key => key === state.meKey ? 'You' : (state.displayNames.get(key) || 'Guest'));
    cellEl.title = count ? `${count} available: ${who.join(', ')}` : 'No one available';
    cellEl.setAttribute('aria-label', `${key}, ${cellEl.title}`);
  }

  function computeBest() {
    if (!els.bestSlots) return;
    const minReq = Number(els.minAvailable?.value || '1');
    const scores = [];
    const startIso = state.startDate ? formatISODate(state.startDate) : null;
    const endIso = state.endDate ? formatISODate(state.endDate) : null;
    const dayStartMin = timeStringToMinutes(state.dayStart);
    const dayEndMin = timeStringToMinutes(state.dayEnd);
    for (const [dateIso, dayMap] of state.availability.entries()) {
      if (startIso && dateIso < startIso) continue;
      if (endIso && dateIso > endIso) continue;
      const d = parseDateInput(dateIso);
      if (d && !state.daysOfWeek.has(d.getDay())) continue;
      for (const [timeKey, set] of dayMap.entries()) {
        const timeStr = timeKey.slice(11);
        if (!TIME_RE.test(timeStr)) continue;
        const mins = timeStringToMinutes(timeStr);
        if (mins < dayStartMin || mins >= dayEndMin) continue;
        const count = set.size;
        if (count >= minReq) scores.push({ key: timeKey, count });
      }
    }
    scores.sort((a,b) => b.count - a.count || a.key.localeCompare(b.key));
    const top = scores.slice(0, 10);
    // Slot keys can originate from other participants' Firestore documents, so build DOM nodes
    // rather than interpolating them into HTML.
    els.bestSlots.replaceChildren(...top.map(s => {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = s.key.slice(0, 10);
      li.append(strong, ` ${s.key.slice(11)} — ${s.count} available`);
      return li;
    }));
    if (!top.length) {
      const li = document.createElement('li');
      li.textContent = 'No availability yet';
      els.bestSlots.appendChild(li);
    }
  }

  function bulkSelect(mode) {
    if (!state.startDate || !state.endDate) return;
    const startMin = timeStringToMinutes(state.dayStart);
    const endMin = timeStringToMinutes(state.dayEnd);
    const slot = Math.max(5, state.slotMinutes);
    for (const day of dateRange(state.startDate, state.endDate)) {
      if (!state.daysOfWeek.has(day.getDay())) continue;
      const iso = formatISODate(day);
      for (let m = startMin; m < endMin; m += slot) {
        const tk = minutesToTimeString(m);
        const key = iso + ' ' + tk;
        if (mode === 'all') toggleMyAvailability(key, true, true);
        else if (mode === 'clear') toggleMyAvailability(key, false, true);
        else if (mode === 'invert') toggleMyAvailability(key, !slotHasMe(key), true);
      }
    }
    els.grid?.querySelectorAll('.slot').forEach(paintSlot);
    computeBest();
    persistDraft();
    if (typeof window.throttlePersist === 'function') window.throttlePersist();
  }

  function copyPreviousDay() {
    if (!state.startDate || !state.endDate) return;
    const days = Array.from(dateRange(state.startDate, state.endDate)).filter(d => state.daysOfWeek.has(d.getDay()));
    for (let i = 1; i < days.length; i++) {
      const prev = formatISODate(days[i-1]);
      const cur = formatISODate(days[i]);
      const prevMap = state.availability.get(prev);
      if (!prevMap) continue;
      for (const [timeKey, set] of prevMap.entries()) {
        const tk = cur + ' ' + timeKey.slice(11);
        const target = ensureSlot(tk, null, false);
        if (set.has(state.meKey)) target.add(state.meKey); else target.delete(state.meKey);
      }
    }
    els.grid?.querySelectorAll('.slot').forEach(paintSlot);
    computeBest();
    persistDraft();
    if (typeof window.throttlePersist === 'function') window.throttlePersist();
  }

  function serializeState() {
    const out = {
      v: 1,
      eventName: state.eventName,
      tz: state.tz,
      startDate: state.startDate ? formatISODate(state.startDate) : null,
      endDate: state.endDate ? formatISODate(state.endDate) : null,
      dayStart: state.dayStart,
      dayEnd: state.dayEnd,
      slotMinutes: state.slotMinutes,
      daysOfWeek: Array.from(state.daysOfWeek),
      availability: exportAllAvailability(),
    };
    return out;
  }

  function exportAllAvailability() {
    const out = {};
    for (const [dateIso, map] of state.availability.entries()) {
      out[dateIso] = {};
      for (const [timeKey, set] of map.entries()) {
        out[dateIso][timeKey.slice(11)] = Array.from(set);
      }
    }
    return out;
  }

  function exportMyAvailability() {
    const out = {};
    for (const [dateIso, map] of state.availability.entries()) {
      out[dateIso] = [];
      for (const [timeKey, set] of map.entries()) {
        if (set.has(state.meKey)) out[dateIso].push(timeKey.slice(11));
      }
    }
    return { participant: state.meKey, slots: out };
  }

  function restoreFromURL() {
    const url = new URL(location.href);
    const eventId = url.searchParams.get('event');
    if (eventId && EVENT_ID_RE.test(eventId)) state.eventId = eventId;
    else if (eventId) showToast('That event link is not valid.', 4000);
  }

  function applyRestoredData(data) {
    state.eventName = data.eventName || '';
    state.tz = data.tz || state.tz;
    state.startDate = data.startDate ? parseDateInput(data.startDate) : null;
    state.endDate = data.endDate ? parseDateInput(data.endDate) : null;
    state.dayStart = data.dayStart || state.dayStart;
    state.dayEnd = data.dayEnd || state.dayEnd;
    state.slotMinutes = Number(data.slotMinutes || state.slotMinutes);
    state.daysOfWeek = new Set(Array.isArray(data.daysOfWeek) ? data.daysOfWeek : [1,2,3,4,5]);
    // availability
    state.availability = new Map();
    const avail = data.availability || {};
    for (const [dateIso, byTime] of Object.entries(avail)) {
      const map = new Map();
      for (const [time, participants] of Object.entries(byTime)) {
        const key = dateIso + ' ' + time;
        map.set(key, new Set(participants));
      }
      state.availability.set(dateIso, map);
    }
    // fill UI
    if (els.eventName) els.eventName.value = state.eventName;
    if (els.pageTitle) els.pageTitle.textContent = state.eventName || 'Plan a Time Together';
    if (els.startDate) els.startDate.value = state.startDate ? formatISODate(state.startDate) : '';
    if (els.endDate) els.endDate.value = state.endDate ? formatISODate(state.endDate) : '';
    if (els.dayStart) els.dayStart.value = state.dayStart;
    if (els.dayEnd) els.dayEnd.value = state.dayEnd;
    if (els.slotMinutes) els.slotMinutes.value = String(state.slotMinutes);
  }

  function persistDraft() {
    try {
      const draft = serializeState();
      // Never store raw password — store only the hashed participantId
      localStorage.setItem('scheduleDraft', JSON.stringify(draft));
    } catch (_) {}
  }

  function restoreDraft() {
    try {
      const raw = localStorage.getItem('scheduleDraft');
      if (!raw) return;
      const draft = JSON.parse(raw);
      applyRestoredData(draft);
      // Restore hashed participantId; never restore raw password
      // Clean up any legacy raw password from old drafts
      if (draft.pwd !== undefined) {
        delete draft.me;
        delete draft.pwd;
        delete draft.participantId;
        try { localStorage.setItem('scheduleDraft', JSON.stringify(draft)); } catch (_) {}
      }
    } catch (_) {}
  }
  // --- Firebase integration (uses window.FIREBASE_CONFIG and compat SDK) ---
  // init() and firebase-compat.js both call initFirebase(); share one in-flight promise so the
  // app is never initialised twice (which throws "duplicate-app" and hides the grid).
  let firebaseInitPromise = null;
  window.initFirebase = function initFirebase() {
    if (!firebaseInitPromise) {
      firebaseInitPromise = doInitFirebase().finally(() => {
        if (!state.db) firebaseInitPromise = null; // allow a retry after a failed attempt
      });
    }
    return firebaseInitPromise;
  };

  async function doInitFirebase() {
    try {
      console.log('[Scheduler] Initializing Firebase using compat SDK...');
      if (!window.FIREBASE_CONFIG || window.FIREBASE_CONFIG.apiKey === "YOUR_API_KEY") {
        console.warn('[Scheduler] Firebase init skipped: config missing.');
        showStatus('Firebase configuration is missing. Live sharing unavailable.', true);
        return;
      }

      // Wait for compat SDK to load
      if (!window.firebase) {
        console.log('[Scheduler] Waiting for Firebase compat SDK to load...');
        await new Promise((resolve) => {
          if (window.firebaseReady) {
            resolve();
          } else {
            window.addEventListener('firebase-compat-ready', resolve, { once: true });
            setTimeout(resolve, 10000);
          }
        });
      }

      if (!window.firebase) {
        throw new Error('Firebase compat SDK failed to load');
      }

      console.log('[Scheduler] Firebase compat SDK is available, initializing app...');
      firebase.initializeApp(window.FIREBASE_CONFIG);
      const db = firebase.firestore();
      const auth = firebase.auth();

      state.db = db;
      state.auth = auth;
      console.log('[Scheduler] Firebase initialized successfully.');

      // Store compat API functions on window for later use (BEFORE auth listeners)
      // doc(db, col, docId) or doc(db, col, docId, subCol, subDocId, ...) for nested paths
      // collection(db, col, docId, subCol, ...) for subcollections (ends with collection name)
      window.__fb = {
        doc: (db, ...segments) => {
          if (segments.length < 2 || segments.length % 2 !== 0) throw new Error('__fb.doc(db, col, docId[, subCol, subDocId, ...]) requires pairs of collection and doc id');
          let ref = db;
          for (let i = 0; i < segments.length; i += 2) ref = ref.collection(segments[i]).doc(segments[i + 1]);
          return ref;
        },
        collection: (db, ...segments) => {
          if (segments.length < 1) throw new Error('__fb.collection(db, col[, docId, subCol, ...]) requires at least collection name');
          let ref = db;
          for (let i = 0; i < segments.length - 1; i += 2) ref = ref.collection(segments[i]).doc(segments[i + 1]);
          return ref.collection(segments[segments.length - 1]);
        },
        setDoc: (ref, data, options) => ref.set(data, options),
        getDoc: (ref) => ref.get(),
        onSnapshot: (ref, callback, errorCallback) => ref.onSnapshot(callback, errorCallback),
        serverTimestamp: () => firebase.firestore.FieldValue.serverTimestamp(),
        signInAnonymously: (auth) => auth.signInAnonymously()
      };

      auth.onAuthStateChanged((u) => {
        if (u) {
          console.log(`[Scheduler] Auth state changed: Signed in as ${u.uid}`);
          if (state.eventId) {
            console.log(`[Scheduler] Auth ready, subscribing to event: ${state.eventId}`);
            computeParticipantId().then(() => window.subscribeToEvent(state.eventId));
          }
        } else {
          console.log('[Scheduler] Auth state changed: Signed out.');
        }
      });

      if (state.eventId) {
        console.log(`[Scheduler] Firebase initialized, ensuring sign-in for event: ${state.eventId}`);
        await window.ensureSignedIn();
        console.log(`[Scheduler] Signed in, subscribing to event now...`);
        window.subscribeToEvent(state.eventId);
      }
    } catch (e) {
      console.error('[Scheduler] Firebase init failed:', e);
      showStatus(`Live sharing failed to initialize. Check console for errors.`, true);
    }
  }

  window.ensureSignedIn = async function ensureSignedIn() {
    if (!state.auth) throw new Error('Firebase Authentication is not ready.');
    if (state.auth.currentUser) return state.auth.currentUser;
    const credential = await state.auth.signInAnonymously();
    return credential.user;
  };

  window.generateId = function generateId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  };

  window.createOrEnsureEvent = async function createOrEnsureEvent() {
    const id = state.eventId || window.generateId();
    const ref = window.__fb.doc(state.db, 'events', id);
    const snap = await window.__fb.getDoc(ref);
    if (!snap.exists) {
      await window.__fb.setDoc(ref, {
        createdAt: window.__fb.serverTimestamp(),
        hostUid: state.auth?.currentUser?.uid || null,
        eventName: (state.eventName || 'Untitled Event').slice(0, 120),
        tz: state.tz,
        startDate: state.startDate ? formatISODate(state.startDate) : null,
        endDate: state.endDate ? formatISODate(state.endDate) : null,
        dayStart: state.dayStart,
        dayEnd: state.dayEnd,
        slotMinutes: state.slotMinutes,
        daysOfWeek: Array.from(state.daysOfWeek),
      });
      state.isHost = true;
    } else {
      // Event exists; ensure title is up to date if host
      const cur = snap.data();
      if (state.isHost && state.eventName && cur.eventName !== state.eventName) {
        await window.__fb.setDoc(ref, { eventName: state.eventName, updatedAt: window.__fb.serverTimestamp() }, { merge: true });
      }
    }
    return id;
  };

  window.persistEventMeta = async function persistEventMeta() {
    if (!state.db || !state.eventId) return;
    if (!state.isHost) return; // only host updates metadata
    const ref = window.__fb.doc(state.db, 'events', state.eventId);
    await window.__fb.setDoc(ref, {
      eventName: (state.eventName || 'Untitled Event').slice(0, 120),
      tz: state.tz,
      startDate: state.startDate ? formatISODate(state.startDate) : null,
      endDate: state.endDate ? formatISODate(state.endDate) : null,
      dayStart: state.dayStart,
      dayEnd: state.dayEnd,
      slotMinutes: state.slotMinutes,
      daysOfWeek: Array.from(state.daysOfWeek),
      updatedAt: window.__fb.serverTimestamp(),
    }, { merge: true });
  };

  window.persistMyAvailability = async function persistMyAvailability() {
    if (!state.db || !state.eventId || !state.auth?.currentUser) return;
    await computeParticipantId();
    if (!state.participantId) throw new Error('Participant authentication is not ready.');
    const my = exportMyAvailability();
    const pref = window.__fb.doc(state.db, 'events', state.eventId, 'participants', state.participantId);
    await window.__fb.setDoc(pref, {
      name: (state.participantName || 'Guest').slice(0, 80),
      pid: state.participantId,
      ownerUid: state.auth.currentUser.uid,
      slots: my.slots,
      updatedAt: window.__fb.serverTimestamp(),
    }, { merge: true });
  };

  window.throttlePersist = function throttlePersist() {
    if (!state.eventId) return; // nothing to do yet
    clearTimeout(state.persistTimer);
    state.persistTimer = setTimeout(() => { window.persistMyAvailability().catch(()=>{}); }, 600);
  };

  window.subscribeToEvent = function subscribeToEvent(eventId) {
    if (state.unsub) { try { state.unsub(); } catch (_) {} state.unsub = null; }
    console.log(`[Scheduler] Subscribing to event: ${eventId}`);

    let isFirstEventSnapshot = true;
    // Bug 5 fix: gate computeBest until event metadata (dates/times) has arrived
    let eventMetaReady = false;

    const eventRef = window.__fb.doc(state.db, 'events', eventId);
    const partsRef = window.__fb.collection(state.db, 'events', eventId, 'participants');

    const unsubEvent = window.__fb.onSnapshot(eventRef, (snap) => {
      console.log('[Scheduler] Received event snapshot.');
      if (!snap.exists) {
        console.error(`[Scheduler] Event document ${eventId} does not exist.`);
        showStatus('Error: Event not found or has been deleted.', true);
        return;
      }
      const d = snap.data();
      if (!d) {
        console.error(`[Scheduler] Event document ${eventId} has no data.`);
        showStatus('Error: Event data is empty or corrupted.', true);
        return;
      }
      console.log('[Scheduler] Event data:', d);

      hideStatus();
      state.isHost = !!(state.auth?.currentUser && d.hostUid === state.auth.currentUser.uid);
      
      const metaChanged =
        (d.startDate && (!state.startDate || formatISODate(state.startDate) !== d.startDate)) ||
        (d.endDate && (!state.endDate || formatISODate(state.endDate) !== d.endDate)) ||
        d.dayStart !== state.dayStart || d.dayEnd !== state.dayEnd ||
        d.slotMinutes !== state.slotMinutes ||
        (Array.isArray(d.daysOfWeek) && (d.daysOfWeek.length !== state.daysOfWeek.size || d.daysOfWeek.some(dow => !state.daysOfWeek.has(dow)))) ||
        (typeof d.eventName === 'string' && d.eventName !== state.eventName);
      
      // Update state from Firestore data
      state.eventName = d.eventName || 'Event';
      state.startDate = d.startDate ? parseDateInput(d.startDate) : null;
      state.endDate = d.endDate ? parseDateInput(d.endDate) : null;
      state.dayStart = d.dayStart || '09:00';
      state.dayEnd = d.dayEnd || '18:00';
      state.slotMinutes = d.slotMinutes || 30;
      if (Array.isArray(d.daysOfWeek)) {
        state.daysOfWeek = new Set(d.daysOfWeek);
      }
      
      // Update UI from new state
      if (els.eventName) els.eventName.value = state.eventName;
      if (els.pageTitle) els.pageTitle.textContent = state.eventName || 'Plan a Time Together';
      if (els.startDate && state.startDate) els.startDate.value = formatISODate(state.startDate);
      if (els.endDate && state.endDate) els.endDate.value = formatISODate(state.endDate);
      if (els.dayStart) els.dayStart.value = state.dayStart;
      if (els.dayEnd) els.dayEnd.value = state.dayEnd;
      if (els.slotMinutes) els.slotMinutes.value = String(state.slotMinutes);
      els.dowPicker?.querySelectorAll('button').forEach(btn => {
        const dow = Number(btn.getAttribute('data-dow'));
        syncDowButton(btn, state.daysOfWeek.has(dow));
      });

      // On first load, OR if metadata changed, re-render the grid and calendar
      if (metaChanged || isFirstEventSnapshot) {
        if (state.startDate) {
            state.calMonth = new Date(state.startDate.getFullYear(), state.startDate.getMonth(), 1);
            if (typeof window.renderCalendar === 'function') window.renderCalendar();
        }
        renderGrid(false);
      }
      
      updateControlsForRole();
      // Bug 5 fix: mark event metadata as ready so participants snapshot can compute best times
      eventMetaReady = true;
      isFirstEventSnapshot = false;
    }, (error) => {
      console.error(`[Scheduler] Error subscribing to event ${eventId}:`, error);
      showStatus(`Error loading event. Check console for details. (Code: ${error.code})`, true);
    });

    const unsubParts = window.__fb.onSnapshot(partsRef, (qs) => {
      const newAvail = new Map();
      const names = [];
      function ensure(map, dateIso, key) {
        if (!map.has(dateIso)) map.set(dateIso, new Map());
        const day = map.get(dateIso);
        if (!day.has(key)) day.set(key, new Set());
        return day.get(key);
      }
      const displayNames = new Map();
      qs.forEach(docSnap => {
        const pdata = docSnap.data() || {};
        const participantKey = docSnap.id;
        const pname = typeof pdata.name === 'string' && pdata.name.trim() ? pdata.name.trim().slice(0, 80) : 'Guest';
        names.push(pname);
        displayNames.set(participantKey, pname);
        // Participant documents are written by other users; ignore anything malformed.
        const slots = pdata.slots && typeof pdata.slots === 'object' ? pdata.slots : {};
        for (const [dateIso, arr] of Object.entries(slots)) {
          if (!ISO_DATE_RE.test(dateIso) || !Array.isArray(arr)) continue;
          for (const time of arr) {
            if (typeof time !== 'string' || !TIME_RE.test(time)) continue;
            const key = dateIso + ' ' + time;
            ensure(newAvail, dateIso, key).add(participantKey);
          }
        }
      });
      state.displayNames = displayNames;

      // Bug 7 fix: before replacing state.availability, snapshot any unsaved local slots
      // for the current user so they survive live updates from other participants.
      const localUnsavedSlots = [];
      if (state.meKey) {
        for (const [dateIso, dayMap] of state.availability.entries()) {
          for (const [timeKey, set] of dayMap.entries()) {
            if (set.has(state.meKey)) {
              // Check if this slot is already represented in newAvail for meKey
              const newDay = newAvail.get(dateIso);
              const newSet = newDay?.get(timeKey);
              if (!newSet?.has(state.meKey)) {
                localUnsavedSlots.push(timeKey);
              }
            }
          }
        }
      }

      state.availability = newAvail;
      state.participantCount = names.length;

      // Re-inject any unsaved local slots that weren't yet in Firestore
      for (const timeKey of localUnsavedSlots) {
        const set = ensureSlot(timeKey, null, false);
        set.add(state.meKey);
      }

      els.grid?.querySelectorAll('.slot').forEach(paintSlot);
      // Bug 5 fix: only compute best times once event metadata is ready
      if (eventMetaReady) computeBest();
      renderParticipants(names);
      setLive(true);
    });

    state.unsub = () => { unsubEvent(); unsubParts(); };
  };

  function renderParticipants(names) {
    if (!els.participantsList) return;
    const unique = Array.from(new Set(names)).sort();
    const items = unique.length ? unique : ['No participants yet'];
    els.participantsList.replaceChildren(...items.map(n => {
      const li = document.createElement('li');
      li.textContent = n;
      return li;
    }));
  }

  function setLive(on) {
    if (!els.liveBadge) return;
    els.liveBadge.style.display = on ? 'inline-block' : 'none';
  }

  function showToast(text, ms = 1800) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = text;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.hidden = true; }, ms);
  }

  function showStatus(text, isError = false) {
    if (!els.statusDisplay) return;
    els.statusDisplay.textContent = text;
    els.statusDisplay.classList.toggle('error', isError);
    els.statusDisplay.hidden = false;
    if (els.grid) els.grid.hidden = true;
  }

  function hideStatus() {
    if (!els.statusDisplay) return;
    els.statusDisplay.hidden = true;
    if (els.grid) els.grid.hidden = false;
  }

  function updateControlsForRole() {
    const isHost = state.isHost;
    const isEvent = !!state.eventId;

    // Hide entire Event Settings section for non-host participants
    if (els.eventSettingsHeader) {
        els.eventSettingsHeader.style.display = (isEvent && !isHost) ? 'none' : '';
    }
    if (els.eventSettings) {
        els.eventSettings.style.display = (isEvent && !isHost) ? 'none' : '';
        els.eventSettings.disabled = false;  // Never blanket-disable; visibility controls access
    }

    // Disable individual settings fields for participants
    if (isEvent && !isHost && els.eventSettings) {
      els.eventSettings.querySelectorAll('input, select, button').forEach(el => {
        el.disabled = true;
      });
    } else if (els.eventSettings) {
      els.eventSettings.querySelectorAll('input, select, button').forEach(el => {
        el.disabled = false;
      });
    }

    // Hide Share section for non-host participants
    if (els.createEventBtn) {
        const shareSection = els.createEventBtn.closest('div')?.previousElementSibling;
        if (shareSection && shareSection.tagName === 'H3') {
            shareSection.style.display = (isEvent && !isHost) ? 'none' : '';
        }
        const shareGrid = els.createEventBtn.parentElement;
        if (shareGrid) {
            shareGrid.style.display = (isEvent && !isHost) ? 'none' : '';
        }
        
        // Update button text for host
        if (isEvent && isHost) {
            els.createEventBtn.textContent = 'Update Event Link';
        } else if (!isEvent) {
            els.createEventBtn.textContent = 'Create Event Link';
        }
    }

    // Always enable grid and participant inputs (name, password, view options)
    if (els.participantName) els.participantName.disabled = false;
    if (els.minAvailable) els.minAvailable.disabled = false;
    if (els.grid) els.grid.style.pointerEvents = 'auto';
    
    // Update save availability button text based on context
    const saveBtn = document.getElementById('saveAvailabilityBtn');
    if (saveBtn) {
      saveBtn.disabled = false; // Always enabled
      if (!isEvent) {
        saveBtn.textContent = '💾 Save My Availability (Create event first)';
        saveBtn.style.opacity = '0.6';
      } else {
        saveBtn.textContent = '💾 Save My Availability';
        saveBtn.style.opacity = '1';
      }
    }
  }

  // --- Calendar rendering ---
  window.initCalendar = function initCalendar() {
    const cal = document.getElementById('calendar');
    if (!cal) return;
    const base = state.startDate || new Date();
    state.calMonth = new Date(base.getFullYear(), base.getMonth(), 1);
    window.renderCalendar();
  };

  window.renderCalendar = function renderCalendar() {
    const cal = document.getElementById('calendar');
    if (!cal) return;
    const month = state.calMonth || new Date();
    const year = month.getFullYear();
    const monthName = month.toLocaleString(undefined, { month: 'long', year: 'numeric' });
    const firstDay = new Date(year, month.getMonth(), 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month.getMonth()+1, 0).getDate();

    const header = document.createElement('div');
    header.className = 'cal-header';
    const prev = document.createElement('button'); prev.className='btn'; prev.textContent = '◀';
    const next = document.createElement('button'); next.className='btn'; next.textContent = '▶';
    const title = document.createElement('div'); title.className='cal-title'; title.textContent = monthName;
    header.appendChild(prev); header.appendChild(title); header.appendChild(next);

    const grid = document.createElement('div');
    grid.className = 'cal-grid';
    const labels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    labels.forEach(l => { const el = document.createElement('div'); el.className='cal-label'; el.textContent=l; grid.appendChild(el); });
    for (let i=0;i<startWeekday;i++){ const el=document.createElement('div'); el.className='cal-cell out'; grid.appendChild(el); }
    for (let d=1; d<=daysInMonth; d++){
      const cur = new Date(year, month.getMonth(), d);
      const el = document.createElement('div'); el.className='cal-cell'; el.textContent=String(d);
      const inRange = state.startDate && state.endDate && cur>=new Date(state.startDate.getFullYear(), state.startDate.getMonth(), state.startDate.getDate()) && cur<=new Date(state.endDate.getFullYear(), state.endDate.getMonth(), state.endDate.getDate());
      if (inRange) el.classList.add('in-range');
      const isStart = state.startDate && cur.toDateString() === state.startDate.toDateString();
      const isEnd = state.endDate && cur.toDateString() === state.endDate.toDateString();
      if (isStart || isEnd) el.classList.add('selected');
      el.addEventListener('click', () => {
        // For shared events (eventId exists), calendar is for viewing only - don't allow changes
        if (state.eventId && !state.isHost) {
          console.log('[Scheduler] Calendar editing disabled for participants');
          return;
        }
        
        const clickedDate = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate());
        
        // Check if we're clicking the same date as startDate
        const clickedSameAsStart = state.startDate && clickedDate.toDateString() === state.startDate.toDateString();
        
        if (!state.startDate || clickedSameAsStart) {
          // First click or clicking same date - set to single day
          state.startDate = clickedDate;
          state.endDate = clickedDate;
        } else if (state.endDate && state.startDate.toDateString() === state.endDate.toDateString()) {
          // We have a single day selected, this is the second click - create range
          let s = state.startDate;
          let e = clickedDate;
          if (e < s) { [s, e] = [e, s]; } // swap
          state.startDate = s;
          state.endDate = e;
        } else {
          // We already have a range, reset to single day
          state.startDate = clickedDate;
          state.endDate = clickedDate;
        }

        if (els.startDate) els.startDate.value = state.startDate ? formatISODate(state.startDate) : '';
        if (els.endDate) els.endDate.value = state.endDate ? formatISODate(state.endDate) : '';
        window.renderCalendar();
        if (state.startDate && state.endDate) { renderGrid(false); computeBest(); if (typeof window.throttlePersist === 'function') window.throttlePersist(); }
      });
      grid.appendChild(el);
    }

    cal.innerHTML = '';
    cal.appendChild(header);
    cal.appendChild(grid);
    prev.addEventListener('click', () => { state.calMonth.setMonth(state.calMonth.getMonth()-1); window.renderCalendar(); });
    next.addEventListener('click', () => { state.calMonth.setMonth(state.calMonth.getMonth()+1); window.renderCalendar(); });
  };
})();

