(() => {
  'use strict';

  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const state = {
    records: [],
    supportDocs: [],
    deviceEvents: [],
    logFiles: [],
    supportFiles: [],
    badRows: [],
    importErrors: [],
    issues: [],
    notes: [],
    queue: [],
    queueIndex: 0,
    importing: false,
    pendingMapping: null,
    filter: 'all',
    search: '',
    report: null,
    config: { operation: 'property', cycleHours: 70, dayStart: '00:00' }
  };

  const DEMO_CSV = `driver_name,timestamp,duty_status,vehicle_id,location,shipping_document,certified,annotation,edited
Rowan Lee,2026-12-01 00:00,OFF,TRK-204,Springfield,LOAD-8821,true,,false
Rowan Lee,2026-12-01 10:00,ON,TRK-204,Springfield,LOAD-8821,false,,false
Rowan Lee,2026-12-01 10:15,DRIVING,TRK-204,Springfield,LOAD-8821,false,,false
Rowan Lee,2026-12-01 19:00,ON,TRK-204,Springfield,LOAD-8821,false,,false
Rowan Lee,2026-12-01 19:15,DRIVING,TRK-204,Springfield,LOAD-8821,false,,false
Rowan Lee,2026-12-01 22:00,OFF,TRK-204,Springfield,LOAD-8821,false,,false
Rowan Lee,2026-12-02 08:00,ON,TRK-204,Springfield,LOAD-8822,true,,false
Rowan Lee,2026-12-02 08:15,DRIVING,TRK-204,Springfield,LOAD-8822,true,,false
Rowan Lee,2026-12-02 12:00,ON,TRK-204,Springfield,LOAD-8822,true,,false
Rowan Lee,2026-12-02 12:30,DRIVING,TRK-204,Springfield,LOAD-8822,true,,false
Rowan Lee,2026-12-02 15:30,OFF,TRK-204,Springfield,LOAD-8822,true,,false
Unidentified Driver,2026-12-02 09:30,DRIVING,TRK-311,Springfield,LOAD-9105,,,
`;
  const DEMO_SUPPORT = `driver_name,date,time,location,document_type,reference,description
Rowan Lee,2026-12-01,23:05,Springfield,Expense receipt,RCPT-551,Vehicle service receipt
`;
  const LOG_TEMPLATE = `driver_name,timestamp,duty_status,vehicle_id,co_driver,location,trailer_number,shipping_document,certified,annotation,edited
Taylor Driver,2026-11-30 06:00,ON,TRK-101,,Dallas,TRL-201,BOL-555,true,,false
Taylor Driver,2026-11-30 06:30,DRIVING,TRK-101,,Dallas,TRL-201,BOL-555,true,,false
Taylor Driver,2026-11-30 10:30,OFF,TRK-101,,Austin,TRL-201,BOL-555,true,,false
`;
  const SUPPORT_TEMPLATE = `driver_name,date,time,location,document_type,reference,description
Taylor Driver,2026-11-30,07:15,Dallas,Dispatch record,TRIP-555,Dispatch pickup / trip start
`;

  const LOG_FIELDS = [
    { key: 'driver', label: 'Driver name / ID', required: true },
    { key: 'timestamp', label: 'Event timestamp or interval start', required: true },
    { key: 'status', label: 'Duty status', required: true },
    { key: 'end', label: 'Interval end time', required: false },
    { key: 'date', label: 'Date (if date and time are separate)', required: false },
    { key: 'time', label: 'Time (if date and time are separate)', required: false },
    { key: 'certified', label: 'Certification status', required: false },
    { key: 'annotation', label: 'Annotation / edit reason', required: false },
    { key: 'edited', label: 'Edited flag / edit origin', required: false },
    { key: 'confirmed', label: 'Driver edit confirmation', required: false },
    { key: 'eventType', label: 'Event type / diagnostic description', required: false },
    { key: 'vehicle', label: 'Vehicle / power unit', required: false },
    { key: 'coDriver', label: 'Co-driver', required: false },
    { key: 'location', label: 'Location', required: false },
    { key: 'shipping', label: 'Shipping document / BOL', required: false }
  ];
  const SUPPORT_FIELDS = [
    { key: 'driver', label: 'Driver name / ID', required: true },
    { key: 'timestamp', label: 'Document timestamp', required: false },
    { key: 'date', label: 'Document date', required: false },
    { key: 'time', label: 'Document time (optional)', required: false },
    { key: 'location', label: 'Location', required: false },
    { key: 'category', label: 'Document category / type', required: false },
    { key: 'reference', label: 'Reference / BOL / receipt ID', required: false },
    { key: 'description', label: 'Description / details', required: false }
  ];

  function init() {
    bindNavigation();
    bindUpload();
    bindControls();
    bindMappingModal();
    updateProfileSummary();
    resetSummary();
  }

  function bindNavigation() {
    $$('.nav-link').forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
    $$('[data-open-page]').forEach(button => button.addEventListener('click', () => showPage(button.dataset.openPage)));
  }

  function showPage(name) {
    const pageName = name || 'home';
    $$('.page').forEach(page => page.classList.toggle('active', page.id === `page-${pageName}`));
    $$('.nav-link').forEach(link => link.classList.toggle('active', link.dataset.page === pageName));
    const labels = { home: 'Audit workspace', findings: 'Findings', drivers: 'Driver review', rules: 'Rules & method' };
    $('#crumbCurrent').textContent = labels[pageName] || labels.home;
    if (pageName === 'findings') renderIssues();
    if (pageName === 'drivers') renderDrivers();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindUpload() {
    const logInput = $('#fileInput');
    const supportInput = $('#supportFileInput');
    const dropzone = $('#dropzone');
    dropzone.addEventListener('click', event => {
      if (event.target.closest('button')) return;
      logInput.click();
    });
    dropzone.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); logInput.click(); }
    });
    $('#browseBtn').addEventListener('click', event => { event.stopPropagation(); logInput.click(); });
    logInput.addEventListener('change', () => { enqueueFiles(logInput.files, 'logs'); logInput.value = ''; });
    $('#supportBrowseBtn').addEventListener('click', () => supportInput.click());
    supportInput.addEventListener('change', () => { enqueueFiles(supportInput.files, 'support'); supportInput.value = ''; });
    dropzone.addEventListener('dragover', event => { event.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', event => {
      event.preventDefault(); dropzone.classList.remove('dragover');
      const files = [...(event.dataTransfer?.files || [])];
      if (files.length) enqueueFiles(files, 'logs');
    });
    $('#templateBtn').addEventListener('click', () => downloadText('eld-audit-template.csv', LOG_TEMPLATE, 'text/csv'));
    $('#supportTemplateBtn').addEventListener('click', () => downloadText('supporting-records-template.csv', SUPPORT_TEMPLATE, 'text/csv'));
    $('#demoBtn').addEventListener('click', runDemo);
  }

  function bindControls() {
    $('#operationSelect').addEventListener('change', () => {
      state.config.operation = $('#operationSelect').value;
      updateProfileSummary();
      if (state.records.length) runAudit();
    });
    $('#cycleSelect').addEventListener('change', () => {
      state.config.cycleHours = Number($('#cycleSelect').value);
      if (state.records.length) runAudit();
    });
    $('#dayStart').addEventListener('change', () => {
      state.config.dayStart = $('#dayStart').value || '00:00';
      if (state.records.length) runAudit();
    });
    $('#clearSessionBtn').addEventListener('click', clearSession);
    $('#exportJsonBtn').addEventListener('click', exportJson);
    $('#exportCsvBtn').addEventListener('click', exportIssuesCsv);
    $('#printBtn').addEventListener('click', () => window.print());
    $('#issueSearch').addEventListener('input', event => { state.search = event.target.value.toLowerCase().trim(); renderIssues(); });
    $$('.filter-chip').forEach(button => button.addEventListener('click', () => {
      state.filter = button.dataset.filter;
      $$('.filter-chip').forEach(item => item.classList.toggle('selected', item === button));
      renderIssues();
    }));
    $('#mappingCancel').addEventListener('click', cancelMapping);
    $('#mappingClose').addEventListener('click', cancelMapping);
  }

  function bindMappingModal() {
    $('#mappingApply').addEventListener('click', applyMapping);
    $('#mappingModal').addEventListener('click', event => {
      if (event.target === $('#mappingModal')) cancelMapping();
    });
  }

  function updateProfileSummary() {
    const property = $('#operationSelect').value === 'property';
    $('#profileRuleTitle').textContent = property ? 'Standard property HOS' : 'Standard passenger HOS';
    $('#profileRuleSub').textContent = property
      ? '10 off · 11 driving · 14-hour window · 30-minute interruption'
      : '8 off · 10 driving · 15-hour window · cycle limit';
    state.config.operation = property ? 'property' : 'passenger';
    state.config.cycleHours = Number($('#cycleSelect').value || 70);
    state.config.dayStart = $('#dayStart').value || '00:00';
  }

  function enqueueFiles(fileList, kind) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    for (const file of files) state.queue.push({ file, fileName: file.name, kind });
    processQueue();
  }

  async function processQueue() {
    if (state.importing) return;
    state.importing = true;
    let importedAny = false;
    while (state.queueIndex < state.queue.length) {
      const item = state.queue[state.queueIndex];
      try {
        const name = item.fileName || item.file?.name || 'pasted-data.csv';
        const extension = name.split('.').pop().toLowerCase();
        if (!['csv', 'txt', 'json'].includes(extension)) {
          state.importErrors.push({ file: name, message: 'Unsupported file type. Export the report to CSV or JSON and upload that file.' });
          showToast(`${name}: use a CSV or JSON export; PDF/XLSX are not parsed.`, 'error');
          state.queueIndex += 1;
          importedAny = true;
          continue;
        }
        const text = item.text !== undefined ? item.text : await item.file.text();
        if (extension === 'csv') {
          const matrix = parseCSVMatrix(text);
          if (isFMCSAELDOutput(matrix)) {
            const result = importFMCSAELDOutput(matrix, name);
            if (result.count || result.bad || result.deviceCount || result.badRows) importedAny = true;
            if (item.kind === 'support' && result.count) showToast('Recognized a standard ELD output file and imported it as ELD logs. Use the top Import ELD records area next time.', 'success');
            state.queueIndex += 1;
            continue;
          }
        }
        const parsed = extension === 'json' ? parseJSON(text) : parseCSV(text);
        if (!parsed.rows.length) {
          state.importErrors.push({ file: name, message: 'No usable rows were found in the file.' });
          showToast(`${name}: no usable rows were found. Check the file export.`, 'error');
          state.queueIndex += 1;
          importedAny = true;
          continue;
        }
        const mapping = autoMap(parsed.headers, parsed.rows, item.kind);
        const coreReady = item.kind === 'support' ? hasSupportCore(mapping) : hasLogCore(mapping);
        if (!coreReady) {
          state.importing = false;
          state.pendingMapping = { item: { ...item, fileName: name }, parsed, mapping };
          renderMappingModal(state.pendingMapping);
          return;
        }
        const result = item.kind === 'support'
          ? importSupportRows(parsed.rows, mapping, name)
          : importLogRows(parsed.rows, mapping, name);
        if (result.count > 0 || result.bad > 0 || result.deviceCount > 0) importedAny = true;
        state.queueIndex += 1;
      } catch (error) {
        const failedName = item.fileName || item.file?.name || 'unknown';
        state.importErrors.push({ file: failedName, message: error?.message || 'Could not read this file.' });
        showToast(`${failedName}: could not read the file.`, 'error');
        state.queueIndex += 1;
        importedAny = true;
      }
    }
    state.importing = false;
    state.queue = [];
    state.queueIndex = 0;
    if (importedAny || state.records.length || state.supportDocs.length) {
      if (!state.records.length && state.supportDocs.length) {
        showToast('Supporting records loaded. Add an ELD event file in the top Import ELD records area to run the HOS screen.', 'success');
      } else if (!state.records.length && (state.logFiles.length || state.badRows.some(row => row.kind !== 'support'))) {
        showToast('No usable ELD status rows loaded. Check the event-column mapping and confirm this is an event-level ELD export.', 'error');
      }
      runAudit();
    }
  }

  function parseCSVMatrix(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const firstLine = clean.split(/\r\n|\n|\r/).find(line => line.trim()) || '';
    const candidates = [',', '\t', ';', '|'];
    let delimiter = ',';
    let best = -1;
    for (const candidate of candidates) {
      let count = 0; let inQuotes = false;
      for (let i = 0; i < firstLine.length; i++) {
        if (firstLine[i] === '"') inQuotes = !inQuotes;
        else if (firstLine[i] === candidate && !inQuotes) count++;
      }
      if (count > best) { best = count; delimiter = candidate; }
    }
    const matrix = [];
    let row = []; let field = ''; let quoted = false;
    for (let i = 0; i < clean.length; i++) {
      const char = clean[i];
      if (quoted) {
        if (char === '"' && clean[i + 1] === '"') { field += '"'; i++; }
        else if (char === '"') quoted = false;
        else field += char;
      } else if (char === '"' && field.length === 0) {
        quoted = true;
      } else if (char === delimiter) {
        row.push(field); field = '';
      } else if (char === '\n' || char === '\r') {
        row.push(field); matrix.push(row); row = []; field = '';
        if (char === '\r' && clean[i + 1] === '\n') i++;
      } else {
        field += char;
      }
    }
    if (field.length || row.length) { row.push(field); matrix.push(row); }
    return matrix.filter(cells => cells.some(cell => String(cell ?? '').trim() !== ''));
  }

  function normalizeELDSectionLabel(value) {
    return String(value || '').trim().replace(/:$/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function isFMCSAELDOutput(matrix) {
    if (!matrix?.length || matrix[0].length !== 1) return false;
    if (normalizeELDSectionLabel(matrix[0][0]) !== 'eldfileheadersegment') return false;
    return matrix.some(row => row.length === 1 && normalizeELDSectionLabel(row[0]) === 'eldeventlist');
  }

  function parseELDOutputDate(value) {
    const raw = String(value || '').trim();
    if (/^\d{6}$/.test(raw)) {
      const month = Number(raw.slice(0, 2)); const day = Number(raw.slice(2, 4));
      const shortYear = Number(raw.slice(4, 6)); const year = shortYear < 70 ? 2000 + shortYear : 1900 + shortYear;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    if (/^\d{8}$/.test(raw)) {
      const yearFirst = Number(raw.slice(0, 4)) >= 1900;
      const year = yearFirst ? Number(raw.slice(0, 4)) : Number(raw.slice(4, 8));
      const month = Number(yearFirst ? raw.slice(4, 6) : raw.slice(0, 2));
      const day = Number(yearFirst ? raw.slice(6, 8) : raw.slice(2, 4));
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return raw;
  }

  function parseELDOutputTime(value) {
    const raw = String(value || '').trim();
    if (/^\d{6}$/.test(raw)) return `${raw.slice(0, 2)}:${raw.slice(2, 4)}:${raw.slice(4, 6)}`;
    if (/^\d{4}$/.test(raw)) return `${raw.slice(0, 2)}:${raw.slice(2, 4)}`;
    return raw;
  }

  function importFMCSAELDOutput(matrix, fileName) {
    const sectionNames = {
      eldfileheadersegment: 'header', userlist: 'users', cmvlist: 'cmvs', eldeventlist: 'events',
      eldeventannotationsorcomments: 'annotations', driverscertificationrecertificationactions: 'certifications',
      malfunctionsanddatadiagnosticevents: 'devices', eldloginlogoutreport: 'login',
      cmvenginepowerupandshutdownactivity: 'engine', unidentifieddriverprofilerecords: 'unidentified', endoffile: null
    };
    const sections = new Map();
    let current = null;
    for (const row of matrix) {
      const label = row.length === 1 ? normalizeELDSectionLabel(row[0]) : '';
      if (label && Object.prototype.hasOwnProperty.call(sectionNames, label)) {
        current = sectionNames[label];
        if (current && !sections.has(current)) sections.set(current, []);
        continue;
      }
      if (current) sections.get(current).push(row);
    }

    const headerRows = sections.get('header') || [];
    const driverHeader = headerRows[0] || [];
    const headerDriver = [driverHeader[1], driverHeader[0]].map(value => String(value || '').trim()).filter(Boolean).join(' ').trim();
    const defaultDriver = headerDriver || 'ELD Driver';
    const users = new Map();
    for (const row of sections.get('users') || []) {
      if (row.length < 4 || !String(row[0] || '').trim()) continue;
      const name = [row[3], row[2]].map(value => String(value || '').trim()).filter(Boolean).join(' ').trim();
      if (name) users.set(String(row[0]).trim(), name);
    }
    const cmvs = new Map();
    for (const row of sections.get('cmvs') || []) {
      if (row.length >= 2 && String(row[0] || '').trim()) cmvs.set(String(row[0]).trim(), String(row[1] || '').trim());
    }
    const shippingHeader = String((headerRows[4] || [])[0] || '').trim();

    const annotations = new Map();
    for (const row of sections.get('annotations') || []) {
      if (row.length < 3) continue;
      const sequence = String(row[0] || '').trim().toUpperCase();
      if (!sequence) continue;
      const comment = String(row[2] || '').trim();
      const location = String(row[5] || '').trim();
      const meaningfulComment = /^(none|n\/a|null)$/i.test(comment) ? '' : comment;
      const prior = annotations.get(sequence) || { text: '', location: '' };
      annotations.set(sequence, {
        text: [prior.text, meaningfulComment].filter(Boolean).join(' | '),
        location: location || prior.location
      });
    }

    const certificationSectionPresent = sections.has('certifications');
    const certifiedDates = new Set();
    for (const row of sections.get('certifications') || []) {
      if (row.length < 5) continue;
      const isoDate = parseELDOutputDate(row[4]);
      if (isoDate) certifiedDates.add(isoDate);
    }

    const eventRows = (sections.get('events') || []).filter(row => row.length >= 18);
    if (!eventRows.length) {
      state.importErrors.push({ file: fileName, message: 'Recognized the FMCSA ELD output sections, but no 18-field ELD event rows were found.' });
      showToast(`${fileName}: no ELD event rows found in the standard output section.`, 'error');
      return { count: 0, bad: 0, deviceCount: 0, badRows: 1 };
    }

    const inactiveCount = eventRows.filter(row => String(row[1] || '').trim() !== '1').length;
    const statusEvents = [];
    const dutyByCode = { '1': 'OFF', '2': 'SB', '3': 'DRIVING', '4': 'ON' };
    for (let index = 0; index < eventRows.length; index++) {
      const row = eventRows[index];
      if (String(row[1] || '').trim() !== '1') continue; // Use active records for the timeline; retain the change-history limitation below.
      const type = String(row[3] || '').trim();
      const code = String(row[4] || '').trim();
      if (type !== '1' && type !== '3') continue; // Intermediate, certification, login, and device rows are not duty-status transitions.
      const isoDate = parseELDOutputDate(row[5]);
      const time = parseELDOutputTime(row[6]);
      const timestamp = isoDate && time ? `${isoDate} ${time}` : '';
      const parsedTime = parseWallTimestamp(timestamp);
      const origin = String(row[2] || '').trim();
      const userOrder = String(row[13] || '').trim();
      const driver = origin === '4' ? 'Unidentified Driver' : (users.get(userOrder) || defaultDriver);
      statusEvents.push({
        index, sequence: String(row[0] || '').trim().toUpperCase(), type, code, origin, userOrder,
        cmvOrder: String(row[12] || '').trim(), timestamp, ts: parsedTime.ms, driver, row
      });
    }
    // The output segment is normally newest-first. Sort chronologically for state transitions;
    // at equal timestamps, reverse source order to keep the file's event order stable.
    statusEvents.sort((a, b) => (a.ts ?? Number.MAX_SAFE_INTEGER) - (b.ts ?? Number.MAX_SAFE_INTEGER) || b.index - a.index);
    const driverStatusState = new Map();
    const normalizedRows = [];
    const statusLabel = { OFF: 'Off duty', SB: 'Sleeper berth', DRIVING: 'Driving', ON: 'On duty not driving', PC: 'Personal Conveyance', YM: 'Yard Move', UNKNOWN: 'Unknown' };
    for (const event of statusEvents) {
      const driverKey = event.driver.toLowerCase();
      const current = driverStatusState.get(driverKey) || { base: '', special: '' };
      let status = 'UNKNOWN';
      let rawStatus = '';
      if (event.type === '1') {
        const base = dutyByCode[event.code];
        if (base) {
          current.base = base;
          current.special = '';
          status = base;
        }
      } else if (event.type === '3') {
        if (event.code === '1') {
          current.special = 'PC'; status = 'PC';
        } else if (event.code === '2') {
          current.special = 'YM'; status = 'YM';
        } else if (event.code === '0') {
          status = current.base || 'UNKNOWN';
          current.special = '';
        }
      }
      driverStatusState.set(driverKey, current);
      rawStatus = status === 'YM' ? 'Yard Move (YM)' : statusLabel[status];
      const annotation = annotations.get(event.sequence) || { text: '', location: '' };
      const certified = certificationSectionPresent && certifiedDates.has(event.timestamp.slice(0, 10));
      normalizedRows.push({
        __driver: event.driver,
        __timestamp: event.timestamp,
        __status: rawStatus,
        __vehicle: cmvs.get(event.cmvOrder) || String((headerRows[2] || [])[0] || '').trim(),
        __shipping: shippingHeader,
        __annotation: annotation.text,
        __location: annotation.location,
        __edited: event.origin === '2' || event.origin === '3' ? 'yes' : '',
        __certified: certified ? 'yes' : '',
        __eventType: `FMCSA ELD event type ${event.type}, code ${event.code}, origin ${event.origin || 'unknown'}`,
        __sequence: event.sequence,
        __recordStatus: 'active'
      });
    }

    const map = {
      driver: '__driver', timestamp: '__timestamp', status: '__status', end: '', date: '', time: '',
      certified: certificationSectionPresent ? '__certified' : '', annotation: sections.has('annotations') ? '__annotation' : '',
      edited: '__edited', confirmed: '', eventType: '__eventType', vehicle: '__vehicle', coDriver: '',
      location: sections.has('annotations') ? '__location' : '', shipping: '__shipping', category: '', reference: '', description: ''
    };
    const result = importLogRows(normalizedRows, map, fileName);

    // Resolve the final in-file state of each malfunction/diagnostic code from logged and cleared records.
    const deviceRows = (sections.get('devices') || []).filter(row => row.length >= 5);
    const deviceTimeline = deviceRows.map((row, index) => {
      const code = String(row[1] || '').trim();
      const codeId = String(row[2] || '').trim();
      const timestamp = `${parseELDOutputDate(row[3])} ${parseELDOutputTime(row[4])}`;
      return { row, index, code, codeId, timestamp, ts: parseWallTimestamp(timestamp).ms };
    }).filter(event => ['1', '2', '3', '4'].includes(event.code));
    deviceTimeline.sort((a, b) => (a.ts ?? Number.MAX_SAFE_INTEGER) - (b.ts ?? Number.MAX_SAFE_INTEGER) || b.index - a.index);
    const deviceState = new Map();
    let clearedDeviceEvents = 0;
    for (const event of deviceTimeline) {
      const category = ['1', '2'].includes(event.code) ? 'malfunction' : 'data diagnostic';
      const key = `${category}|${event.codeId}`;
      if (event.code === '1' || event.code === '3') {
        deviceState.set(key, { active: true, event, category });
      } else {
        deviceState.set(key, { active: false, event, category });
        clearedDeviceEvents++;
      }
    }
    for (const entry of deviceState.values()) {
      if (!entry.active || entry.event.ts === null) continue;
      state.deviceEvents.push({
        driver: defaultDriver, ts: entry.event.ts,
        eventType: `${entry.category} code ${entry.event.codeId} is not shown as cleared later in this file`,
        sourceFile: fileName, sourceRow: entry.event.index + 1, raw: entry.event.row
      });
    }

    const fileMeta = state.logFiles[state.logFiles.length - 1];
    if (fileMeta) {
      const auditNotes = [
        'Standard FMCSA ELD output recognized. The HOS timeline uses active (record status 1) duty-status and special-condition events; intermediate, login/logout, and engine events are not treated as duty-status changes.',
        'This screening does not validate the ELD event, line, or file checksum values. Use the source ELD / FMCSA file validator for technical-file validation and verify the full record before acting.'
      ];
      if (inactiveCount) auditNotes.push(`${inactiveCount} non-active ELD event row${inactiveCount === 1 ? '' : 's'} were excluded from HOS totals. Review the ELD change history and annotations; this screen does not adjudicate every prior version.`);
      if (certificationSectionPresent) auditNotes.push('Certification actions were read from the ELD output section. A certification action is marked only for its stated record date; absence of an action in this export is not treated as proof of an uncertified day.');
      if (clearedDeviceEvents) auditNotes.push(`${clearedDeviceEvents} malfunction/diagnostic clear record${clearedDeviceEvents === 1 ? '' : 's'} appear in the exported history. Confirm current device status and required repair documentation in the ELD.`);
      fileMeta.format = 'FMCSA standard ELD output';
      fileMeta.auditNotes = auditNotes;
    }
    const activeDeviceCount = state.deviceEvents.filter(event => event.sourceFile === fileName).length;
    return { ...result, deviceCount: activeDeviceCount, badRows: result.bad };
  }

  function parseCSV(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const lines = clean.split(/\r?\n/).filter(line => line.trim().length);
    if (!lines.length) return { headers: [], rows: [] };
    const first = lines[0];
    const candidates = [',', '\t', ';', '|'];
    let delimiter = ',';
    let best = -1;
    for (const candidate of candidates) {
      let count = 0; let quoted = false;
      for (let i = 0; i < first.length; i++) {
        if (first[i] === '"') quoted = !quoted;
        else if (first[i] === candidate && !quoted) count++;
      }
      if (count > best) { best = count; delimiter = candidate; }
    }
    const matrix = [];
    let row = []; let field = ''; let quoted = false;
    for (let i = 0; i < clean.length; i++) {
      const char = clean[i];
      if (quoted) {
        if (char === '"' && clean[i + 1] === '"') { field += '"'; i++; }
        else if (char === '"') quoted = false;
        else field += char;
      } else if (char === '"' && field.length === 0) {
        quoted = true;
      } else if (char === delimiter) {
        row.push(field); field = '';
      } else if (char === '\n') {
        row.push(field.replace(/\r$/, '')); matrix.push(row); row = []; field = '';
      } else {
        field += char;
      }
    }
    if (field.length || row.length) { row.push(field.replace(/\r$/, '')); matrix.push(row); }
    const nonEmpty = matrix.filter(r => r.some(cell => String(cell ?? '').trim() !== ''));
    if (nonEmpty.length < 2) return { headers: [], rows: [] };
    let headers = nonEmpty.shift().map((value, index) => {
      const name = String(value ?? '').replace(/^\uFEFF/, '').trim() || `Column ${index + 1}`;
      return name;
    });
    const used = new Map();
    headers = headers.map(header => {
      const count = (used.get(header) || 0) + 1; used.set(header, count);
      return count > 1 ? `${header}_${count}` : header;
    });
    const rows = nonEmpty.map(cells => {
      const obj = {};
      headers.forEach((header, index) => { obj[header] = String(cells[index] ?? '').trim(); });
      return obj;
    }).filter(obj => Object.values(obj).some(value => value !== ''));
    return { headers, rows };
  }

  function parseJSON(text) {
    const parsed = JSON.parse(String(text || ''));
    const rows = [];
    flattenJSON(parsed, {}, rows);
    const headers = [...new Set(rows.flatMap(row => Object.keys(row)))];
    return { headers, rows };
  }

  function flattenJSON(node, inherited, out) {
    if (Array.isArray(node)) {
      node.forEach(child => flattenJSON(child, inherited, out));
      return;
    }
    if (!node || typeof node !== 'object') return;
    const scalar = { ...inherited };
    for (const [key, value] of Object.entries(node)) {
      if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) scalar[key] = value;
    }
    const recordLike = Object.keys(scalar).some(key => /driver|timestamp|date|time|status|duty/i.test(key));
    const nested = Object.entries(node).filter(([, value]) => value && typeof value === 'object');
    if (recordLike) out.push(scalar);
    for (const [key, value] of nested) {
      const nextInherited = { ...scalar };
      if (Array.isArray(value) || /events?|logs?|records?|rows?|drivers?/i.test(key)) flattenJSON(value, nextInherited, out);
      else if (!recordLike) flattenJSON(value, nextInherited, out);
    }
  }

  function normKey(value) { return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function findHeader(headers, aliases) {
    const normalized = headers.map(header => ({ header, key: normKey(header) }));
    for (const alias of aliases) {
      const match = normalized.find(item => item.key === alias);
      if (match) return match.header;
    }
    for (const alias of aliases) {
      if (alias.length < 5) continue;
      const match = normalized.find(item => item.key.includes(alias));
      if (match) return match.header;
    }
    return '';
  }

  function autoMap(headers, rows, kind) {
    const map = {
      driver: findHeader(headers, ['drivername', 'driver', 'driverid', 'driverpin', 'elduser', 'username', 'operator', 'user']),
      timestamp: findHeader(headers, ['eventtimestamp', 'timestamp', 'datetime', 'eventdatetime', 'logdatetime', 'startdatetime', 'starttime', 'eventtime']),
      status: findHeader(headers, ['dutystatus', 'status', 'statuscode', 'statusname', 'hosstatus', 'duty']),
      end: findHeader(headers, ['endtimestamp', 'enddatetime', 'endtime', 'intervalend', 'statusend', 'end']),
      date: findHeader(headers, ['eventdate', 'logdate', 'documentdate', 'receiptdate', 'transactiondate', 'date']),
      time: findHeader(headers, ['eventtime', 'documenttime', 'receipttime', 'timeofday', 'time']),
      certified: findHeader(headers, ['certified', 'iscertified', 'certificationstatus', 'certification', 'signed', 'dailysignoff']),
      annotation: findHeader(headers, ['annotation', 'annotations', 'editreason', 'comment', 'comments', 'notes', 'note']),
      edited: findHeader(headers, ['edited', 'isedited', 'editflag', 'editstatus']),
      confirmed: findHeader(headers, ['driverconfirmation', 'editconfirmed', 'editaccepted', 'driveraccepted', 'confirmed', 'accepted']),
      eventType: findHeader(headers, ['eldeventtype', 'eventdescription', 'eventtype', 'eventcode', 'diagnosticcode', 'malfunctioncode']),
      vehicle: findHeader(headers, ['vehicleid', 'powerunit', 'unitnumber', 'trucknumber', 'vehicle', 'unit', 'truck', 'cmv']),
      coDriver: findHeader(headers, ['codriver', 'codrivername', 'teamdriver', 'teamdrivername']),
      location: findHeader(headers, ['eventlocation', 'location', 'nearestcity', 'city', 'geo']),
      shipping: findHeader(headers, ['shippingdocumentnumber', 'shippingdocument', 'bolnumber', 'bol', 'shipmentnumber', 'loadnumber', 'commodity']),
      category: findHeader(headers, ['documenttype', 'doctype', 'category', 'recordtype', 'type']),
      reference: findHeader(headers, ['referenceid', 'reference', 'transactionid', 'receiptid', 'documentnumber', 'ref']),
      description: findHeader(headers, ['description', 'details', 'memo', 'purpose', 'narrative'])
    };
    if (kind === 'logs' && !map.status) {
      const eventCol = findHeader(headers, ['eventtype', 'eventcode', 'event']);
      if (eventCol && rows.slice(0, 30).filter(row => normalizeStatus(row[eventCol]) !== 'UNKNOWN').length >= Math.min(2, rows.length)) map.status = eventCol;
    }
    return map;
  }

  function hasLogCore(map) {
    return Boolean(map.driver && map.status && (map.timestamp || (map.date && map.time)));
  }
  function hasSupportCore(map) {
    return Boolean(map.driver && (map.timestamp || map.date));
  }

  function renderMappingModal(pending) {
    const isSupport = pending.item.kind === 'support';
    $('#mappingTitle').textContent = isSupport ? 'Map supporting-record columns' : 'Map your ELD columns';
    $('#mappingDescription').textContent = isSupport
      ? 'Choose the driver and date/time columns so the system can reconcile source records against ELD activity.'
      : 'We could not confidently identify the required fields. Choose the matching columns to continue.';
    $('#mappingFileName').textContent = `${pending.item.fileName} · ${pending.parsed.rows.length.toLocaleString()} rows`;
    const fields = isSupport ? SUPPORT_FIELDS : LOG_FIELDS;
    const container = $('#mappingFields');
    container.innerHTML = fields.map(field => {
      const selected = pending.mapping[field.key] || '';
      const opts = ['<option value="">— Not in this file —</option>', ...pending.parsed.headers.map(header => `<option value="${escapeAttr(header)}" ${header === selected ? 'selected' : ''}>${escapeHTML(header)}</option>`)];
      const required = field.required ? ' <span class="required-star">*</span>' : '';
      return `<div><label class="field-label" for="map-${escapeAttr(field.key)}">${escapeHTML(field.label)}${required}</label><select class="select-control mapping-select" id="map-${escapeAttr(field.key)}" data-map-key="${escapeAttr(field.key)}">${opts.join('')}</select></div>`;
    }).join('');
    $('#mappingModal').hidden = false;
    setTimeout(() => $('.mapping-select', container)?.focus(), 20);
  }

  function applyMapping() {
    if (!state.pendingMapping) return;
    const pending = state.pendingMapping;
    const map = { ...pending.mapping };
    $$('.mapping-select').forEach(select => { map[select.dataset.mapKey] = select.value; });
    const ready = pending.item.kind === 'support' ? hasSupportCore(map) : hasLogCore(map);
    if (!ready) {
      showToast(pending.item.kind === 'support' ? 'Map a driver and document date/time to continue.' : 'Map driver, duty status, and event time (or date plus time).', 'error');
      return;
    }
    if (pending.item.kind === 'support') importSupportRows(pending.parsed.rows, map, pending.item.fileName);
    else importLogRows(pending.parsed.rows, map, pending.item.fileName);
    state.queueIndex += 1;
    state.pendingMapping = null;
    $('#mappingModal').hidden = true;
    processQueue();
  }

  function cancelMapping() {
    if (!state.pendingMapping) { $('#mappingModal').hidden = true; return; }
    const name = state.pendingMapping.item.fileName;
    state.importErrors.push({ file: name, message: 'File was skipped because the required columns were not mapped.' });
    state.pendingMapping = null;
    state.queueIndex += 1;
    $('#mappingModal').hidden = true;
    processQueue();
  }

  function valueAt(row, column) {
    if (!column) return '';
    return row[column] === undefined || row[column] === null ? '' : String(row[column]).trim();
  }

  function combineDateAndTime(primary, dateValue, timeValue) {
    const p = String(primary || '').trim();
    const d = String(dateValue || '').trim();
    const t = String(timeValue || '').trim();
    if (p && t && isDateOnly(p)) return `${p} ${t}`;
    if (p && d && isTimeOnly(p)) return `${d} ${p}`;
    if (p) return p;
    if (d && t) return `${d} ${t}`;
    return d || '';
  }

  function isDateOnly(value) {
    const s = String(value || '').trim();
    return /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})$/.test(s);
  }
  function isTimeOnly(value) {
    return /^(\d{1,2}:\d{2})(:\d{2}(\.\d+)?)?\s*(am|pm)?$/i.test(String(value || '').trim());
  }

  function parseWallTimestamp(value, fallbackDate = '') {
    const raw = String(value || '').trim();
    if (!raw) return { ms: null, hasZone: false };
    let text = raw;
    if (/^\d{4,6}(\.\d+)?$/.test(text) && Number(text) > 20000 && Number(text) < 90000) {
      const excel = Math.round((Number(text) - 25569) * DAY);
      return { ms: excel, hasZone: false };
    }
    if (isTimeOnly(text) && fallbackDate) text = `${fallbackDate} ${text}`;
    const zoneMatch = /(?:\bUTC\b|\bGMT\b|\b(?:CST|CDT|EST|EDT|MST|MDT|PST|PDT)\b|Z$|[+-]\d{2}:?\d{2}$)/i.test(text);
    let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2})(?:\.(\d+))?)?\s*(AM|PM)?(?:\s*(?:Z|[+-]\d{2}:?\d{2}|UTC|GMT|CST|CDT|EST|EDT|MST|MDT|PST|PDT))?)?$/i);
    let year; let month; let day; let hour = 0; let minute = 0; let second = 0; let millis = 0; let ampm = '';
    if (match) {
      [, year, month, day, hour, minute, second, millis, ampm] = match;
    } else {
      match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T\s]+(\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2})(?:\.(\d+))?)?\s*(AM|PM)?(?:\s*(?:Z|[+-]\d{2}:?\d{2}|UTC|GMT|CST|CDT|EST|EDT|MST|MDT|PST|PDT))?)?$/i);
      if (match) {
        [, month, day, year, hour, minute, second, millis, ampm] = match;
        year = Number(year) < 100 ? String(Number(year) + (Number(year) < 70 ? 2000 : 1900)) : year;
      }
    }
    if (!match) {
      const fallback = new Date(text);
      if (!Number.isNaN(fallback.getTime())) return { ms: Date.UTC(fallback.getFullYear(), fallback.getMonth(), fallback.getDate(), fallback.getHours(), fallback.getMinutes(), fallback.getSeconds()), hasZone: zoneMatch };
      return { ms: null, hasZone: zoneMatch };
    }
    year = Number(year); month = Number(month); day = Number(day); hour = Number(hour || 0); minute = Number(minute || 0); second = Number(second || 0);
    if (ampm) {
      const ap = ampm.toUpperCase();
      if (ap === 'PM' && hour < 12) hour += 12;
      if (ap === 'AM' && hour === 12) hour = 0;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return { ms: null, hasZone: zoneMatch };
    if (millis) millis = Number(`0.${millis}`) * 1000; else millis = 0;
    return { ms: Date.UTC(year, month - 1, day, hour, minute, second, millis), hasZone: zoneMatch };
  }

  function normalizeStatus(value) {
    const s = String(value || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (!s) return 'UNKNOWN';
    if (/personal conveyance|\bpc\b/.test(s)) return 'PC';
    if (/yard move|\bym\b/.test(s)) return 'ON';
    if (/sleeper|berth|^sb$|^2$/.test(s)) return 'SB';
    if (/off.?duty|^off$|^1$|rest/.test(s)) return 'OFF';
    if (/on.?duty|not driv|^on$|^4$/.test(s)) return 'ON';
    if (/driv|^d$|^3$|^drive$/.test(s)) return 'DRIVING';
    return 'UNKNOWN';
  }

  function parseBoolean(value) {
    const s = String(value ?? '').trim().toLowerCase();
    if (!s) return null;
    if (/^(true|yes|y|1|signed|certified|agree|complete|completed)$/.test(s)) return true;
    if (/^(false|no|n|0|unsigned|uncertified|pending|not certified|not signed|incomplete)$/.test(s)) return false;
    return null;
  }
  function parseEdited(value) {
    const s = String(value ?? '').trim().toLowerCase();
    if (!s) return false;
    return /^(true|yes|y|1|edited|manual|changed)$/.test(s);
  }

  function importLogRows(rows, map, fileName) {
    let count = 0; let bad = 0; let deviceCount = 0; let offsetSeen = false;
    const mappingKeys = Object.entries(map).filter(([, value]) => value).map(([key]) => key);
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const rawDriver = valueAt(row, map.driver);
      const fullStamp = combineDateAndTime(valueAt(row, map.timestamp), valueAt(row, map.date), valueAt(row, map.time));
      const startParsed = parseWallTimestamp(fullStamp);
      const rawStatus = valueAt(row, map.status);
      const status = normalizeStatus(rawStatus);
      const rawEventType = valueAt(row, map.eventType);
      const unassignedText = `${rawDriver} ${Object.values(row).join(' ')}`.toLowerCase();
      const driver = rawDriver || (/unidentified|unassigned/.test(unassignedText) ? 'Unidentified Driver' : '');
      let endMs = null;
      const rawEnd = valueAt(row, map.end);
      if (rawEnd) {
        const datePart = fullStamp.match(/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/)?.[0] || '';
        const endText = combineDateAndTime(rawEnd, datePart, '');
        const endParsed = parseWallTimestamp(endText, datePart);
        endMs = endParsed.ms;
        offsetSeen ||= endParsed.hasZone;
        if (endMs !== null && startParsed.ms !== null && endMs <= startParsed.ms && isTimeOnly(rawEnd)) endMs += DAY;
      }
      offsetSeen ||= startParsed.hasZone;
      const reason = [];
      if (!driver) reason.push('driver name/ID missing');
      if (startParsed.ms === null) reason.push('timestamp could not be read');
      const deviceAlert = /malfunction|diagnostic|data transfer failure/i.test(rawEventType);
      if (status === 'UNKNOWN' && deviceAlert && driver && startParsed.ms !== null) {
        state.deviceEvents.push({ driver, ts: startParsed.ms, eventType: rawEventType, sourceFile: fileName, sourceRow: index + 2, raw: row });
        deviceCount++;
        continue;
      }
      if (status === 'UNKNOWN') reason.push(`unrecognized duty status${rawStatus ? ` “${rawStatus}”` : ''}`);
      if (reason.length) {
        state.badRows.push({ file: fileName, row: index + 2, reason: reason.join('; '), driver: driver || 'Unknown' });
        bad++;
        continue;
      }
      if (endMs !== null && endMs <= startParsed.ms) {
        state.badRows.push({ file: fileName, row: index + 2, reason: 'interval end is not after its start', driver });
        bad++;
        endMs = null;
      }
      const certified = map.certified ? parseBoolean(valueAt(row, map.certified)) : null;
      state.records.push({
        driver: driver.trim(), status, rawStatus, ts: startParsed.ms, endMs,
        vehicle: valueAt(row, map.vehicle), coDriver: valueAt(row, map.coDriver), location: valueAt(row, map.location), shipping: valueAt(row, map.shipping),
        annotation: valueAt(row, map.annotation), edited: parseEdited(valueAt(row, map.edited)),
        editConfirmed: map.confirmed ? parseBoolean(valueAt(row, map.confirmed)) : null,
        eventType: rawEventType, certified,
        isUnassigned: /unidentified|unassigned/i.test(driver) || /unidentified driver|unassigned driving/i.test(unassignedText),
        sourceFile: fileName, sourceRow: index + 2, raw: row
      });
      count++;
    }
    state.logFiles.push({ name: fileName, count, deviceCount, bad, mapping: mappingKeys, hasCertification: Boolean(map.certified), hasSupportFields: Boolean(map.shipping || map.location), offsetSeen });
    if (count || deviceCount) showToast(`Imported ${count.toLocaleString()} ELD status record${count === 1 ? '' : 's'}${deviceCount ? ` and ${deviceCount} device alert${deviceCount === 1 ? '' : 's'}` : ''} from ${fileName}.`, 'success');
    else if (bad) showToast(`No usable ELD rows found in ${fileName}. Check the column mapping.`, 'error');
    renderFileLists();
    return { count, bad, deviceCount };
  }

  function importSupportRows(rows, map, fileName) {
    let count = 0; let bad = 0; let offsetSeen = false;
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const driver = valueAt(row, map.driver);
      const timestampValue = valueAt(row, map.timestamp);
      const dateValue = valueAt(row, map.date);
      const timeValue = valueAt(row, map.time);
      const stamp = combineDateAndTime(timestampValue, dateValue, timeValue);
      const hasTime = Boolean(timeValue || (timestampValue && !isDateOnly(timestampValue)));
      const parsed = parseWallTimestamp(stamp);
      offsetSeen ||= parsed.hasZone;
      if (!driver || parsed.ms === null) {
        state.badRows.push({ file: fileName, row: index + 2, reason: !driver ? 'supporting record has no driver name/ID' : 'supporting-record date/time could not be read', driver: driver || 'Unknown', kind: 'support' });
        bad++;
        continue;
      }
      state.supportDocs.push({
        driver: driver.trim(), ts: parsed.ms, hasTime, location: valueAt(row, map.location),
        category: valueAt(row, map.category) || 'Supporting record', reference: valueAt(row, map.reference),
        description: valueAt(row, map.description), sourceFile: fileName, sourceRow: index + 2, raw: row
      });
      count++;
    }
    state.supportFiles.push({ name: fileName, count, bad, offsetSeen });
    if (count) showToast(`Imported ${count.toLocaleString()} supporting record${count === 1 ? '' : 's'}.`, 'success');
    else if (bad) showToast(`No usable supporting rows found in ${fileName}.`, 'error');
    renderFileLists();
    return { count, bad };
  }

  function buildIntervals(records) {
    const byDriver = groupBy(records, record => record.driver.toLowerCase());
    const intervals = [];
    const incompleteEndDrivers = [];
    for (const recordsForDriver of byDriver.values()) {
      const direct = recordsForDriver.filter(record => record.endMs !== null && record.endMs > record.ts);
      const events = recordsForDriver.filter(record => record.endMs === null).sort((a, b) => a.ts - b.ts);
      for (const record of direct) intervals.push({ ...record, start: record.ts, end: record.endMs, mode: 'interval' });
      if (events.length === 1) incompleteEndDrivers.push(events[0].driver);
      for (let i = 0; i < events.length - 1; i++) {
        const current = events[i];
        const next = events[i + 1];
        if (next.ts <= current.ts) continue;
        intervals.push({ ...current, start: current.ts, end: next.ts, mode: 'event' });
      }
    }
    intervals.sort((a, b) => a.start - b.start || a.driver.localeCompare(b.driver));
    return { intervals, incompleteEndDrivers: [...new Set(incompleteEndDrivers)] };
  }

  function runAudit() {
    state.issues = [];
    state.notes = state.logFiles.flatMap(file => file.auditNotes || []);
    const { operation, cycleHours, dayStart } = state.config;
    const operationLabel = operation === 'property' ? 'Property-carrying' : 'Passenger-carrying';
    if (!state.records.length) {
      state.report = null;
      resetSummary();
      renderImportErrors();
      return;
    }
    const driverNames = [...new Set(state.records.map(record => record.driver))];
    const built = buildIntervals(state.records);
    const intervalsByDriver = groupBy(built.intervals, interval => interval.driver.toLowerCase());
    const issueKeys = new Set();
    const add = (key, issue) => {
      if (issueKeys.has(key)) {
        const existing = state.issues.find(item => item.key === key);
        if (existing && issue.increment) existing.count = (existing.count || 1) + 1;
        return;
      }
      issueKeys.add(key);
      state.issues.push({ key, count: 1, ...issue });
    };

    // Certification: only assess it when the uploaded export contains a certification field.
    const certFieldsPresent = state.logFiles.some(file => file.hasCertification);
    const certFilesMissing = state.logFiles.some(file => !file.hasCertification);
    if (!certFieldsPresent) {
      state.notes.push('Certification status was not included in the uploaded ELD export. Verify each daily certification in the source ELD; this app will not infer it.');
    } else {
      if (certFilesMissing) state.notes.push('Certification status was missing from one or more uploaded ELD files. Verify those driver-days in the source ELD.');
      const dayGroups = groupBy(state.records, record => `${record.driver.toLowerCase()}|${wallDateKey(record.ts)}`);
      for (const [key, dayRecords] of dayGroups) {
        const falseRecords = dayRecords.filter(record => record.certified === false);
        const known = dayRecords.filter(record => record.certified !== null);
        if (falseRecords.length) {
          const first = falseRecords[0];
          add(`CERT|${key}`, {
            severity: 'high', code: 'CERTIFICATION', title: 'Daily record appears uncertified', driver: first.driver,
            when: first.ts, sourceFile: first.sourceFile, evidence: `${falseRecords.length} uploaded event row${falseRecords.length === 1 ? '' : 's'} explicitly show an uncertified / pending state for ${wallDateKey(first.ts)}.`,
            description: 'The exported certification field is false or pending for this driver-day. Confirm the actual daily RODS and certification status in the ELD.',
            action: 'If the record is complete and accurate, have the driver review and certify it through the ELD. If a correction is needed, use the annotated edit process and have the driver recertify. Do not certify on the driver’s behalf.',
            fixability: 'fixable', fixLabel: 'Potentially correctable', regulation: '49 CFR §395.30(b)', regulationUrl: url39530
          });
        } else if (!known.length) {
          // Leave as a limitation instead of declaring the record uncertified.
        }
      }
    }

    // Audit edit annotations and any supplied driver-confirmation indicator.
    const editFlagPresent = state.logFiles.some(file => file.mapping.includes('edited'));
    const annotationPresent = state.logFiles.some(file => file.mapping.includes('annotation'));
    const confirmationPresent = state.logFiles.some(file => file.mapping.includes('confirmed'));
    if (editFlagPresent && annotationPresent) {
      const missingAnnotation = state.records.filter(record => record.edited && !record.annotation);
      const groups = groupBy(missingAnnotation, record => `${record.driver.toLowerCase()}|${wallDateKey(record.ts)}`);
      for (const [key, rows] of groups) {
        const first = rows[0];
        add(`EDIT-NO-ANNOTATION|${key}`, {
          severity: 'high', code: 'EDIT / ANNOTATION', title: 'Edited event has no visible reason annotation', driver: first.driver, when: first.ts, sourceFile: first.sourceFile,
          evidence: `${rows.length} row${rows.length === 1 ? '' : 's'} are marked edited while the mapped annotation field is blank.`,
          description: 'The export appears to identify a change but does not include a reason. Confirm that the export contains the full edit history; the app cannot determine whether a required annotation exists elsewhere in the ELD.',
          action: 'Review the complete ELD edit history. If the correction is valid, ensure the change is annotated and the original event remains preserved. Carrier-proposed edits must follow the driver review / confirmation process.',
          fixability: 'review', fixLabel: 'Verify edit history', regulation: '49 CFR §395.30(c)–(f)', regulationUrl: url39530
        });
      }
    } else {
      state.notes.push('The uploaded ELD file does not include both an edit flag and annotation field. The edit-history audit is incomplete; inspect the source ELD edit report.');
    }
    if (editFlagPresent && confirmationPresent) {
      const unconfirmed = state.records.filter(record => record.edited && record.editConfirmed === false);
      if (unconfirmed.length) {
        const first = unconfirmed[0];
        add('EDIT-CONFIRMATION|pending', {
          severity: 'review', code: 'EDIT CONFIRMATION', title: 'Edited rows show unconfirmed / rejected status', driver: first.driver, when: first.ts, sourceFile: first.sourceFile,
          evidence: `${unconfirmed.length} edited row${unconfirmed.length === 1 ? '' : 's'} have a false confirmation value in the mapped field.`,
          description: 'A false value may mean a carrier proposal was rejected, left pending, or was exported with a different meaning. Do not treat a proposal as an accepted correction without checking the ELD audit trail.',
          action: 'Check the ELD’s driver response and final certification/resubmission state. Keep the original record and the proposal/response history.',
          fixability: 'review', fixLabel: 'Verify in source ELD', regulation: '49 CFR §395.30(d)', regulationUrl: url39530
        });
      }
    } else if (editFlagPresent) {
      state.notes.push('The export has edit flags but no driver-confirmation field. Verify carrier-proposed edits and driver responses directly in the ELD.');
    }

    const vehicleFieldPresent = state.logFiles.some(file => file.mapping.includes('vehicle'));
    if (vehicleFieldPresent) {
      const missingVehicle = state.records.filter(record => record.status === 'DRIVING' && !record.vehicle);
      const vehicleGroups = groupBy(missingVehicle, record => `${record.driver.toLowerCase()}|${wallDateKey(record.ts)}`);
      for (const [key, rows] of vehicleGroups) {
        const first = rows[0];
        add(`VEHICLE-MISSING|${key}`, {
          severity: 'review', code: 'LOG IDENTIFICATION', title: 'Driving rows have no mapped vehicle / power unit', driver: first.driver, when: first.ts, sourceFile: first.sourceFile,
          evidence: `${rows.length} driving row${rows.length === 1 ? '' : 's'} have a blank vehicle field in a file that includes that column.`,
          description: 'Verify the power-unit association against the complete ELD output and trip assignment. A blank in one export may be a missing field rather than a missing underlying record.',
          action: 'Confirm the correct CMV and add or correct the identifier only through the ELD workflow if the source record supports it.',
          fixability: 'fixable', fixLabel: 'Potentially correctable', regulation: '49 CFR §395.8(d)', regulationUrl: url3958
        });
      }
    }
    const shippingFieldPresent = state.logFiles.some(file => file.mapping.includes('shipping'));
    if (shippingFieldPresent) {
      const dailyDriving = groupBy(state.records.filter(record => record.status === 'DRIVING'), record => `${record.driver.toLowerCase()}|${wallDateKey(record.ts)}`);
      for (const [key, drivingRows] of dailyDriving) {
        const dayRecords = state.records.filter(record => `${record.driver.toLowerCase()}|${wallDateKey(record.ts)}` === key);
        if (dayRecords.some(record => record.shipping)) continue;
        const first = drivingRows[0];
        add(`SHIPMENT-MISSING|${key}`, {
          severity: 'review', code: 'LOG IDENTIFICATION', title: 'No shipping-document / shipper detail is visible for this driver-day', driver: first.driver, when: first.ts, sourceFile: first.sourceFile,
          evidence: `${drivingRows.length} driving event row${drivingRows.length === 1 ? '' : 's'} are present, but no row for this driver-day has a mapped shipping-document value.`,
          description: 'The source export may omit this field or the driver-day may lack required trip-identifying detail. Confirm in the native ELD record before concluding it is missing.',
          action: 'Verify the applicable shipping document number or shipper/commodity details. If genuinely missing, have the driver enter accurate information through the ELD workflow.',
          fixability: 'fixable', fixLabel: 'Potentially correctable', regulation: '49 CFR §395.8(d)', regulationUrl: url3958
        });
      }
    }

    const specialRows = state.records.filter(record => /personal conveyance|yard move|\bpc\b|\bym\b/i.test(record.rawStatus || ''));
    if (specialRows.length) {
      const first = specialRows[0];
      add('SPECIAL-CATEGORY|all', {
        severity: 'review', code: 'SPECIAL CATEGORY', title: 'Personal conveyance / yard-move events need policy review', driver: first.driver, when: first.ts, sourceFile: first.sourceFile,
        evidence: `${specialRows.length} event row${specialRows.length === 1 ? '' : 's'} contain PC / YM wording. PC is screened as off duty; YM is screened as on-duty-not-driving.`,
        description: 'The app cannot determine eligibility, timing, carrier policy, or whether the special category was selected and documented correctly.',
        action: 'Review the location, purpose, carrier policy, annotations, and applicable FMCSA guidance. Do not use a category change to remove actual on-duty or driving time.',
        fixability: 'review', fixLabel: 'Verify eligibility', regulation: '49 CFR §§395.28, 395.30', regulationUrl: url39530
      });
    }
    if (state.records.some(record => record.status === 'SB')) {
      state.notes.push('Sleeper-berth time is present. The simple continuous-rest screen does not adjudicate split-sleeper pairings; verify any 7/3 or 8/2 split against the full record and rule conditions.');
    }

    const deviceRows = state.deviceEvents;
    if (deviceRows.length) {
      const first = deviceRows[0];
      add('ELD-DEVICE-EVENT|all', {
        severity: 'high', code: 'ELD MALFUNCTION / DIAGNOSTIC', title: 'ELD malfunction or diagnostic event detected', driver: first.driver, when: first.ts, sourceFile: first.sourceFile,
        evidence: `${deviceRows.length} device event${deviceRows.length === 1 ? '' : 's'} were identified in the event-type description. Example: ${first.eventType}.`,
        description: 'A diagnostic code is not automatically an HOS violation, but a malfunction affecting accurate HOS recording requires the carrier/driver malfunction process.',
        action: 'Check the code and whether it affects HOS data. If a reportable malfunction, preserve written notice, reconstruct/maintain records as required, and track the repair deadline and any FMCSA extension.',
        fixability: 'review', fixLabel: 'Triage / repair', regulation: '49 CFR §395.34', regulationUrl: 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-B/section-395.34'
      });
    }

    // Unidentified / unassigned driving records must be reviewed by the carrier.
    const unassigned = state.records.filter(record => record.isUnassigned);
    if (unassigned.length) {
      const first = unassigned.sort((a, b) => a.ts - b.ts)[0];
      add('UNASSIGNED|all', {
        severity: 'high', code: 'UNIDENTIFIED DRIVING', title: 'Unidentified / unassigned driving needs disposition', driver: 'Unidentified Driver',
        when: first.ts, sourceFile: first.sourceFile, evidence: `${unassigned.length} event row${unassigned.length === 1 ? '' : 's'} are associated with an unidentified or unassigned driver profile.`,
        description: 'The carrier must review unidentified driving. Determine whether it belongs to a driver; if it remains unassigned, the carrier should annotate why.',
        action: 'Compare the vehicle, dispatch, trip, and driver assignment records. Assign only when supported by evidence; otherwise retain the unidentified record with a clear explanation. Keep the audit trail.',
        fixability: 'review', fixLabel: 'Verify before correcting', regulation: '49 CFR §395.32(c)', regulationUrl: url39532
      });
    }

    // Rows that could not be normalized are surfaced as data-quality findings.
    const badGroups = groupBy(state.badRows, row => `${row.file}|${row.reason}|${row.kind || 'logs'}`);
    for (const [key, rows] of badGroups) {
      const first = rows[0];
      add(`BADROW|${key}`, {
        severity: 'review', code: 'IMPORT / DATA QUALITY', title: first.kind === 'support' ? 'Supporting-record rows could not be read' : 'Some ELD rows could not be audited',
        driver: first.driver || 'File-level', sourceFile: first.file, evidence: `${rows.length} row${rows.length === 1 ? '' : 's'} skipped. Example: row ${first.row} — ${first.reason}.`,
        description: 'Rows with missing or unrecognized driver, time, or status fields are excluded from HOS calculations. The issue may be a column mapping problem or an incomplete export.',
        action: 'Check the import mapping and export the event data again if needed. Do not guess or fill in duty status from context alone.',
        fixability: 'data', fixLabel: 'Needs better data', regulation: '49 CFR Part 395', regulationUrl: url3958
      });
    }

    // Certification field and import-read limitations.
    const cycleDays = cycleHours === 60 ? 7 : 8;
    if (!state.supportDocs.length) state.notes.push('No supporting records were uploaded. ELD-to-dispatch / receipt reconciliation was not performed.');
    else if (state.supportDocs.some(doc => !doc.hasTime)) state.notes.push('Some supporting records have a date but no time. Those records are not compared to a specific duty-status interval.');
    if (state.logFiles.some(file => !file.mapping.includes('vehicle'))) state.notes.push('Vehicle / power-unit data was not mapped in every ELD file. Confirm the correct CMV and driver assignment in the source records.');
    if (state.logFiles.some(file => !file.mapping.includes('shipping'))) state.notes.push('Shipping-document / shipper details were not mapped in every ELD file. Verify required trip-identifying details in the source ELD export.');
    if ([...state.logFiles, ...state.supportFiles].some(file => file.offsetSeen)) state.notes.push('One or more timestamps included a time-zone marker. The app screens using the clock values as written; confirm home-terminal time, UTC offsets, and any daylight-saving transition in the source ELD.');
    state.notes.push(`HOS profile: ${operationLabel}; ${cycleHours}/${cycleDays} cycle; 24-hour log day starts at ${dayStart}. Exceptions and special provisions are not automatically adjudicated.`);
    state.notes.push(`Cycle totals use only records present in this session. Upload enough prior history to cover the selected rolling ${cycleDays}-day cycle; missing lookback is not treated as zero hours.`);

    // Duplicate / overlapping interval data and gaps are data-quality signals, not conclusions about duty status.
    for (const [driverKey, driverIntervals] of intervalsByDriver) {
      const sorted = [...driverIntervals].sort((a, b) => a.start - b.start);
      const driver = sorted[0]?.driver || driverKey;
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1]; const cur = sorted[i];
        if (cur.start < prev.end - 60_000) {
          add(`OVERLAP|${driverKey}|${wallDateKey(cur.start)}`, {
            severity: 'review', code: 'TIMELINE DATA', title: 'Overlapping duty-status intervals', driver, when: cur.start, sourceFile: cur.sourceFile,
            evidence: `Two uploaded intervals overlap by approximately ${formatDuration(prev.end - cur.start)}.`,
            description: 'Overlapping or duplicate intervals can distort HOS totals. This is a data-integrity alert, not proof of an HOS violation.',
            action: 'Check whether the file combines duplicate exports, conflicting devices, or overlapping rows. Re-export or reconcile before relying on any calculated hours.',
            fixability: 'data', fixLabel: 'Verify source data', regulation: '49 CFR §395.30', regulationUrl: url39530
          });
        } else if (cur.start - prev.end > 10 * 60_000 && (cur.mode === 'interval' || prev.mode === 'interval')) {
          add(`GAP|${driverKey}|${wallDateKey(cur.start)}`, {
            severity: 'review', code: 'TIMELINE COVERAGE', title: 'Gap in interval-style log coverage', driver, when: cur.start, sourceFile: cur.sourceFile,
            evidence: `There is an uncovered interval of about ${formatDuration(cur.start - prev.end)} between the uploaded status intervals.`,
            description: 'The app cannot assume that an uncovered gap was off duty. The gap may be an incomplete export or a missing duty-status segment.',
            action: 'Check the full ELD timeline and include the missing event or interval. Do not treat a gap as qualifying rest without evidence.',
            fixability: 'data', fixLabel: 'Needs source verification', regulation: '49 CFR §§395.8, 395.30', regulationUrl: url3958
          });
        }
      }
    }

    const invalidHOSDrivers = new Set(state.badRows.filter(row => row.kind !== 'support' && row.driver && row.driver !== 'Unknown').map(row => row.driver.toLowerCase()));
    const hosIntervalsByDriver = new Map([...intervalsByDriver.entries()].filter(([driverKey]) => !invalidHOSDrivers.has(driverKey)));
    for (const driverKey of invalidHOSDrivers) {
      const driverName = state.records.find(record => record.driver.toLowerCase() === driverKey)?.driver || driverKey;
      state.notes.push(`${driverName}: HOS math was suppressed because one or more rows for this driver could not be normalized. Resolve the data-quality finding and rerun.`);
    }
    const hosResult = screenHOS(hosIntervalsByDriver, built.intervals, { operation, cycleHours, cycleDays, dayStart, add });
    state.notes.push(...hosResult.notes);
    if (built.incompleteEndDrivers.length) {
      state.notes.push(`Event-stream export ends with an open event for ${built.incompleteEndDrivers.join(', ')}. The final status segment has no next event/end time and is not included in duration calculations.`);
    }

    // Reconcile timed support records with the logged duty status at the same clock time.
    if (state.supportDocs.length) reconcileSupportDocs(intervalsByDriver, add);

    for (const error of state.importErrors) {
      add(`IMPORTERR|${error.file}|${error.message}`, {
        severity: 'review', code: 'FILE IMPORT', title: 'File was not fully imported', driver: 'File-level', sourceFile: error.file,
        evidence: error.message, description: 'Some files or rows were excluded from the audit.',
        action: 'Use CSV or JSON, check the template, and import the source data again. Confirm the import count before using this report.',
        fixability: 'data', fixLabel: 'Re-export / re-import', regulation: 'Audit data-quality control', regulationUrl: ''
      });
    }

    state.report = {
      runAt: new Date().toISOString(),
      drivers: driverNames.length,
      events: state.records.length,
      intervalCount: built.intervals.length,
      files: state.logFiles.length + state.supportFiles.length,
      operation, cycleHours, cycleDays, dayStart,
      minTime: Math.min(...state.records.map(record => record.ts)),
      maxTime: Math.max(...state.records.map(record => record.ts)),
      supportCount: state.supportDocs.length
    };
    renderAll();
  }

  function screenHOS(intervalsByDriver, allIntervals, config) {
    const notes = [];
    const { operation, cycleHours, cycleDays, dayStart, add } = config;
    const isProperty = operation === 'property';
    const resetMs = (isProperty ? 10 : 8) * HOUR;
    const driveLimitMs = (isProperty ? 11 : 10) * HOUR;
    const windowMs = (isProperty ? 14 : 15) * HOUR;
    const cycleLimitMs = cycleHours * HOUR;
    const startParts = String(dayStart || '00:00').split(':').map(Number);
    const dayStartMinutes = (startParts[0] || 0) * 60 + (startParts[1] || 0);
    const cycleHistoryMissing = new Set();
    const restHistoryReported = new Set();

    for (const [driverKey, unsorted] of intervalsByDriver) {
      const intervals = [...unsorted].sort((a, b) => a.start - b.start);
      if (!intervals.length) continue;
      const driver = intervals[0].driver;
      const hasOverlap = intervals.some((interval, index) => index > 0 && interval.start < intervals[index - 1].end - 60_000);
      if (hasOverlap) {
        notes.push(`${driver}: HOS totals were suppressed because uploaded intervals overlap. Reconcile the duplicate/conflicting rows and rerun.`);
        continue;
      }
      const firstStart = intervals[0].start;
      let shiftStart = null;
      let shiftVerified = false;
      let shiftDrive = 0;
      let breakDrive = 0;
      let nonDrivingRun = 0;
      let restRun = 0;
      let prevEnd = null;
      let shiftSeq = 0;

      for (const interval of intervals) {
        const duration = Math.max(0, interval.end - interval.start);
        if (!duration) continue;
        const gap = prevEnd === null ? 0 : interval.start - prevEnd;
        if (gap > 60_000) {
          // Missing data is not treated as off duty or as a qualifying break.
          restRun = 0;
          nonDrivingRun = 0;
          shiftVerified = false;
        }
        const restStatus = ['OFF', 'SB', 'PC'].includes(interval.status);
        const driving = interval.status === 'DRIVING';
        const onDuty = driving || interval.status === 'ON';

        if (restStatus) {
          restRun = (gap <= 60_000 ? restRun : 0) + duration;
          nonDrivingRun = (gap <= 60_000 ? nonDrivingRun : 0) + duration;
          if (nonDrivingRun >= 30 * 60_000) breakDrive = 0;
          if (restRun >= resetMs) {
            shiftStart = null;
            shiftDrive = 0;
            breakDrive = 0;
            shiftVerified = true;
          }
          prevEnd = interval.end;
          continue;
        }

        const completedReset = restRun >= resetMs;
        if (completedReset || shiftStart === null) {
          shiftStart = interval.start;
          shiftDrive = 0;
          breakDrive = 0;
          shiftSeq++;
          if (completedReset) shiftVerified = true;
          else if (!shiftVerified && !restHistoryReported.has(driverKey)) {
            restHistoryReported.add(driverKey);
            add(`RESTLOOKBACK|${driverKey}`, {
              severity: 'review', code: 'HOS LOOKBACK', title: 'Prior qualifying off-duty period is not visible', driver, when: interval.start, sourceFile: interval.sourceFile,
              evidence: 'The uploaded timeline begins on duty without showing a complete qualifying reset before this shift.',
              description: 'The app cannot confirm the start of the 11/14-hour or 10/15-hour clocks from this export alone. A missing prior rest period is not presumed.',
              action: `Upload the driver’s preceding duty history and verify the applicable off-duty reset (${isProperty ? '10 hours for property-carrying' : '8 hours for passenger-carrying'}), then review any HOS alert against the full record.`,
              fixability: 'data', fixLabel: 'Need prior history', regulation: '49 CFR §395.3', regulationUrl: url3953
            });
          }
        }
        restRun = 0;

        if (driving) {
          const shiftKey = `${driverKey}|${shiftSeq}`;
          const currentShiftEnd = shiftStart + windowMs;
          const driveEnd = interval.end;
          if (interval.start >= currentShiftEnd || driveEnd > currentShiftEnd) {
            const eventTime = interval.start >= currentShiftEnd ? interval.start : currentShiftEnd;
            add(`WINDOW|${shiftKey}`, {
              severity: 'critical', code: 'HOS WINDOW', title: `Possible ${isProperty ? '14' : '15'}-hour driving-window exceedance`, driver, when: eventTime, sourceFile: interval.sourceFile,
              evidence: `A driving interval reaches beyond the ${isProperty ? '14th' : '15th'} hour after the visible on-duty shift start at ${formatDateTime(shiftStart)}.`,
              description: 'This is a potential screening hit based on the supplied timeline. Confirm all duty status events, prior rest, time basis, and any legally applicable exception before treating it as a violation.',
              action: 'Do not change a truthful historical log to remove actual driving. If the underlying event or timestamp is wrong, have the driver verify a permitted, annotated ELD correction. Otherwise address dispatch and rest planning.',
              fixability: 'not-fixable', fixLabel: 'Not fixed by editing', regulation: '49 CFR §395.3(a)(2)', regulationUrl: url3953
            });
          }
          if (shiftDrive + duration > driveLimitMs) {
            const overAt = interval.start + Math.max(0, driveLimitMs - shiftDrive);
            add(`DRIVELIMIT|${shiftKey}`, {
              severity: 'critical', code: 'HOS DRIVING LIMIT', title: `Possible ${isProperty ? '11' : '10'}-hour driving limit exceedance`, driver, when: overAt, sourceFile: interval.sourceFile,
              evidence: `Visible driving in this shift exceeds the ${isProperty ? '11' : '10'}-hour standard by approximately ${formatDuration(shiftDrive + duration - driveLimitMs)}.`,
              description: 'The screen sums visible driving time after the last visible qualifying reset. Validate the export, profile, and any applicable exception before reaching a compliance conclusion.',
              action: 'A true historical overage cannot be fixed by editing the log. Correct the record only if the source facts are wrong and the driver can verify the correction; otherwise preserve it and correct operating practices.',
              fixability: 'not-fixable', fixLabel: 'Not fixed by editing', regulation: '49 CFR §395.3(a)(3)(i)', regulationUrl: url3953
            });
          }
          if (isProperty && breakDrive + duration > 8 * HOUR && shiftVerified) {
            const breakKey = `${driverKey}|${shiftSeq}|${wallDateKey(interval.start)}`;
            const overAt = interval.start + Math.max(0, 8 * HOUR - breakDrive);
            add(`BREAK|${breakKey}`, {
              severity: 'high', code: 'DRIVING INTERRUPTION', title: 'Possible 30-minute interruption issue', driver, when: overAt, sourceFile: interval.sourceFile,
              evidence: 'More than 8 cumulative hours of visible driving elapsed without a qualifying 30-minute non-driving interruption.',
              description: 'The interruption may be satisfied by qualifying non-driving time, including on-duty-not-driving, off-duty, sleeper-berth time, or a consecutive combination. Short-haul and other applicability rules must be checked.',
              action: 'Verify the complete event stream and any qualifying exception. A missed break in the actual timeline is not cured by changing historical status entries.',
              fixability: 'not-fixable', fixLabel: 'Not fixed by editing', regulation: '49 CFR §395.3(a)(3)(ii)', regulationUrl: url3953
            });
          }
          shiftDrive += duration;
          breakDrive += duration;
          nonDrivingRun = 0;
        } else if (onDuty) {
          // Consecutive non-driving intervals can combine to make the required interruption.
          nonDrivingRun = (gap <= 60_000 ? nonDrivingRun : 0) + duration;
          if (nonDrivingRun >= 30 * 60_000) breakDrive = 0;
        }
        prevEnd = interval.end;
      }

      // The rolling cycle is evaluated at each driving segment using the carrier's configured 24-hour day start.
      let fullLookbackNoted = false;
      for (const interval of intervals.filter(item => item.status === 'DRIVING')) {
        let cursor = interval.start;
        while (cursor < interval.end) {
          const currentPeriodStart = periodStart(cursor, dayStartMinutes);
          const nextBoundary = currentPeriodStart + DAY;
          const chunkEnd = Math.min(interval.end, nextBoundary);
          const windowStart = currentPeriodStart - (cycleDays - 1) * DAY;
          if (windowStart < firstStart - 60_000 && !fullLookbackNoted) {
            fullLookbackNoted = true;
            cycleHistoryMissing.add(driver);
            notes.push(`${driver}: uploaded history starts after part of the selected ${cycleDays}-day cycle window. The cycle total is incomplete; add prior logs before relying on a clear result.`);
          }
          const priorDuty = totalOnDutyBetween(intervals, windowStart, cursor);
          const chunk = chunkEnd - cursor;
          if (priorDuty >= cycleLimitMs || priorDuty + chunk > cycleLimitMs) {
            const crossing = priorDuty >= cycleLimitMs ? cursor : cursor + (cycleLimitMs - priorDuty);
            const key = `CYCLE|${driverKey}|${wallDateKey(crossing)}|${cycleHours}`;
            add(key, {
              severity: 'critical', code: 'ROLLING HOS CYCLE', title: `Possible ${cycleHours}-hour / ${cycleDays}-day cycle exceedance`, driver, when: crossing, sourceFile: interval.sourceFile,
              evidence: `Visible on-duty time in the configured rolling cycle reaches the ${cycleHours}-hour limit while driving continues.`,
              description: `The cycle screen uses the selected ${cycleHours}/${cycleDays} profile and the configured log-day start. It cannot see time missing from this upload or work for another carrier.`,
              action: 'Reconcile the full preceding cycle, verify the carrier’s applicable 60/7 or 70/8 schedule and any qualifying restart, and do not dispatch until the driver has legal hours. Do not edit actual work time to clear the alert.',
              fixability: 'not-fixable', fixLabel: 'Not fixed by editing', regulation: '49 CFR §395.3(b)', regulationUrl: url3953
            });
          }
          cursor = chunkEnd;
        }
      }
    }
    return { notes, cycleHistoryMissing: [...cycleHistoryMissing] };
  }

  function totalOnDutyBetween(intervals, start, end) {
    let total = 0;
    for (const interval of intervals) {
      if (interval.start >= end) break;
      if (!(interval.status === 'DRIVING' || interval.status === 'ON')) continue;
      const left = Math.max(start, interval.start);
      const right = Math.min(end, interval.end);
      if (right > left) total += right - left;
    }
    return total;
  }

  function periodStart(timestamp, dayStartMinutes) {
    const date = new Date(timestamp);
    let start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), Math.floor(dayStartMinutes / 60), dayStartMinutes % 60);
    if (timestamp < start) start -= DAY;
    return start;
  }

  function reconcileSupportDocs(intervalsByDriver, add) {
    const groups = new Map();
    for (const doc of state.supportDocs) {
      if (!doc.driver || doc.ts === null || !doc.hasTime) continue;
      if (/payroll|settlement|weekly pay/i.test(doc.category)) continue;
      const list = intervalsByDriver.get(doc.driver.toLowerCase()) || [];
      const match = list.find(interval => doc.ts >= interval.start && doc.ts < interval.end);
      const mismatch = !match || ['OFF', 'SB', 'PC'].includes(match.status);
      if (!mismatch) continue;
      const key = `${doc.driver.toLowerCase()}|${wallDateKey(doc.ts)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ doc, match });
    }
    for (const [key, rows] of groups) {
      const { doc, match } = rows[0];
      const kinds = [...new Set(rows.map(row => row.doc.category))].join(', ');
      const stateText = match ? `ELD shows ${displayStatus(match.status)}` : 'no matching uploaded status interval';
      add(`SUPPORT-MISMATCH|${key}`, {
        severity: 'review', code: 'SOURCE RECONCILIATION', title: 'Supporting record needs reconciliation', driver: doc.driver, when: doc.ts, sourceFile: doc.sourceFile,
        evidence: `${rows.length} supporting record${rows.length === 1 ? '' : 's'} (${kinds}) fall when ${stateText}. Example: ${doc.reference || doc.description || doc.category}.`,
        description: 'A source document and a duty-status timeline may not line up. This is a review prompt, not proof of falsification; receipts and transaction times can have context or time-zone differences.',
        action: 'Confirm the driver, local time, location, and what the document represents. Match it to dispatch / trip records. Correct the log only if the underlying duty-status entry is actually inaccurate and the driver can verify it.',
        fixability: 'review', fixLabel: 'Verify context first', regulation: '49 CFR §395.11', regulationUrl: url39511
      });
    }
  }

  function renderAll() {
    renderSummary();
    renderIssues();
    renderDrivers();
    renderHomeResults();
    renderLimitations();
    renderImportErrors();
    $('#findingsEmpty').hidden = Boolean(state.report);
    $('#findingsContent').hidden = !state.report;
    $('#driversEmpty').hidden = Boolean(state.report);
    $('#driverTableWrap').hidden = !state.report;
    $('#navFindingCount').textContent = state.report ? String(state.issues.length) : '—';
  }

  function renderSummary() {
    if (!state.report) { resetSummary(); return; }
    const critical = state.issues.filter(issue => issue.severity === 'critical').length;
    const correctable = state.issues.filter(issue => issue.fixability === 'fixable').length;
    $('#statDrivers').textContent = state.report.drivers.toLocaleString();
    $('#statEvents').textContent = state.report.events.toLocaleString();
    $('#statIssues').textContent = state.issues.length.toLocaleString();
    $('#statFixable').textContent = correctable.toLocaleString();
    $('#heroScore').textContent = String(Math.min(24, 8 + state.issues.length)).padStart(2, '0');
    $('#navFindingCount').textContent = String(state.issues.length);
  }

  function resetSummary() {
    $('#statDrivers').textContent = '—'; $('#statEvents').textContent = '—'; $('#statIssues').textContent = '—'; $('#statFixable').textContent = '—'; $('#heroScore').textContent = '—';
  }

  function renderHomeResults() {
    const section = $('#homeResults');
    if (!state.report) { section.hidden = true; return; }
    section.hidden = false;
    const dateRange = state.report.minTime && state.report.maxTime ? `${formatDate(state.report.minTime)} — ${formatDate(state.report.maxTime)}` : 'Date range unavailable';
    $('#homeReportTitle').textContent = `${state.logFiles.length} log file${state.logFiles.length === 1 ? '' : 's'} reviewed`;
    $('#homeReportSub').textContent = `${dateRange} · completed ${formatDateTime(Date.parse(state.report.runAt))}`;
    const critical = state.issues.filter(issue => issue.severity === 'critical').length;
    const high = state.issues.filter(issue => issue.severity === 'high').length;
    const review = state.issues.filter(issue => issue.severity === 'review').length;
    const fixable = state.issues.filter(issue => issue.fixability === 'fixable').length;
    $('#homeReportStatus').innerHTML = [
      `<span class="status-pill"><i class="status-dot"></i>${state.report.drivers} drivers</span>`,
      `<span class="status-pill ${critical ? 'red' : 'green'}"><i class="status-dot"></i>${critical} critical</span>`,
      `<span class="status-pill ${high ? 'amber' : ''}"><i class="status-dot"></i>${high} high</span>`,
      `<span class="status-pill"><i class="status-dot"></i>${review} review</span>`,
      `<span class="status-pill green"><i class="status-dot"></i>${fixable} potentially correctable</span>`
    ].join('');
  }

  function renderLimitations() {
    const lines = [...new Set(state.notes)];
    if (!lines.length) { $('#auditLimitations').innerHTML = ''; $('#auditLimitations').hidden = true; return; }
    $('#auditLimitations').hidden = false;
    $('#auditLimitations').innerHTML = `<strong>Before relying on this screen:</strong> ${lines.map(escapeHTML).join(' ')}`;
  }

  function renderIssues() {
    if (!state.report) return;
    const counts = { all: state.issues.length, critical: 0, high: 0, review: 0, info: 0 };
    state.issues.forEach(issue => { counts[issue.severity] = (counts[issue.severity] || 0) + 1; });
    $('#filterAllCount').textContent = counts.all;
    $('#filterCriticalCount').textContent = counts.critical || 0;
    $('#filterHighCount').textContent = counts.high || 0;
    $('#filterReviewCount').textContent = counts.review || 0;
    $('#filterInfoCount').textContent = counts.info || 0;
    const filtered = state.issues.filter(issue => {
      const filterPass = state.filter === 'all' || issue.severity === state.filter;
      const searchText = `${issue.title} ${issue.driver || ''} ${issue.code || ''} ${issue.description || ''} ${issue.sourceFile || ''}`.toLowerCase();
      return filterPass && (!state.search || searchText.includes(state.search));
    });
    $('#noFilterResults').hidden = filtered.length > 0;
    if (!state.issues.length) {
      $('#issueList').innerHTML = `<div class="empty-state panel"><div class="empty-icon">✓</div><h3>No potential issues found in the supplied fields</h3><p>This does not certify compliance. Review the limitations above and verify the full source records.</p></div>`;
      return;
    }
    $('#issueList').innerHTML = filtered.map(renderIssueCard).join('');
  }

  function renderIssueCard(issue) {
    const severityLabel = { critical: 'Critical', high: 'High', review: 'Review', info: 'Info' }[issue.severity] || 'Review';
    const fixabilityClass = issue.fixability || 'review';
    const meta = [issue.driver ? `<span>◉ ${escapeHTML(issue.driver)}</span>` : '', issue.when ? `<span>◷ ${escapeHTML(formatDateTime(issue.when))}</span>` : '', issue.sourceFile ? `<span>▤ ${escapeHTML(issue.sourceFile)}</span>` : '', issue.count > 1 ? `<span>× ${issue.count} records</span>` : ''].filter(Boolean).join('');
    const ruleLink = issue.regulationUrl ? `<a href="${escapeAttr(issue.regulationUrl)}" target="_blank" rel="noreferrer">${escapeHTML(issue.regulation || 'Rule source')} ↗</a>` : escapeHTML(issue.regulation || 'Internal data-quality check');
    return `<article class="issue-card severity-${escapeAttr(issue.severity)}">
      <div class="issue-main"><span class="issue-rail"></span><div class="issue-content">
        <div class="issue-head"><div class="issue-title-wrap"><div class="issue-kicker"><span class="severity-badge ${escapeAttr(issue.severity)}">${severityLabel}</span><span>${escapeHTML(issue.code || 'AUDIT FINDING')}</span></div><h3>${escapeHTML(issue.title)}</h3><div class="issue-meta">${meta}</div></div><div class="issue-right"><span class="fixability ${escapeAttr(fixabilityClass)}">${escapeHTML(issue.fixLabel || 'Verify first')}</span></div></div>
        <p class="issue-desc">${escapeHTML(issue.description || '')}</p>
      </div></div>
      <div class="issue-detail"><div class="detail-block"><div class="detail-label">Evidence in uploaded file</div><div class="detail-text issue-evidence">${escapeHTML(issue.evidence || 'No additional event details.')}</div></div><div class="detail-block"><div class="detail-label">Recommended next step · ${ruleLink}</div><div class="detail-text">${escapeHTML(issue.action || '')}</div></div></div>
    </article>`;
  }

  function renderDrivers() {
    if (!state.report) return;
    const groups = groupBy(state.records, record => record.driver.toLowerCase());
    const rows = [...groups.entries()].map(([key, records]) => {
      const driver = records[0].driver;
      const times = records.map(record => record.ts).sort((a, b) => a - b);
      const relevant = state.issues.filter(issue => (issue.driver || '').toLowerCase() === key || (issue.driver === 'Unidentified Driver' && /unidentified|unassigned/i.test(driver)));
      const certAvailable = records.some(record => record.certified !== null);
      const certFalse = records.some(record => record.certified === false);
      const certIncomplete = records.some(record => record.certified === null);
      const certText = !certAvailable ? 'Not in export' : certFalse ? 'Needs certification review' : certIncomplete ? 'Partially supplied' : 'No explicit false flag';
      const status = relevant.some(issue => issue.severity === 'critical') ? ['Action needed', 'bad'] : relevant.some(issue => issue.severity === 'high') ? ['Priority review', 'warn'] : relevant.length ? ['Review', 'warn'] : ['No flags', ''];
      return { driver, records, times, relevant, certText, status };
    }).sort((a, b) => b.relevant.length - a.relevant.length || a.driver.localeCompare(b.driver));
    $('#driverTableCount').textContent = `${rows.length} profile${rows.length === 1 ? '' : 's'}`;
    $('#driverTableBody').innerHTML = rows.map(row => `<tr>
      <td class="driver-name-cell">${escapeHTML(row.driver)}<span class="driver-id-sub">${escapeHTML(row.records[0].vehicle || 'Vehicle not supplied')}</span></td>
      <td>${row.records.length.toLocaleString()}</td>
      <td>${escapeHTML(formatDate(row.times[0]))} — ${escapeHTML(formatDate(row.times[row.times.length - 1]))}</td>
      <td>${escapeHTML(row.certText)}</td>
      <td>${row.relevant.length ? `<b>${row.relevant.length}</b>` : '0'}</td>
      <td><span class="table-status ${row.status[1]}"><i class="status-dot"></i>${escapeHTML(row.status[0])}</span></td>
    </tr>`).join('');
  }

  function renderFileLists() {
    const logs = state.logFiles.map(file => `${escapeHTML(file.name)} <span>(${file.count} rows${file.bad ? ` · ${file.bad} skipped` : ''})</span>`);
    const logList = $('#logFileList');
    if (logs.length) { logList.hidden = false; logList.innerHTML = logs.join('<br>'); } else logList.hidden = true;
    const supports = state.supportFiles.map(file => `${escapeHTML(file.name)} (${file.count} records)`);
    const supportList = $('#supportFileList');
    if (supports.length) { supportList.hidden = false; supportList.innerHTML = supports.join('<br>'); } else supportList.hidden = true;
  }

  function renderImportErrors() {
    // Import failures are also represented in the report issue list after an audit.
  }

  function exportJson() {
    if (!state.report) { showToast('Run an audit before exporting.', 'error'); return; }
    const payload = {
      generatedAt: state.report.runAt,
      auditProfile: { operation: state.config.operation, cycleHours: state.config.cycleHours, logDayStart: state.config.dayStart },
      summary: { drivers: state.report.drivers, eventRows: state.report.events, intervalsScreened: state.report.intervalCount, supportingRecords: state.report.supportCount, findings: state.issues.length },
      limitations: state.notes,
      importedFiles: [...state.logFiles, ...state.supportFiles].map(file => ({ name: file.name, rowsImported: file.count, rowsSkipped: file.bad || 0 })),
      findings: state.issues.map(({ key, ...issue }) => issue)
    };
    downloadText(`eld-audit-report-${dateStamp()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  }

  function exportIssuesCsv() {
    if (!state.report) { showToast('Run an audit before exporting.', 'error'); return; }
    const headers = ['severity', 'code', 'title', 'driver', 'time', 'source_file', 'evidence', 'description', 'recommended_action', 'fixability', 'regulation'];
    const rows = state.issues.map(issue => [issue.severity, issue.code, issue.title, issue.driver, issue.when ? formatDateTime(issue.when) : '', issue.sourceFile, issue.evidence, issue.description, issue.action, issue.fixLabel, issue.regulation]);
    const csv = [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
    downloadText(`eld-audit-findings-${dateStamp()}.csv`, csv, 'text/csv');
  }

  function runDemo() {
    if (state.records.length || state.supportDocs.length || state.deviceEvents.length) clearSession(false);
    state.queue = [
      { kind: 'logs', fileName: 'sample-eld-events.csv', text: DEMO_CSV },
      { kind: 'support', fileName: 'sample-supporting-records.csv', text: DEMO_SUPPORT }
    ];
    state.queueIndex = 0;
    processQueue();
    showToast('Loading the sample ELD and supporting-record audit…', 'success');
  }

  function clearSession(ask = true) {
    if (ask && (state.records.length || state.supportDocs.length) && !window.confirm('Clear all files and findings from this browser session?')) return;
    state.records = []; state.supportDocs = []; state.deviceEvents = []; state.logFiles = []; state.supportFiles = [];
    state.badRows = []; state.importErrors = []; state.issues = []; state.notes = []; state.report = null;
    state.queue = []; state.queueIndex = 0; state.pendingMapping = null; state.importing = false;
    $('#fileInput').value = ''; $('#supportFileInput').value = '';
    $('#mappingModal').hidden = true;
    renderFileLists(); renderAll();
    showPage('home');
    showToast('Audit session cleared. No uploaded data is retained.', 'success');
  }

  function resetSessionForDemo() {
    state.records = []; state.supportDocs = []; state.deviceEvents = []; state.logFiles = []; state.supportFiles = [];
    state.badRows = []; state.importErrors = []; state.issues = []; state.notes = []; state.report = null;
    renderFileLists(); renderAll();
  }

  function downloadText(name, text, type) {
    const blob = new Blob([text], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function groupBy(items, keyFn) {
    const result = new Map();
    for (const item of items) {
      const key = keyFn(item);
      if (!result.has(key)) result.set(key, []);
      result.get(key).push(item);
    }
    return result;
  }

  function displayStatus(status) {
    return ({ OFF: 'OFF duty', SB: 'sleeper berth', PC: 'personal conveyance/off duty', ON: 'on-duty not driving', DRIVING: 'DRIVING' })[status] || status;
  }
  function wallDateKey(timestamp) {
    const date = new Date(timestamp);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }
  function formatDate(timestamp) {
    if (!Number.isFinite(Number(timestamp))) return '—';
    const date = new Date(Number(timestamp));
    return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: '2-digit', timeZone: 'UTC' }).format(date);
  }
  function formatDateTime(timestamp) {
    if (!Number.isFinite(Number(timestamp))) return '—';
    const date = new Date(Number(timestamp));
    return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'UTC' }).format(date);
  }
  function formatDuration(ms) {
    const minutes = Math.max(0, Math.round(ms / 60_000));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return hours ? `${hours}h ${String(rest).padStart(2, '0')}m` : `${rest}m`;
  }
  function dateStamp() { return new Date().toISOString().slice(0, 10); }
  function csvCell(value) { return `"${String(value ?? '').replace(/"/g, '""')}"`; }
  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }
  function escapeAttr(value) { return escapeHTML(value).replace(/`/g, '&#96;'); }
  let toastTimer = null;
  function showToast(message, kind = '') {
    const toast = $('#toast'); toast.textContent = message; toast.className = `toast show ${kind}`;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.className = 'toast'; }, 3200);
  }

  const url3953 = 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.3';
  const url3958 = 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.8';
  const url39511 = 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.11';
  const url39530 = 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-B/section-395.30';
  const url39532 = 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-B/section-395.32';

  // Expose no uploaded content globally; all processing remains in this browser tab.
  init();
})();
