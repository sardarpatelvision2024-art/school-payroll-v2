const STORAGE_KEY = 'school_payroll_v2_data';

// Optional: Replace with your Firebase project config for Mobile + PC cloud sync
const FIREBASE_CONFIG = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID'
};

const CLOUD_COLLECTION = 'payroll_v2';
const CLOUD_DOC_ID = 'sardar_patel_vidhyalay';

const defaultData = {
  staff: [
    { id: 1, name: 'Rameshbhai Patel', role: 'Principal', dept: 'Admin', basic: 42000, allow: 8000, deduct: 2000, bank: 'SBIN0001234', status: 'Active' },
    { id: 2, name: 'Nileshbhai Desai', role: 'Physics Teacher', dept: 'Science', basic: 28000, allow: 4000, deduct: 1200, bank: 'SBIN0005678', status: 'Active' },
    { id: 3, name: 'Priyaben Shah', role: 'Clerk', dept: 'Office', basic: 18000, allow: 2000, deduct: 800, bank: 'BOB0009876', status: 'Active' }
  ],
  attendance: {}, // { '2026-12': { staffId: { absent: 0, advance: 0 } } }
  payroll: {}     // { '2026-12': [ { staffId, name, role, gross, lwp, pf, advance, net, daysInMonth, absent } ] }
};

function isFirebaseReady() {
  return Boolean(
    window.firebase &&
    FIREBASE_CONFIG.apiKey &&
    FIREBASE_CONFIG.apiKey !== 'YOUR_API_KEY' &&
    FIREBASE_CONFIG.projectId &&
    FIREBASE_CONFIG.projectId !== 'YOUR_PROJECT_ID'
  );
}

let cloudDb = null;
if (isFirebaseReady()) {
  if (!firebase.apps.length) {
    firebase.initializeApp(FIREBASE_CONFIG);
  }
  cloudDb = firebase.firestore();
}

function normalizeDB(parsed) {
  const base = structuredClone(defaultData);
  if (!parsed || typeof parsed !== 'object') return base;
  return {
    staff: Array.isArray(parsed.staff) ? parsed.staff : base.staff,
    attendance: parsed.attendance && typeof parsed.attendance === 'object' ? parsed.attendance : {},
    payroll: parsed.payroll && typeof parsed.payroll === 'object' ? parsed.payroll : {}
  };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeDB(JSON.parse(raw)) : structuredClone(defaultData);
  } catch {
    return structuredClone(defaultData);
  }
}

let db = loadDB();

function saveDB() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  if (!cloudDb) return;
  cloudDb.collection(CLOUD_COLLECTION).doc(CLOUD_DOC_ID)
    .set(db, { merge: true })
    .catch(err => console.error('Cloud sync failed:', err));
}

async function syncFromCloud() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  if (!cloudDb) return;
  try {
    const ref = cloudDb.collection(CLOUD_COLLECTION).doc(CLOUD_DOC_ID);
    const snap = await ref.get();
    if (snap.exists) {
      db = normalizeDB(snap.data());
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } else {
      await ref.set(db);
    }
  } catch (err) {
    console.error('Cloud load failed, using local cache:', err);
  }
}

function curMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function countSundays(ym) {
  const [y, m] = ym.split('-').map(Number);
  const total = daysInMonth(ym);
  let sun = 0;
  for (let d = 1; d <= total; d++) {
    if (new Date(y, m - 1, d).getDay() === 0) sun++;
  }
  return sun;
}

function inr(n) {
  return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
}

// Login / Logout
const loginView = document.getElementById('loginView');
const appView = document.getElementById('appView');

document.getElementById('btnLogin').onclick = async () => {
  const u = document.getElementById('loginUser').value.trim();
  const p = document.getElementById('loginPass').value.trim();
  if (u === 'admin' && p === '1234') {
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');
    await initApp();
  } else {
    alert('Invalid username or password (use admin / 1234)');
  }
};

document.getElementById('btnLogout').onclick = () => {
  appView.classList.add('hidden');
  loginView.classList.remove('hidden');
};

// Export / Import JSON Backup
document.getElementById('btnExportBackup').onclick = () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `school-payroll-backup-${curMonthStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

const importFileInput = document.getElementById('importJsonFile');
const btnImportBackup = document.getElementById('btnImportBackup');
if (btnImportBackup && importFileInput) {
  btnImportBackup.onclick = () => importFileInput.click();
  importFileInput.onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.staff)) {
        return alert('Invalid backup JSON: missing staff array.');
      }
      if (!confirm('Replace current payroll data with this JSON backup?')) return;
      db = normalizeDB(parsed);
      saveDB();
      renderDashboard();
      renderStaff();
      renderAttendance();
      renderPayroll();
      initSlips();
      alert('JSON backup imported successfully!');
    } catch (err) {
      alert('Failed to import JSON: ' + err.message);
    } finally {
      e.target.value = '';
    }
  };
}

// Navigation
function switchTab(tab) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('main > section').forEach(s => s.classList.toggle('hidden', s.id !== `tab-${tab}`));
  if (tab === 'dashboard') renderDashboard();
  if (tab === 'staff') renderStaff();
  if (tab === 'attendance') renderAttendance();
  if (tab === 'payroll') renderPayroll();
  if (tab === 'slips') initSlips();
}

document.querySelectorAll('nav button').forEach(btn => {
  btn.onclick = () => switchTab(btn.dataset.tab);
});

async function initApp() {
  const m = curMonthStr();
  document.getElementById('dashMonth').value = m;
  document.getElementById('attMonth').value = m;
  document.getElementById('payMonth').value = m;
  document.getElementById('dashMonth').onchange = renderDashboard;
  document.getElementById('attMonth').onchange = renderAttendance;
  document.getElementById('payMonth').onchange = renderPayroll;
  await syncFromCloud();
  renderDashboard();
}

// Dashboard
function renderDashboard() {
  const m = document.getElementById('dashMonth').value || curMonthStr();
  const active = db.staff.filter(s => s.status === 'Active');
  const attMap = db.attendance[m] || {};
  const payRows = db.payroll[m] || [];

  const totalGross = payRows.length
    ? payRows.reduce((s, r) => s + r.gross, 0)
    : active.reduce((s, x) => s + Number(x.basic) + Number(x.allow), 0);

  const totalAdvance = active.reduce((s, x) => s + Number(attMap[x.id]?.advance || 0), 0);
  const totalNet = payRows.length
    ? payRows.reduce((s, r) => s + r.net, 0)
    : active.reduce((s, x) => s + (Number(x.basic) + Number(x.allow) - Number(x.deduct) - Number(attMap[x.id]?.advance || 0)), 0);

  document.getElementById('kpiStaff').textContent = active.length;
  document.getElementById('kpiGross').textContent = inr(totalGross);
  document.getElementById('kpiNet').textContent = inr(totalNet);
  document.getElementById('kpiAdvance').textContent = inr(totalAdvance);

  // Attendance Ring
  const totalDays = daysInMonth(m);
  const sundays = countSundays(m);
  const absentSum = active.reduce((s, x) => s + Number(attMap[x.id]?.absent || 0), 0);
  const totalStaffDays = Math.max(1, active.length * totalDays);
  const presentSum = Math.max(0, active.length * totalDays - absentSum - active.length * sundays);
  const pct = Math.round(((active.length * totalDays - absentSum) / totalStaffDays) * 100);
  const deg = Math.round((pct / 100) * 360);

  document.getElementById('attPct').textContent = `${pct}%`;
  document.getElementById('attRing').style.background = `conic-gradient(#6f9ee8 0deg, #6f9ee8 ${deg}deg, #edf1f5 ${deg}deg)`;
  document.getElementById('keyPresent').textContent = presentSum;
  document.getElementById('keyAbsent').textContent = absentSum;
  document.getElementById('keySunday').textContent = sundays;

  // Payroll Chart
  const chart = document.getElementById('payrollChart');
  const months = Object.keys(db.payroll).sort().slice(-6);
  if (!months.length) {
    chart.innerHTML = `<div class="chart-empty">No payroll generated yet. Go to Generate Payroll tab.</div>`;
  } else {
    const maxVal = Math.max(...months.map(k => db.payroll[k].reduce((s, r) => s + r.gross, 0)), 1);
    chart.innerHTML = months.map(k => {
      const g = db.payroll[k].reduce((s, r) => s + r.gross, 0);
      const n = db.payroll[k].reduce((s, r) => s + r.net, 0);
      return `<div class="chart-group">
        <div class="chart-bars">
          <div class="chart-bar" style="height:${Math.max(4, (g / maxVal) * 100)}%" title="Gross: ${inr(g)}"></div>
          <div class="chart-bar net" style="height:${Math.max(4, (n / maxVal) * 100)}%" title="Net: ${inr(n)}"></div>
        </div>
        <span class="chart-label">${k.slice(5)}/${k.slice(2,4)}</span>
      </div>`;
    }).join('');
  }

  // Mini staff table
  document.getElementById('dashStaffBody').innerHTML = db.staff.slice(0, 5).map(s => `
    <tr>
      <td>${s.name}</td>
      <td>${s.role}</td>
      <td>${inr(s.basic)}</td>
      <td><span class="${s.status === 'Active' ? 'status-active' : 'status-inactive'}">${s.status}</span></td>
    </tr>
  `).join('');
}

// Staff CRUD
const formPanel = document.getElementById('staffFormPanel');
document.getElementById('btnAddStaffToggle').onclick = () => {
  document.getElementById('editStaffId').value = '';
  document.getElementById('staffFormTitle').textContent = 'Add Employee';
  ['sName', 'sRole', 'sDept', 'sBank'].forEach(id => document.getElementById(id).value = '');
  ['sBasic', 'sAllow', 'sDeduct'].forEach(id => document.getElementById(id).value = 0);
  document.getElementById('sStatus').value = 'Active';
  formPanel.classList.remove('hidden');
};
document.getElementById('btnCancelStaff').onclick = () => formPanel.classList.add('hidden');

document.getElementById('btnSaveStaff').onclick = () => {
  const name = document.getElementById('sName').value.trim();
  const basic = Number(document.getElementById('sBasic').value) || 0;
  if (!name) return alert('Name is required!');
  const obj = {
    id: Number(document.getElementById('editStaffId').value) || Date.now(),
    name,
    role: document.getElementById('sRole').value.trim() || 'Staff',
    dept: document.getElementById('sDept').value.trim() || 'General',
    basic,
    allow: Number(document.getElementById('sAllow').value) || 0,
    deduct: Number(document.getElementById('sDeduct').value) || 0,
    bank: document.getElementById('sBank').value.trim(),
    status: document.getElementById('sStatus').value
  };
  const idx = db.staff.findIndex(s => s.id === obj.id);
  if (idx >= 0) db.staff[idx] = obj;
  else db.staff.push(obj);
  saveDB();
  formPanel.classList.add('hidden');
  renderStaff();
};

function renderStaff() {
  document.getElementById('staffTableBody').innerHTML = db.staff.map(s => `
    <tr>
      <td>#${s.id.toString().slice(-4)}</td>
      <td><b>${s.name}</b></td>
      <td>${s.role}</td>
      <td>${inr(s.basic)}</td>
      <td>${inr(s.allow)}</td>
      <td>${inr(s.deduct)}</td>
      <td><span class="${s.status === 'Active' ? 'status-active' : 'status-inactive'}">${s.status}</span></td>
      <td class="actions">
        <button class="secondary" style="padding:5px 9px;font-size:12px" onclick="editStaff(${s.id})">Edit</button>
        <button class="danger" style="padding:5px 9px;font-size:12px" onclick="deleteStaff(${s.id})">Delete</button>
      </td>
    </tr>
  `).join('');
}

window.editStaff = (id) => {
  const s = db.staff.find(x => x.id === id);
  if (!s) return;
  document.getElementById('editStaffId').value = s.id;
  document.getElementById('staffFormTitle').textContent = 'Edit Employee';
  document.getElementById('sName').value = s.name;
  document.getElementById('sRole').value = s.role;
  document.getElementById('sDept').value = s.dept;
  document.getElementById('sBasic').value = s.basic;
  document.getElementById('sAllow').value = s.allow;
  document.getElementById('sDeduct').value = s.deduct;
  document.getElementById('sBank').value = s.bank || '';
  document.getElementById('sStatus').value = s.status;
  formPanel.classList.remove('hidden');
};

window.deleteStaff = (id) => {
  if (!confirm('Delete this staff record?')) return;
  db.staff = db.staff.filter(s => s.id !== id);
  saveDB();
  renderStaff();
};

// Attendance
function renderAttendance() {
  const m = document.getElementById('attMonth').value || curMonthStr();
  const totalDays = daysInMonth(m);
  const attMap = db.attendance[m] || {};
  const active = db.staff.filter(s => s.status === 'Active');

  document.getElementById('attTableBody').innerHTML = active.map(s => {
    const ab = Number(attMap[s.id]?.absent || 0);
    const adv = Number(attMap[s.id]?.advance || 0);
    return `<tr>
      <td><b>${s.name}</b></td>
      <td>${s.role}</td>
      <td>${totalDays - ab} / ${totalDays}</td>
      <td><input type="number" min="0" max="${totalDays}" value="${ab}" data-id="${s.id}" data-field="absent" style="max-width:95px"></td>
      <td><input type="number" min="0" value="${adv}" data-id="${s.id}" data-field="advance" style="max-width:120px"></td>
    </tr>`;
  }).join('');
}

document.getElementById('btnSaveAttendance').onclick = () => {
  const m = document.getElementById('attMonth').value || curMonthStr();
  if (!db.attendance[m]) db.attendance[m] = {};
  document.querySelectorAll('#attTableBody input').forEach(inp => {
    const id = inp.dataset.id;
    const field = inp.dataset.field;
    if (!db.attendance[m][id]) db.attendance[m][id] = { absent: 0, advance: 0 };
    db.attendance[m][id][field] = Number(inp.value) || 0;
  });
  saveDB();
  alert(`Attendance & Advances saved for ${m}!`);
  renderAttendance();
};

// Payroll
document.getElementById('btnRunPayroll').onclick = () => {
  const m = document.getElementById('payMonth').value || curMonthStr();
  const totalDays = daysInMonth(m);
  const attMap = db.attendance[m] || {};
  const active = db.staff.filter(s => s.status === 'Active');

  db.payroll[m] = active.map(s => {
    const gross = Number(s.basic) + Number(s.allow);
    const absent = Number(attMap[s.id]?.absent || 0);
    const advance = Number(attMap[s.id]?.advance || 0);
    const lwp = Math.round((gross / totalDays) * absent);
    const pf = Number(s.deduct) || 0;
    const net = Math.max(0, gross - lwp - pf - advance);
    return {
      staffId: s.id, name: s.name, role: s.role, dept: s.dept, bank: s.bank || '-',
      basic: Number(s.basic), allow: Number(s.allow), gross, lwp, pf, advance, net,
      daysInMonth: totalDays, absent
    };
  });
  saveDB();
  renderPayroll();
};

function renderPayroll() {
  const m = document.getElementById('payMonth').value || curMonthStr();
  const rows = db.payroll[m] || [];
  const tbody = document.getElementById('payrollTableBody');
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted">No payroll calculated for ${m} yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td><b>${r.name}</b></td>
      <td>${inr(r.gross)}</td>
      <td>${inr(r.lwp)}</td>
      <td>${inr(r.pf)}</td>
      <td>${inr(r.advance)}</td>
      <td><b style="color:var(--green)">${inr(r.net)}</b></td>
      <td><button class="secondary" style="padding:5px 9px;font-size:12px" onclick="openSlip('${m}', ${r.staffId})">View Slip</button></td>
    </tr>
  `).join('');
}

window.openSlip = (m, staffId) => {
  switchTab('slips');
  document.getElementById('slipMonthSelect').value = m;
  populateSlipStaff(m);
  document.getElementById('slipStaffSelect').value = staffId;
  renderSlip();
};

// Slips
function initSlips() {
  const mSel = document.getElementById('slipMonthSelect');
  const months = Object.keys(db.payroll).sort().reverse();
  if (!months.length) {
    mSel.innerHTML = '<option value="">No payroll</option>';
    document.getElementById('slipStaffSelect').innerHTML = '';
    document.getElementById('slipPreview').innerHTML = '<p class="muted">First calculate payroll in the <b>Generate Payroll</b> tab.</p>';
    return;
  }
  mSel.innerHTML = months.map(m => `<option value="${m}">${m}</option>`).join('');
  mSel.onchange = () => { populateSlipStaff(mSel.value); renderSlip(); };
  document.getElementById('slipStaffSelect').onchange = renderSlip;
  populateSlipStaff(months[0]);
  renderSlip();
}

function populateSlipStaff(m) {
  const rows = db.payroll[m] || [];
  document.getElementById('slipStaffSelect').innerHTML = rows.map(r => `<option value="${r.staffId}">${r.name}</option>`).join('');
}

function renderSlip() {
  const m = document.getElementById('slipMonthSelect').value;
  const sid = Number(document.getElementById('slipStaffSelect').value);
  const r = (db.payroll[m] || []).find(x => x.staffId === sid);
  const box = document.getElementById('slipPreview');
  if (!r) { box.innerHTML = '<p class="muted">No slip found.</p>'; return; }

  box.innerHTML = `
    <div class="slip-box">
      <div class="slip-header">
        <h2>SARDAR PATEL VIDHYALAY</h2>
        <div class="muted">Piplag / Nadiad • Salary Slip for <b>${m}</b></div>
      </div>
      <div class="slip-meta">
        <div><b>Employee Name:</b> ${r.name}</div>
        <div><b>Designation:</b> ${r.role}</div>
        <div><b>Department:</b> ${r.dept}</div>
        <div><b>Bank A/c:</b> ${r.bank}</div>
        <div><b>Total Days:</b> ${r.daysInMonth}</div>
        <div><b>Absent (LWP):</b> ${r.absent}</div>
      </div>
      <table class="slip-table">
        <thead>
          <tr><th>Earnings</th><th>Amount (₹)</th><th>Deductions</th><th>Amount (₹)</th></tr>
        </thead>
        <tbody>
          <tr><td>Basic Salary</td><td>${inr(r.basic)}</td><td>PF / Prof. Tax</td><td>${inr(r.pf)}</td></tr>
          <tr><td>Allowances (DA/HRA)</td><td>${inr(r.allow)}</td><td>LWP Deduction</td><td>${inr(r.lwp)}</td></tr>
          <tr><td></td><td></td><td>Salary Advance</td><td>${inr(r.advance)}</td></tr>
          <tr><th>Total Gross</th><th>${inr(r.gross)}</th><th>Total Deductions</th><th>${inr(r.pf + r.lwp + r.advance)}</th></tr>
        </tbody>
      </table>
      <div class="slip-net">
        <span>NET SALARY PAYABLE</span>
        <span>${inr(r.net)}</span>
      </div>
      <div class="slip-sign">
        <span>Employee Signature</span>
        <span>Principal / Authorized Signatory</span>
      </div>
    </div>
  `;
}
