/* ════════════════════════════════════════════════════
   CONSULTORIO MÉDICO — LÓGICA PRINCIPAL
   Archivo: js/app.js
════════════════════════════════════════════════════ */

'use strict';

/* ═══════════════════════════════
   CONSTANTES
═══════════════════════════════ */
const DOCTOR_DEFAULT = {
  nombre: 'Dr. Carlos Andrés Mendoza Rojas',
  cmp: 'CMP 097966',
  ruc: '10467573581',
  especialidad: 'Médico General',
  tel: '',
  email: '',
  dir: 'Consultorio Médico — Lima, Perú',
  firma: 'Dr. Carlos Andrés Mendoza Rojas — CMP 097966 — Médico General'
};

const COLORS = [
  '#2563EB','#059669','#D97706','#DC2626','#7C3AED',
  '#DB2777','#0891B2','#0D9488','#4f46e5','#ea580c'
];

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
               'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

const SEVI = {
  leve:     'b-leve 🟢 Leve',
  moderado: 'b-moderado 🟡 Moderado',
  grave:    'b-grave 🟠 Grave',
  critico:  'b-critico 🔴 Crítico'
};

// Opciones de indicaciones para medicamentos
const IND_OPTIONS = [
  'Antes de los alimentos',
  'Con los alimentos',
  'Después de los alimentos',
  'En ayunas',
  'Al acostarse',
  'Al despertar',
  'Con bastante agua',
  'Sin masticar'
];

// Vías de administración
const VIA_OPTIONS = [
  { label: 'Oral (V.O.)', val: 'V.O.' },
  { label: 'Inyectable (I.M.)', val: 'I.M.' },
  { label: 'Intravenoso (I.V.)', val: 'I.V.' },
  { label: 'Tópico', val: 'Tópico' },
  { label: 'Sublingual', val: 'Sublingual' },
  { label: 'Inhalado', val: 'Inhalado' },
  { label: 'Ocular', val: 'Ocular' }
];

// Los enlaces de videollamada ahora se ingresan manualmente por el médico

/* ═══════════════════════════════
   ESTADO GLOBAL
═══════════════════════════════ */
let S = loadState();
let currentPacId     = null;
let sevSelected      = 'leve';
let atenderPacId     = null;
let medsConsulta     = [];
let atencionTipo     = 'sincita';
let finPeriodo       = 'dia';
let recPeriodo       = 'dia';
let boletaPeriodo    = 'dia';
let boletaActualId   = null;
let consultaInicioHora = null;
let pacPage          = 0;
let autoSaveTimer    = null;
let cloudSyncTimer   = null;
let lastSyncOk       = false;
let meetLinkActual   = '';
let imagenesConsulta = [];      // imágenes/laboratorio adjuntas a la consulta actual
let jarvisEscuchando  = false;
let jarvisRecognition = null;
let jarvisPermisoConcedido = false; // evita re-pedir el micrófono cada vez
let jarvisVozDesbloqueada  = false;
let jarvisBrillo = 100; // % — brillo visual de la app (no del monitor físico)
let jarvisVolumen = 100; // % — volumen de la música que reproduce Jarvis

/* ═══════════════════════════════
   STORAGE
═══════════════════════════════ */
function loadState() {
  const DEFAULT = {
    loggedIn: false,
    doctor: { ...DOCTOR_DEFAULT },
    pacientes: [],
    papelera: [],
    historial: [],
    recetas: [],
    recetasDocs: [],
    citas: [],
    cobros: [],
    boletas: [],
    actividad: [],
    boletaSeq: 1,
    cloudKey: '',
    cloudBin: '',
    firebaseDocId: '',
    prefs: { jarvis: true, jarvisWake: false }
  };
  try {
    const raw = localStorage.getItem('mendoza_clinic_v4');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT, ...parsed,
        doctor: { ...DEFAULT.doctor, ...(parsed.doctor || {}) },
        prefs:      { ...DEFAULT.prefs, ...(parsed.prefs || {}) },
        pacientes:  Array.isArray(parsed.pacientes)  ? parsed.pacientes  : [],
        papelera:   Array.isArray(parsed.papelera)   ? parsed.papelera   : [],
        historial:  Array.isArray(parsed.historial)  ? parsed.historial  : [],
        recetas:    Array.isArray(parsed.recetas)    ? parsed.recetas    : [],
        recetasDocs:Array.isArray(parsed.recetasDocs)? parsed.recetasDocs: [],
        citas:      Array.isArray(parsed.citas)      ? parsed.citas      : [],
        cobros:     Array.isArray(parsed.cobros)     ? parsed.cobros     : [],
        boletas:    Array.isArray(parsed.boletas)    ? parsed.boletas    : [],
        actividad:  Array.isArray(parsed.actividad)  ? parsed.actividad  : [],
      };
    }
  } catch (e) { console.warn('Estado corrupto:', e); }
  return DEFAULT;
}

function save() {
  localStorage.setItem('mendoza_clinic_v4', JSON.stringify(S));
  
  if (window.firebaseDB && S.firebaseDocId) {
    window.firebaseSetDoc(window.firebaseDoc(window.firebaseDB, 'sistema', S.firebaseDocId), S)
      .catch(e => console.warn('Error guardando en Firebase:', e));
  }
  
  triggerAutoSave();
}

function triggerAutoSave() {
  const badge = document.getElementById('autosave-badge');
  if (badge) {
    badge.classList.add('saving');
    badge.innerHTML = '<i class="fas fa-circle-notch fa-spin" style="font-size:8px"></i> Guardando...';
  }
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    if (badge) {
      badge.classList.remove('saving');
      badge.innerHTML = '<i class="fas fa-check" style="font-size:8px"></i> Guardado automático';
    }
    if (S.cloudKey && S.cloudBin) syncToCloud();
  }, 800);
}

/* ═══════════════════════════════
   CONSULTA VIRTUAL — ENLACE MANUAL
   El médico pega su propio enlace (Meet, Zoom, WhatsApp, etc.)
═══════════════════════════════ */
function actualizarMeetManual() {
  const input = document.getElementById('v-meet-link');
  meetLinkActual = input ? input.value.trim() : '';
  const openBtn = document.getElementById('meet-link-open');
  if (openBtn) openBtn.href = meetLinkActual || '#';
}

function copiarMeetLink() {
  const url = document.getElementById('v-meet-link')?.value.trim();
  if (!url) { toast('Pega primero el enlace de la videollamada', 'error'); return; }
  navigator.clipboard.writeText(url).then(() => toast('Enlace copiado al portapapeles', 'success'));
}

/* ═══════════════════════════════
   CLOUD — JSONBIN
═══════════════════════════════ */
async function syncToCloud() {
  if (!S.cloudKey || !S.cloudBin) return false;
  updateCloudUI('syncing');
  try {
    const r = await fetch(`https://api.jsonbin.io/v3/b/${S.cloudBin}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Master-Key': S.cloudKey,
        'X-Bin-Versioning': 'false'
      },
      body: JSON.stringify(S)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    lastSyncOk = true;
    updateCloudUI('ok');
    return true;
  } catch (e) {
    lastSyncOk = false;
    updateCloudUI('err');
    return false;
  }
}

async function loadFromCloud() {
  if (!S.cloudKey || !S.cloudBin) return false;
  updateCloudUI('syncing');
  try {
    const r = await fetch(`https://api.jsonbin.io/v3/b/${S.cloudBin}/latest`, {
      headers: { 'X-Master-Key': S.cloudKey }
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const remote = j.record;
    if (remote && remote.pacientes) {
      const key = S.cloudKey, bin = S.cloudBin;
      S = remote;
      S.cloudKey = key;
      S.cloudBin = bin;
      localStorage.setItem('mendoza_clinic_v4', JSON.stringify(S));
    }
    lastSyncOk = true;
    updateCloudUI('ok');
    return true;
  } catch (e) {
    lastSyncOk = false;
    updateCloudUI('err');
    return false;
  }
}

function updateCloudUI(state) {
  const states = {
    ok:      { dot: 'ok',      lbl: 'Sincronizado',    btnClass: 'ok',      btnLbl: 'Nube ✓',      status: '✓ Conectado y sincronizado' },
    err:     { dot: 'err',     lbl: 'Error sync',      btnClass: 'err',     btnLbl: 'Error',       status: '✗ Error — verifica API Key y BIN ID' },
    syncing: { dot: 'syncing', lbl: 'Sincronizando...', btnClass: 'syncing', btnLbl: 'Syncing...', status: '⟳ Sincronizando...' },
    local:   { dot: '',        lbl: 'Local',           btnClass: '',        btnLbl: 'Local',       status: 'Sin conexión configurada' }
  };
  const st = states[state] || states.local;
  const set = (id, val, prop = 'textContent') => { const el = document.getElementById(id); if (el) el[prop] = val; };
  const dot = document.getElementById('sync-dot');
  if (dot) dot.className = 'sync-dot ' + (st.dot || '');
  set('sync-label', st.lbl);
  const btn = document.getElementById('cloud-btn');
  if (btn) btn.className = 'cloud-btn ' + (st.btnClass || '');
  set('cloud-btn-label', st.btnLbl);
  set('cloud-status-lbl', st.status);
}

async function conectarJSONBin() {
  const key = document.getElementById('cfg-jsonbin-key').value.trim();
  const bin = document.getElementById('cfg-jsonbin-bin').value.trim();
  if (!key || !bin) { toast('Ingresa tu API Key y BIN ID', 'error'); return; }
  S.cloudKey = key; S.cloudBin = bin;
  localStorage.setItem('mendoza_clinic_v4', JSON.stringify(S));
  toast('Conectando...', 'info');
  const ok = await loadFromCloud();
  if (ok) {
    toast('¡Conectado! Datos cargados desde la nube', 'success');
    refreshAllViews();
    startCloudAutoSync();
  } else {
    const pushed = await syncToCloud();
    if (pushed) { toast('Conectado y datos subidos a la nube', 'success'); startCloudAutoSync(); }
    else toast('Error de conexión — verifica los datos', 'error');
  }
}

function desconectarJSONBin() {
  S.cloudKey = ''; S.cloudBin = ''; save();
  updateCloudUI('local');
  if (cloudSyncTimer) { clearInterval(cloudSyncTimer); cloudSyncTimer = null; }
  toast('Desconectado de la nube', 'warn');
}

async function syncNow() {
  if (!S.cloudKey || !S.cloudBin) { toast('No hay base de datos configurada. Ve a Configuración', 'warn'); return; }
  toast('Sincronizando...', 'info');
  const ok = await syncToCloud();
  toast(ok ? 'Sincronizado correctamente' : 'Error al sincronizar', ok ? 'success' : 'error');
}

function startCloudAutoSync() {
  if (cloudSyncTimer) clearInterval(cloudSyncTimer);
  if (S.cloudKey && S.cloudBin) {
    cloudSyncTimer = setInterval(() => { if (S.cloudKey && S.cloudBin) syncToCloud(); }, 30000);
  }
}

/* ═══════════════════════════════
   FIREBASE
═══════════════════════════════ */
async function conectarFirebase() {
  const docId = document.getElementById('cfg-firebase-doc-id').value.trim();
  if (!docId) { toast('Ingresa el ID del documento Firebase', 'error'); return; }
  
  S.firebaseDocId = docId;
  save();
  
  toast('Conectando con Firebase...', 'info');
  
  try {
    const docRef = window.firebaseDoc(window.firebaseDB, 'sistema', docId);
    const docSnap = await window.firebaseGetDoc(docRef);
    
    if (docSnap.exists()) {
      const remote = docSnap.data();
      Object.assign(S, remote);
      localStorage.setItem('mendoza_clinic_v4', JSON.stringify(S));
      toast('¡Conectado! Datos cargados desde Firebase', 'success');
      refreshAllViews();
      // Habilitar sincronización en tiempo real después de conexión exitosa
      setTimeout(() => iniciarFirebaseRealtime(), 1000);
    } else {
      toast('Conectado. Primer uso - datos subidos a Firebase', 'success');
      save();
      setTimeout(() => iniciarFirebaseRealtime(), 1000);
    }
  } catch (e) {
    console.error('Error Firebase:', e);
    toast('Error al conectar con Firebase. Verifica las reglas de seguridad.', 'error');
    S.firebaseDocId = '';
    save();
  }
}

function desconectarFirebase() {
  S.firebaseDocId = '';
  save();
  updateCloudUI('local');
  toast('Desconectado de Firebase', 'warn');
}

function iniciarFirebaseRealtime() {
  if (!window.firebaseDB || !S.firebaseDocId) return;
  
  const docRef = window.firebaseDoc(window.firebaseDB, 'sistema', S.firebaseDocId);
  window.firebaseOnSnapshot(docRef, (doc) => {
    if (doc.exists() && doc.data()) {
      const remote = doc.data();
      Object.assign(S, remote);
      localStorage.setItem('mendoza_clinic_v4', JSON.stringify(S));
      refreshAllViews();
      updateCloudUI('ok');
    }
  }, (error) => {
    console.error('Error en tiempo real Firebase:', error);
    updateCloudUI('err');
  });
}

/* ═══════════════════════════════
   AUTENTICACIÓN
═══════════════════════════════ */
function doLogin() {
  const u = document.getElementById('login-user').value.trim().toLowerCase();
  const p = document.getElementById('login-pass').value.trim();
  if ((u === 'mendoza' || u.includes('mendoza')) && p === '1234') {
    S.loggedIn = true; save();
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display = 'flex';
    initApp();
  } else {
    const el = document.getElementById('login-err');
    el.style.display = 'flex';
    setTimeout(() => el.style.display = 'none', 3000);
  }
}

function doLogout() { S.loggedIn = false; save(); location.reload(); }

/* ═══════════════════════════════
   INICIALIZACIÓN
═══════════════════════════════ */
function initApp() {
  updateClock();
  setInterval(updateClock, 1000);
  updateDoctorUI();
  loadConfig();
  updateDashboard();
  renderPacientes();
  renderCitas();
  renderPapelera();
  updateTrashBadge();
  filtrarRecetas('dia', null);
  filtrarFinanzas('dia', null);
  filtrarBoletas('dia', null);
  updateReportes();
  const today = new Date().toISOString().split('T')[0];
  const mcf = document.getElementById('mcit-fecha');
  if (mcf) mcf.value = today;
  if (S.firebaseDocId) {
    updateCloudUI('ok');
    iniciarFirebaseRealtime();
    document.getElementById('cfg-firebase-doc-id').value = S.firebaseDocId;
  } else if (S.cloudKey && S.cloudBin) {
    updateCloudUI('ok');
    startCloudAutoSync();
    document.getElementById('cfg-jsonbin-key').value = S.cloudKey;
    document.getElementById('cfg-jsonbin-bin').value = S.cloudBin;
  } else {
    updateCloudUI('local');
  }

  // Escuchar cambio tipo cita para previsualizar meet
  const tipoCita = document.getElementById('mcit-tipo');
  if (tipoCita) tipoCita.addEventListener('change', previewMeetLink);

  // Cerrar modales al hacer click fuera
  document.querySelectorAll('.modal-overlay').forEach(m =>
    m.addEventListener('click', function(e) { if (e.target === this) this.classList.remove('open'); })
  );

  aplicarPrefsUI();
  initJarvis();
}

function refreshAllViews() {
  updateDashboard(); renderPacientes(); renderCitas(); renderPapelera(); updateTrashBadge();
  filtrarRecetas(recPeriodo, null); filtrarFinanzas(finPeriodo, null);
  filtrarBoletas(boletaPeriodo, null); updateReportes(); updateDoctorUI(); loadConfig();
}

function updateClock() {
  const now = new Date();
  const clockEl = document.getElementById('clock');
  const dateEl  = document.getElementById('clock-date');
  if (clockEl) clockEl.textContent = now.toLocaleTimeString('es-PE');
  if (dateEl)  dateEl.textContent  = now.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
  const lbl = document.getElementById('consulta-hora-lbl');
  if (lbl && document.getElementById('consulta-panel')?.style.display !== 'none') {
    lbl.textContent = now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  }
}

function updateDoctorUI() {
  const d = S.doctor;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('sb-name', d.nombre);
  set('sb-spec', d.especialidad);
  set('sb-avatar', initials(d.nombre));
  const clinicName = d.nombre.replace(/^Dr\.?\s*/i, '').split(' ')[0];
  set('sb-clinic-name', 'Dr. ' + clinicName);
  set('dash-date', 'Hoy, ' + new Date().toLocaleDateString('es-PE', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }));
  set('login-doc-name', d.nombre);
  set('login-doc-info', d.especialidad + ' · ' + d.cmp);
}

function initials(n) {
  return n.replace(/^Dr\.?\s*/i, '').split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2) || 'DR';
}

function loadConfig() {
  const d = S.doctor;
  const fields = { 'cfg-nombre': 'nombre', 'cfg-cmp': 'cmp', 'cfg-ruc': 'ruc',
                   'cfg-spec': 'especialidad', 'cfg-tel': 'tel', 'cfg-email': 'email',
                   'cfg-dir': 'dir', 'cfg-firma': 'firma' };
  Object.entries(fields).forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (el) el.value = d[key] || '';
  });
  const jc = document.getElementById('cfg-jarvis'); if (jc) jc.checked = !!S.prefs.jarvis;
  const jw = document.getElementById('cfg-jarvis-wake'); if (jw) jw.checked = !!S.prefs.jarvisWake;
}

function guardarPrefs() {
  S.prefs.jarvis = !!document.getElementById('cfg-jarvis')?.checked;
  S.prefs.jarvisWake = !!document.getElementById('cfg-jarvis-wake')?.checked;
  save();
  aplicarPrefsUI();
  toast('Preferencias guardadas');
}

function aplicarPrefsUI() {
  const fab = document.getElementById('jarvis-fab');
  if (fab) fab.style.display = S.prefs.jarvis ? 'flex' : 'none';
  const wakeToggle = document.getElementById('jarvis-wake-toggle');
  if (wakeToggle) wakeToggle.checked = !!S.prefs.jarvisWake;
  if (S.prefs.jarvis && S.prefs.jarvisWake) iniciarModoEsperaJarvis();
}



/* ═══════════════════════════════
   NAVEGACIÓN
═══════════════════════════════ */
function gotoPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.sb-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + id)?.classList.add('active');
  document.querySelector(`.sb-item[onclick="gotoPage('${id}')"]`)?.classList.add('active');
  const titles = {
    dashboard: 'Dashboard', atender: 'Atender Paciente', pacientes: 'Pacientes',
    citas: 'Agenda y Citas', historial: 'Historiales Clínicos', recetas: 'Recetas',
    boletas: 'Boletas de Venta', finanzas: 'Caja y Finanzas', reportes: 'Reportes',
    papelera: 'Papelera', configuracion: 'Configuración', detalle: 'Detalle del paciente'
  };
  document.getElementById('header-title').textContent = titles[id] || '';
  if (id === 'reportes')    updateReportes();
  if (id === 'dashboard')   updateDashboard();
  if (id === 'finanzas')    { filtrarFinanzas(finPeriodo, null); updateFinStats(); }
  if (id === 'recetas')     { filtrarRecetas(recPeriodo, null); renderRecetasDocsGlobal(); }
  if (id === 'boletas')     filtrarBoletas(boletaPeriodo, null);
  if (id === 'historial')   renderHistorialGlobal();
  if (id === 'pacientes')   renderPacientes();
  closeSidebar();
}

function openSidebar()  { document.getElementById('sidebar').classList.add('open'); document.getElementById('overlay').classList.add('open'); }
function closeSidebar() { document.getElementById('sidebar').classList.remove('open'); document.getElementById('overlay').classList.remove('open'); }
function openModal(id)  { document.getElementById(id).classList.add('open'); if (id === 'modal-cita') populatePacSel(); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function switchTab(el, panelId) {
  el.closest('.tabs').querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  document.getElementById('page-detalle').querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.getElementById(panelId)?.classList.add('active');
  if (panelId === 'tab-bol') renderBoletasPac();
}

/* ═══════════════════════════════
   TOAST
═══════════════════════════════ */
function toast(msg, type = 'success') {
  const t = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  t.className = 'toast ' + type;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3400);
}

/* ═══════════════════════════════
   DASHBOARD
═══════════════════════════════ */
function updateDashboard() {
  const today = new Date().toISOString().split('T')[0];
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('st-total', S.pacientes.length.toLocaleString('es-PE'));
  set('st-hoy', S.historial.filter(h => h.fecha === today).length);
  set('st-citas', S.citas.filter(c => c.fecha === today).length);
  const ingrHoy = S.cobros.filter(c => c.fecha === today).reduce((a, c) => a + (parseFloat(c.monto) || 0), 0);
  set('st-ingreso', 'S/ ' + ingrHoy.toFixed(2));
  set('st-boletas', S.boletas.filter(b => b.fecha === today).length);
  renderActivity();
  renderDiagChart();
  renderSevChart();
}

function addAct(text, color = 'blue') {
  S.actividad.unshift({ text, color, time: new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) });
  S.actividad = S.actividad.slice(0, 20);
  save();
  renderActivity();
}

function renderActivity() {
  const el = document.getElementById('activity-list');
  if (!el) return;
  if (!S.actividad.length) {
    el.innerHTML = '<div class="empty"><i class="fas fa-history"></i><h3>Sin actividad</h3><p>Las acciones aparecerán aquí</p></div>';
    return;
  }
  const colorMap = { blue: 'var(--brand2)', green: 'var(--green)', amber: 'var(--amber)', teal: 'var(--teal)', red: 'var(--red)' };
  el.innerHTML = S.actividad.map(a => `
    <div style="display:flex;align-items:flex-start;gap:10px;padding:9px 0;border-bottom:1px solid var(--slate-100)">
      <div style="width:8px;height:8px;border-radius:50%;background:${colorMap[a.color] || 'var(--slate-400)'};margin-top:5px;flex-shrink:0"></div>
      <div style="font-size:12px;color:var(--slate-700);flex:1;line-height:1.5">${a.text}</div>
      <div style="font-size:10px;color:var(--slate-400);white-space:nowrap;font-family:'JetBrains Mono',monospace">${a.time}</div>
    </div>`).join('');
}

function renderDiagChart() {
  const freq = {};
  S.historial.forEach(h => { if (h.diagnostico) freq[h.diagnostico] = (freq[h.diagnostico] || 0) + 1; });
  const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const el = document.getElementById('diag-chart');
  if (!el) return;
  if (!sorted.length) { el.innerHTML = '<p style="font-size:12px;color:var(--slate-400)">Sin datos</p>'; return; }
  const max = sorted[0][1];
  el.innerHTML = sorted.map(([k, v]) =>
    `<div class="bar-row">
      <div class="bar-lbl" title="${k}">${k.slice(0, 15)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.round(v / max * 100)}%"></div></div>
      <div class="bar-val">${v}</div>
    </div>`).join('');
}

function renderSevChart() {
  const cnt = { leve: 0, moderado: 0, grave: 0, critico: 0 };
  S.historial.forEach(h => { if (h.gravedad) cnt[h.gravedad] = (cnt[h.gravedad] || 0) + 1; });
  const total = Object.values(cnt).reduce((a, b) => a + b, 0);
  const el = document.getElementById('sev-chart');
  if (!el) return;
  if (!total) { el.innerHTML = '<p style="font-size:12px;color:var(--slate-400)">Sin datos</p>'; return; }
  el.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
    ${[['leve','#16a34a','🟢'],['moderado','#ca8a04','🟡'],['grave','#ea580c','🟠'],['critico','#dc2626','🔴']].map(([k, c, e]) => `
    <div style="background:var(--slate-50);border-radius:10px;padding:12px;text-align:center;border:1.5px solid var(--slate-200)">
      <div style="font-size:20px">${e}</div>
      <div style="font-size:20px;font-weight:800;color:${c}">${cnt[k]}</div>
      <div style="font-size:10px;color:var(--slate-500);text-transform:capitalize;font-weight:600">${k}</div>
      <div class="progress-bar" style="margin-top:6px"><div class="progress-fill" style="width:${total ? Math.round(cnt[k] / total * 100) : 0}%"></div></div>
    </div>`).join('')}
  </div>`;
}

function limpiarDia() {
  if (!confirm('¿Limpiar la actividad del dashboard y datos del día de hoy? ¿Continuar?')) return;
  const today = new Date().toISOString().split('T')[0];
  S.actividad = [];
  S.historial = S.historial.filter(h => h.fecha !== today);
  S.citas = S.citas.filter(c => c.fecha !== today);
  S.cobros = S.cobros.filter(c => c.fecha !== today);
  S.boletas = S.boletas.filter(b => b.fecha !== today);
  save(); updateDashboard(); toast('Día actual limpiado', 'warn');
}

/* ═══════════════════════════════
   ATENDER PACIENTE
═══════════════════════════════ */
function iniciarAtencion(tipo) {
  atencionTipo = tipo;
  document.getElementById('atender-panel').style.display = 'block';
  document.getElementById('consulta-panel').style.display = 'none';
  const tipLabels = {
    sincita: 'Buscar o registrar paciente — Urgente',
    concita: 'Buscar paciente con cita',
    virtual: 'Consulta virtual — Buscar paciente'
  };
  document.getElementById('atender-tipo-lbl').textContent = tipLabels[tipo] || 'Buscar paciente';
  document.getElementById('atender-search').value = '';
  document.getElementById('atender-results').innerHTML = '';
  document.getElementById('form-rapido').style.display = 'none';
  atenderPacId = null; medsConsulta = []; resetConsultaForm();
}

function buscarParaAtender(q) {
  const el = document.getElementById('atender-results');
  if (!q.trim()) { el.innerHTML = ''; return; }
  const res = S.pacientes
    .filter(p => (p.nombres + ' ' + p.apellidos + (p.dni || '')).toLowerCase().includes(q.toLowerCase()))
    .slice(0, 8);
  if (!res.length) {
    el.innerHTML = '<p style="font-size:12px;color:var(--slate-500);margin-top:8px">No se encontraron pacientes.</p>';
    return;
  }
  el.innerHTML = res.map(p => `
    <div class="pac-item" onclick="seleccionarParaAtender('${p.id}')">
      <div class="pac-av" style="background:${pacColor(p.id)}">${initials(p.nombres + ' ' + p.apellidos)}</div>
      <div class="pac-info">
        <h4>${p.nombres} ${p.apellidos}</h4>
        <p>DNI: ${p.dni || '—'} · ${p.edad ? p.edad + ' años' : ''}</p>
      </div>
      <button class="btn btn-primary btn-sm" onclick="event.stopPropagation();seleccionarParaAtender('${p.id}')">
        <i class="fas fa-user-check"></i> Seleccionar
      </button>
    </div>`).join('');
}

function seleccionarParaAtender(id) {
  atenderPacId = id;
  const p = S.pacientes.find(x => x.id === id);
  document.getElementById('atender-results').innerHTML = '';
  document.getElementById('atender-search').value = '';
  document.getElementById('pac-sel-lbl').textContent = p.nombres + ' ' + p.apellidos;

  const now = new Date(); consultaInicioHora = now;
  document.getElementById('consulta-fecha-lbl').textContent =
    now.toLocaleDateString('es-PE', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  document.getElementById('consulta-hora-lbl').textContent =
    now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

  // Tipo badge
  const badge = document.getElementById('tipo-consulta-badge');
  const badgeMap = {
    sincita: '<span class="badge b-grave">⚡ Sin cita</span>',
    concita: '<span class="badge b-blue">📅 Con cita</span>',
    virtual: '<span class="badge b-virtual">📹 Virtual</span>'
  };
  if (badge) badge.innerHTML = badgeMap[atencionTipo] || '';

  // Enlace de videollamada para consulta virtual (se ingresa manualmente)
  const meetPanel = document.getElementById('virtual-meet-panel');
  if (atencionTipo === 'virtual') {
    meetLinkActual = '';
    const meetInput = document.getElementById('v-meet-link');
    if (meetInput) meetInput.value = '';
    const openBtn = document.getElementById('meet-link-open');
    if (openBtn) openBtn.href = '#';
    if (meetPanel) meetPanel.style.display = 'block';
  } else {
    meetLinkActual = '';
    if (meetPanel) meetPanel.style.display = 'none';
  }

  document.getElementById('consulta-panel').style.display = 'block';
  document.getElementById('form-rapido').style.display = 'none';
  medsConsulta = []; renderMeds();
  imagenesConsulta = []; renderImagenesConsulta();
  document.getElementById('consulta-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function mostrarFormRapido() {
  const fr = document.getElementById('form-rapido');
  fr.style.display = fr.style.display === 'none' ? 'block' : 'none';
}

function registrarRapido() {
  const nom = document.getElementById('rp-nom').value.trim();
  const ape = document.getElementById('rp-ape').value.trim();
  if (!nom || !ape) { toast('Nombre y apellido requeridos', 'error'); return; }
  const p = {
    id: Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    nombres: nom, apellidos: ape,
    dni: document.getElementById('rp-dni').value,
    edad: document.getElementById('rp-edad').value,
    sexo: document.getElementById('rp-sex').value,
    telefono: document.getElementById('rp-tel').value,
    creado: new Date().toISOString()
  };
  S.pacientes.unshift(p); save();
  addAct(`Nuevo paciente <strong>${nom} ${ape}</strong> registrado`, 'green');
  seleccionarParaAtender(p.id);
  document.getElementById('form-rapido').style.display = 'none';
  toast('Paciente registrado');
}

/* ── IMC ── */
function calcIMC() {
  const peso  = parseFloat(document.getElementById('v-peso').value);
  const talla = parseFloat(document.getElementById('v-talla').value);
  const imcEl = document.getElementById('v-imc');
  const catEl = document.getElementById('v-imc-cat');
  if (peso && talla) {
    const imc = peso / (talla * talla);
    let cat = 'Normal', col = 'var(--green)';
    if (imc < 18.5)      { cat = 'Bajo peso'; col = 'var(--amber)'; }
    else if (imc < 25)   { cat = 'Normal';    col = 'var(--green)'; }
    else if (imc < 30)   { cat = 'Sobrepeso'; col = 'var(--amber)'; }
    else                 { cat = 'Obesidad';  col = 'var(--red)';   }
    imcEl.value = imc.toFixed(1);
    imcEl.style.color = col;
    catEl.textContent = cat; catEl.style.color = col;
  } else {
    imcEl.value = ''; catEl.textContent = 'kg/m²'; catEl.style.color = '';
  }
}

/* ── GRAVEDAD ── */
function selSev(el, v) {
  sevSelected = v;
  document.getElementById('c-sev').value = v;
  document.querySelectorAll('.sev-opt').forEach(o => o.className = 'sev-opt');
  el.classList.add('sel-' + v);
}

/* ═══════════════════════════════
   MEDICAMENTOS — MEJORADO
═══════════════════════════════ */
function agregarMed() {
  medsConsulta.push({ med: '', dosis: '', freq: '', dur: '', ind: '', via: 'V.O.', inds: [] });
  renderMeds();
}

function renderMeds() {
  const el = document.getElementById('meds-list');
  if (!medsConsulta.length) {
    el.innerHTML = '<p style="font-size:12px;color:var(--slate-400)">Ningún medicamento. Usa el botón "+" para agregar.</p>';
    return;
  }
  el.innerHTML = medsConsulta.map((m, i) => `
    <div class="med-block">
      <div class="med-header">
        <span class="med-num">💊 Medicamento ${i + 1}</span>
        <button class="btn btn-icon btn-xs" style="background:var(--red-l);color:var(--red)" onclick="quitarMed(${i})">
          <i class="fas fa-times"></i>
        </button>
      </div>

      <div class="fgrid" style="gap:10px;margin-bottom:10px">
        <div class="fg full">
          <label>Nombre del medicamento *</label>
          <input type="text" placeholder="Ej: Paracetamol 500mg tableta"
                 value="${m.med}" oninput="medsConsulta[${i}].med=this.value">
        </div>
        <div class="fg">
          <label>Dosis por toma</label>
          <input type="text" placeholder="Ej: 1 tableta, 5ml, 1 ampolla"
                 value="${m.dosis}" oninput="medsConsulta[${i}].dosis=this.value">
        </div>
        <div class="fg">
          <label>Frecuencia</label>
          <input type="text" placeholder="Ej: cada 8 horas, 3 veces al día"
                 value="${m.freq}" oninput="medsConsulta[${i}].freq=this.value">
        </div>
        <div class="fg">
          <label>Duración del tratamiento</label>
          <input type="text" placeholder="Ej: 5 días, 2 semanas, 1 mes"
                 value="${m.dur}" oninput="medsConsulta[${i}].dur=this.value">
        </div>
        <div class="fg">
          <label>Vía de administración</label>
          <div class="via-grid">
            ${VIA_OPTIONS.map(v => `
              <div class="via-opt ${m.via === v.val ? 'sel' : ''}"
                   onclick="selVia(${i},'${v.val}',this)">
                ${v.label}
              </div>`).join('')}
          </div>
        </div>
      </div>

      <div>
        <label style="font-size:10px;font-weight:700;color:var(--slate-500);text-transform:uppercase;letter-spacing:.06em;display:block;margin-bottom:6px">
          Indicaciones de toma (elige una o más)
        </label>
        <div class="ind-options">
          ${IND_OPTIONS.map(opt => `
            <div class="ind-chip ${(m.inds || []).includes(opt) ? 'sel' : ''}"
                 onclick="toggleInd(${i},'${opt}',this)">
              ${opt}
            </div>`).join('')}
        </div>
        <div class="fg" style="margin-top:6px">
          <input type="text" placeholder="O escribe indicaciones adicionales..."
                 value="${m.ind}" oninput="medsConsulta[${i}].ind=this.value"
                 style="font-size:12px">
        </div>
      </div>

      <!-- Vista previa de cómo quedará en la receta -->
      <div style="margin-top:10px;padding:8px 12px;background:var(--brand-light);border-radius:8px;border-left:3px solid var(--brand2)">
        <div style="font-size:10px;font-weight:700;color:var(--brand);text-transform:uppercase;letter-spacing:.06em;margin-bottom:3px">
          📋 Cómo aparecerá en la receta:
        </div>
        <div id="med-preview-${i}" style="font-size:12px;color:var(--slate-700);line-height:1.6">
          ${buildMedPreview(m)}
        </div>
      </div>
    </div>`).join('');
}

function buildMedPreview(m) {
  const parts = [];
  if (m.med)   parts.push(`<strong>${m.med}</strong>`);
  if (m.dosis) parts.push(m.dosis);
  if (m.via)   parts.push(m.via);
  if (m.freq)  parts.push(`cada ${m.freq}`);
  if (m.dur)   parts.push(`por ${m.dur}`);
  const indText = [...(m.inds || []), m.ind].filter(Boolean).join(', ');
  if (indText)  parts.push(`· <em>${indText}</em>`);
  return parts.length ? parts.join(' — ') : '<span style="color:var(--slate-400)">Completa los campos para ver la vista previa</span>';
}

function selVia(idx, via, el) {
  medsConsulta[idx].via = via;
  el.closest('.via-grid').querySelectorAll('.via-opt').forEach(o => o.classList.remove('sel'));
  el.classList.add('sel');
  updateMedPreview(idx);
}

function toggleInd(idx, opt, el) {
  const m = medsConsulta[idx];
  if (!m.inds) m.inds = [];
  if (m.inds.includes(opt)) {
    m.inds = m.inds.filter(i => i !== opt);
    el.classList.remove('sel');
  } else {
    m.inds.push(opt);
    el.classList.add('sel');
  }
  updateMedPreview(idx);
}

function updateMedPreview(idx) {
  const prev = document.getElementById('med-preview-' + idx);
  if (prev) prev.innerHTML = buildMedPreview(medsConsulta[idx]);
}

function quitarMed(i) { medsConsulta.splice(i, 1); renderMeds(); }

/* ═══════════════════════════════
   IMÁGENES / LABORATORIO — CONSULTA ACTUAL
═══════════════════════════════ */
function manejarImagenesConsulta(input) {
  const files = Array.from(input.files || []);
  if (!files.length) return;
  let pendientes = files.length;
  files.forEach(file => {
    if (file.size > 6 * 1024 * 1024) {
      toast(`"${file.name}" supera 6MB y no se adjuntó`, 'error');
      pendientes--; if (pendientes === 0) renderImagenesConsulta();
      return;
    }
    const reader = new FileReader();
    reader.onload = e => {
      imagenesConsulta.push({ nombre: file.name, tipo: file.type, dataUrl: e.target.result });
      pendientes--;
      if (pendientes === 0) { renderImagenesConsulta(); toast('Imagen(es) adjuntada(s)'); }
    };
    reader.onerror = () => { pendientes--; if (pendientes === 0) renderImagenesConsulta(); };
    reader.readAsDataURL(file);
  });
  input.value = '';
}

function quitarImagenConsulta(i) {
  imagenesConsulta.splice(i, 1);
  renderImagenesConsulta();
}

function renderImagenesConsulta() {
  const el = document.getElementById('img-consulta-grid');
  if (!el) return;
  if (!imagenesConsulta.length) {
    el.innerHTML = '<p style="font-size:12px;color:var(--slate-400)">Ninguna imagen adjunta todavía.</p>';
    return;
  }
  el.innerHTML = imagenesConsulta.map((im, i) => {
    const isPdf = (im.tipo || '').includes('pdf');
    return `<div class="img-thumb">
      ${isPdf
        ? `<div class="img-thumb-pdf"><i class="fas fa-file-pdf"></i></div>`
        : `<img src="${im.dataUrl}" alt="${im.nombre}">`}
      <span>${im.nombre}</span>
      <button class="img-thumb-del" onclick="quitarImagenConsulta(${i})" title="Quitar"><i class="fas fa-times"></i></button>
    </div>`;
  }).join('');
}

function resetConsultaForm() {
  ['c-motivo','c-relato','c-sint','c-diag','c-trat','c-obs','c-evol','c-prox','c-indic',
   'v-pa','v-fc','v-sat','v-fr','v-temp','v-peso','v-talla','v-imc','v-meet-link'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const cp = document.getElementById('c-precio'); if (cp) cp.value = '0';
  const pago = document.getElementById('c-pago'); if (pago) pago.value = 'Efectivo';
  const pobs = document.getElementById('c-pago-obs'); if (pobs) pobs.value = '';
  document.getElementById('c-sev').value = 'leve';
  sevSelected = 'leve';
  document.querySelectorAll('.sev-opt').forEach(o => o.className = 'sev-opt');
  medsConsulta = [];
  imagenesConsulta = [];
  renderImagenesConsulta();
  const cat = document.getElementById('v-imc-cat');
  if (cat) { cat.textContent = 'kg/m²'; cat.style.color = ''; }
}

/* ═══════════════════════════════
   FINALIZAR CONSULTA
═══════════════════════════════ */
function finalizarConsulta(generarPDFCompleto, generarBoleta) {
  if (!atenderPacId) { toast('Selecciona un paciente', 'error'); return; }
  const motivo = document.getElementById('c-motivo').value.trim();
  const diag   = document.getElementById('c-diag').value.trim();
  if (!motivo || !diag) { toast('Motivo y diagnóstico son requeridos', 'error'); return; }

  const now    = consultaInicioHora || new Date();
  const today  = now.toISOString().split('T')[0];
  const hora   = now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

  const vitales = {
    pa: document.getElementById('v-pa').value,    fc:   document.getElementById('v-fc').value,
    sat: document.getElementById('v-sat').value,  fr:   document.getElementById('v-fr').value,
    temp: document.getElementById('v-temp').value, peso: document.getElementById('v-peso').value,
    talla: document.getElementById('v-talla').value, imc: document.getElementById('v-imc').value
  };

  const h = {
    id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    pacienteId: atenderPacId,
    fecha: today, hora, fechaHora: now.toISOString(),
    motivo, diagnostico: diag,
    relatoCronologico: document.getElementById('c-relato').value,
    sintomas: document.getElementById('c-sint').value,
    tratamiento: document.getElementById('c-trat').value,
    observaciones: document.getElementById('c-obs').value,
    evolucion: document.getElementById('c-evol').value,
    proximaCita: document.getElementById('c-prox').value,
    gravedad: sevSelected || 'leve',
    vitales, tipo: atencionTipo,
    meetLink: atencionTipo === 'virtual' ? (document.getElementById('v-meet-link')?.value.trim() || '') : '',
    indicacionesGenerales: (document.getElementById('c-indic')?.value || '').trim(),
    imagenes: imagenesConsulta.map(im => ({ nombre: im.nombre, tipo: im.tipo, dataUrl: im.dataUrl }))
  };

  S.historial.push(h);

  // Guardar medicamentos en recetas
  const meds = [...medsConsulta];
  meds.forEach(m => {
    if ((m.med || '').trim()) {
      const indFull = [...(m.inds || []), m.ind].filter(Boolean).join(', ');
      S.recetas.push({
        id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        pacienteId: atenderPacId,
        fecha: today, hora,
        medicamento: m.med,
        dosis: m.dosis,
        frecuencia: m.freq,
        duracion: m.dur,
        via: m.via || 'V.O.',
        indicaciones: indFull
      });
    }
  });

  // Cobro
  const precio = parseFloat(document.getElementById('c-precio').value) || 0;
  let boletaId = null;
  if (precio > 0) {
    const cobroId = Date.now() + '';
    S.cobros.push({
      id: cobroId, pacienteId: atenderPacId,
      fecha: today, hora, monto: precio,
      tipoPago: document.getElementById('c-pago').value,
      obs: document.getElementById('c-pago-obs').value,
      histId: h.id
    });
    if (generarBoleta || generarPDFCompleto) {
      boletaId = 'B001-' + String(S.boletaSeq || 1).padStart(5, '0');
      S.boletaSeq = (S.boletaSeq || 1) + 1;
      S.boletas.push({
        id: boletaId, cobroId, pacienteId: atenderPacId,
        histId: h.id, fecha: today, hora, monto: precio,
        tipoPago: document.getElementById('c-pago').value,
        obs: document.getElementById('c-pago-obs').value,
        diagnostico: diag,
        tratamiento: document.getElementById('c-trat').value,
        vitales, meds: [...meds]
      });
      boletaActualId = boletaId;
    }
  }

  const p = S.pacientes.find(x => x.id === atenderPacId);
  const tipoLabel = atencionTipo === 'virtual' ? '📹 Virtual' : '📋 Presencial';
  addAct(`${tipoLabel}: <strong>${p?.nombres || ''} ${p?.apellidos || ''}</strong> — ${diag} [${hora}]`, 'blue');

  // Guardar automáticamente la receta como PDF dentro del sistema (para no perderla nunca)
  const tieneMeds = meds.some(m => (m.med || '').trim());
  if (tieneMeds || h.indicacionesGenerales) {
    guardarRecetaEnSistema(h, p, meds);
  }

  save();

  if (generarBoleta && !generarPDFCompleto && boletaId) mostrarBoletaModal(boletaId);
  if (generarPDFCompleto && boletaId) {
    const bol = S.boletas.find(b => b.id === boletaId);
    generarPDFCompletoPaciente(h, p, meds, precio, bol);
  }

  resetConsultaForm();
  document.getElementById('consulta-panel').style.display = 'none';
  document.getElementById('atender-panel').style.display = 'none';
  atenderPacId = null; consultaInicioHora = null; meetLinkActual = ''; imagenesConsulta = [];
  updateDashboard();
  toast('Consulta guardada exitosamente');
}

function finalizarConsultaConReceta() {
  if (!atenderPacId) { toast('Selecciona un paciente', 'error'); return; }
  if (!document.getElementById('c-motivo').value.trim() || !document.getElementById('c-diag').value.trim()) {
    toast('Motivo y diagnóstico requeridos', 'error'); return;
  }
  const medsCopy = [...medsConsulta];
  const pacId = atenderPacId;
  const diag = document.getElementById('c-diag').value.trim();
  const motivo = document.getElementById('c-motivo').value.trim();
  const prox = document.getElementById('c-prox').value;
  const trat = document.getElementById('c-trat').value;
  const indic = document.getElementById('c-indic')?.value || '';
  finalizarConsulta(false, false);
  setTimeout(() => {
    const p = S.pacientes.find(x => x.id === pacId);
    const fakeH = {
      diagnostico: diag, motivo, proximaCita: prox, tratamiento: trat,
      indicacionesGenerales: indic,
      fecha: new Date().toISOString().split('T')[0]
    };
    generarPDFReceta(fakeH, p, medsCopy);
  }, 400);
}

function cancelarAtencion() {
  document.getElementById('atender-panel').style.display = 'none';
  document.getElementById('consulta-panel').style.display = 'none';
  atenderPacId = null; consultaInicioHora = null; meetLinkActual = ''; imagenesConsulta = [];
  resetConsultaForm();
}

function atenderDesdeDetalle() {
  if (!currentPacId) return;
  gotoPage('atender');
  atencionTipo = 'sincita';
  document.getElementById('atender-panel').style.display = 'block';
  document.getElementById('form-rapido').style.display = 'none';
  const p = S.pacientes.find(x => x.id === currentPacId);
  if (p) {
    document.getElementById('atender-search').value = p.nombres + ' ' + p.apellidos;
    buscarParaAtender(p.nombres + ' ' + p.apellidos);
  }
}

/* ═══════════════════════════════
   CITAS — con soporte virtual
═══════════════════════════════ */
function previewMeetLink() {
  const tipo = document.getElementById('mcit-tipo')?.value;
  const preview = document.getElementById('mcit-meet-preview');
  if (preview) preview.style.display = (tipo === 'virtual') ? 'block' : 'none';
}

function populatePacSel() {
  const sel = document.getElementById('mcit-pac');
  sel.innerHTML = '<option value="">Seleccionar...</option>' +
    S.pacientes.map(p => `<option value="${p.id}"${p.id === currentPacId ? ' selected' : ''}>${p.nombres} ${p.apellidos}</option>`).join('');
  previewMeetLink();
}

function guardarCita() {
  const pacId = document.getElementById('mcit-pac').value;
  const fecha = document.getElementById('mcit-fecha').value;
  if (!pacId || !fecha) { toast('Paciente y fecha requeridos', 'error'); return; }
  const tipo = document.getElementById('mcit-tipo')?.value || 'presencial';
  const meetLink = tipo === 'virtual' ? (document.getElementById('mcit-meet-link')?.value.trim() || '') : '';
  S.citas.push({
    id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    pacienteId: pacId, fecha,
    hora: document.getElementById('mcit-hora').value,
    tipo, meetLink,
    motivo: document.getElementById('mcit-motivo').value,
    notas: document.getElementById('mcit-notas').value
  });
  const p = S.pacientes.find(x => x.id === pacId);
  const tipoLabel = tipo === 'virtual' ? '📹 Virtual' : '📋 Presencial';
  addAct(`${tipoLabel}: <strong>${p?.nombres || ''} ${p?.apellidos || ''}</strong> el ${fecha}`, 'amber');
  const mlInput = document.getElementById('mcit-meet-link'); if (mlInput) mlInput.value = '';
  save(); closeModal('modal-cita'); renderCitas(); renderCitDet(); updateDashboard();
  toast(tipo === 'virtual' ? 'Cita virtual programada' : 'Cita programada');
}

function renderCitas() {
  const items = S.citas.sort((a, b) => a.fecha > b.fecha ? 1 : -1);
  const el = document.getElementById('citas-list');
  if (!items.length) { el.innerHTML = '<div class="empty"><i class="fas fa-calendar-alt"></i><h3>Sin citas</h3></div>'; return; }
  el.innerHTML = items.map(c => {
    const p = S.pacientes.find(x => x.id === c.pacienteId);
    const d = new Date(c.fecha + 'T00:00:00');
    const isVirtual = c.tipo === 'virtual';
    return `<div class="cita-item${isVirtual ? ' virtual' : ''}">
      <div class="cita-date${isVirtual ? ' virtual' : ''}">
        <div class="day">${d.getDate()}</div>
        <div class="mon">${d.toLocaleDateString('es-PE', {month:'short'})}</div>
      </div>
      <div class="cita-info">
        <h4>${p ? p.nombres + ' ' + p.apellidos : '—'}</h4>
        <p>${c.hora || '—'} · ${c.motivo || 'Sin motivo'}</p>
        ${isVirtual && c.meetLink ? `<a class="virtual-link" href="${c.meetLink}" target="_blank"><i class="fas fa-video"></i> ${c.meetLink}</a>` : ''}
        ${isVirtual ? '<span class="badge b-virtual" style="margin-top:4px">📹 Virtual</span>' : ''}
      </div>
      <button class="btn btn-icon btn-xs" style="background:var(--red-l);color:var(--red)" onclick="eliminarCita('${c.id}')">
        <i class="fas fa-times"></i>
      </button>
    </div>`;
  }).join('');
}

function renderCitDet() {
  if (!currentPacId) return;
  const items = S.citas.filter(c => c.pacienteId === currentPacId).sort((a, b) => a.fecha > b.fecha ? 1 : -1);
  const el = document.getElementById('citas-det-items');
  if (!items.length) { el.innerHTML = '<div class="empty"><i class="fas fa-calendar-check"></i><h3>Sin citas</h3></div>'; return; }
  el.innerHTML = items.map(c => {
    const d = new Date(c.fecha + 'T00:00:00');
    const isVirtual = c.tipo === 'virtual';
    return `<div class="cita-item${isVirtual ? ' virtual' : ''}">
      <div class="cita-date${isVirtual ? ' virtual' : ''}">
        <div class="day">${d.getDate()}</div>
        <div class="mon">${d.toLocaleDateString('es-PE', {month:'short'})}</div>
      </div>
      <div class="cita-info">
        <h4>${c.motivo || 'Consulta'}${isVirtual ? ' <span class="badge b-virtual">📹 Virtual</span>' : ''}</h4>
        <p>${c.hora || '—'}${c.notas ? ' · ' + c.notas : ''}</p>
        ${isVirtual && c.meetLink ? `<a class="virtual-link" href="${c.meetLink}" target="_blank"><i class="fas fa-video"></i> Unirse a Meet</a>` : ''}
      </div>
      <button class="btn btn-icon btn-xs" style="background:var(--red-l);color:var(--red)" onclick="eliminarCita('${c.id}')">
        <i class="fas fa-times"></i>
      </button>
    </div>`;
  }).join('');
}

function eliminarCita(id) {
  if (!confirm('¿Eliminar cita?')) return;
  S.citas = S.citas.filter(c => c.id !== id);
  save(); renderCitas(); renderCitDet(); updateDashboard(); toast('Cita eliminada', 'warn');
}

/* ═══════════════════════════════
   BOLETA MODAL
═══════════════════════════════ */
function mostrarBoletaModal(boletaId) {
  const bol = S.boletas.find(b => b.id === boletaId); if (!bol) return;
  boletaActualId = boletaId;
  const p = S.pacientes.find(x => x.id === bol.pacienteId);
  const d = S.doctor;
  const igv  = (bol.monto / 1.18 * 0.18);
  const base = (bol.monto / 1.18);
  document.getElementById('modal-boleta-content').innerHTML = `
    <div style="background:#f8fafc;border:2px solid var(--slate-200);border-radius:12px;padding:20px;font-size:13px">
      <div style="text-align:center;border-bottom:2px solid var(--brand);padding-bottom:14px;margin-bottom:14px">
        <div style="display:inline-block;background:var(--brand);color:#fff;font-size:10px;font-weight:800;padding:4px 16px;border-radius:4px;letter-spacing:.1em;margin-bottom:8px">BOLETA DE VENTA ELECTRÓNICA</div>
        <div style="font-size:11px;font-weight:700;color:var(--slate-500)">RUC: ${d.ruc || '—'}</div>
        <div style="font-size:11px;color:var(--slate-500)">N° ${bol.id}</div>
      </div>
      <div style="margin-bottom:12px;padding-bottom:12px;border-bottom:1px dashed var(--slate-300)">
        <div style="font-weight:800;font-size:14px;color:var(--brand);margin-bottom:3px">${d.nombre.toUpperCase()}</div>
        <div style="font-size:11px;color:var(--slate-600)">${d.especialidad} · ${d.cmp}</div>
        <div style="font-size:11px;color:var(--slate-600)">${d.dir || 'Lima, Perú'}</div>
      </div>
      <div style="background:var(--brand-light);border-radius:8px;padding:10px 12px;margin-bottom:12px">
        <table style="width:100%;font-size:11px;border-collapse:collapse">
          <tr><td style="color:var(--slate-500);padding:2px 0;width:130px">Paciente</td><td style="font-weight:700">${p ? p.nombres + ' ' + p.apellidos : '—'}</td></tr>
          <tr><td style="color:var(--slate-500);padding:2px 0">DNI</td><td style="font-weight:600">${p?.dni || '—'}</td></tr>
          <tr><td style="color:var(--slate-500);padding:2px 0">Fecha Emisión</td><td style="font-weight:600">${bol.fecha} ${bol.hora || ''}</td></tr>
          <tr><td style="color:var(--slate-500);padding:2px 0">Modalidad de Pago</td><td style="font-weight:600">${bol.tipoPago || 'Efectivo'}</td></tr>
          <tr><td style="color:var(--slate-500);padding:2px 0">Moneda</td><td style="font-weight:600">SOL</td></tr>
        </table>
      </div>
      <table style="width:100%;font-size:11px;border-collapse:collapse;margin-bottom:10px">
        <thead><tr style="background:var(--slate-100)">
          <th style="padding:7px 8px;text-align:left;font-size:10px;color:var(--slate-500);text-transform:uppercase;border-bottom:1px solid var(--slate-200)">Cód.</th>
          <th style="padding:7px 8px;text-align:left;font-size:10px;color:var(--slate-500);text-transform:uppercase;border-bottom:1px solid var(--slate-200)">Descripción</th>
          <th style="padding:7px 8px;text-align:right;font-size:10px;color:var(--slate-500);text-transform:uppercase;border-bottom:1px solid var(--slate-200)">Cant.</th>
          <th style="padding:7px 8px;text-align:right;font-size:10px;color:var(--slate-500);text-transform:uppercase;border-bottom:1px solid var(--slate-200)">Precio</th>
        </tr></thead>
        <tbody><tr>
          <td style="padding:8px;color:var(--slate-600)">331274</td>
          <td style="padding:8px;font-weight:600">Atención Médica<br><span style="font-size:10px;color:var(--slate-500);font-weight:400">${bol.diagnostico || ''}</span></td>
          <td style="padding:8px;text-align:right">1.00</td>
          <td style="padding:8px;text-align:right;font-weight:700">S/ ${parseFloat(bol.monto).toFixed(2)}</td>
        </tr></tbody>
      </table>
      <div style="border-top:2px solid var(--slate-200);padding-top:10px">
        <div style="display:flex;justify-content:space-between;font-size:11px;padding:2px 0"><span style="color:var(--slate-500)">Valor Venta Gravada</span><span>S/ ${base.toFixed(2)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:11px;padding:2px 0"><span style="color:var(--slate-500)">IGV (18%)</span><span>S/ ${igv.toFixed(2)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;padding:6px 0;border-top:1px solid var(--slate-200);margin-top:4px;color:var(--brand)">
          <span>IMPORTE TOTAL</span><span>S/ ${parseFloat(bol.monto).toFixed(2)}</span>
        </div>
      </div>
      <div style="text-align:center;font-size:10px;font-weight:700;color:var(--slate-600);margin-top:8px;padding-top:8px;border-top:1px dashed var(--slate-300)">${montoALetras(bol.monto)}</div>
    </div>`;
  openModal('modal-boleta');
}

function imprimirBoletaActual() {
  if (!boletaActualId) return;
  const bol = S.boletas.find(b => b.id === boletaActualId); if (!bol) return;
  generarPDFBoleta(bol, S.pacientes.find(x => x.id === bol.pacienteId));
}

function montoALetras(monto) {
  const n = Math.floor(monto);
  const dec = Math.round((monto - n) * 100);
  const nums = ['','UN','DOS','TRES','CUATRO','CINCO','SEIS','SIETE','OCHO','NUEVE','DIEZ','ONCE','DOCE','TRECE','CATORCE','QUINCE','DIECISÉIS','DIECISIETE','DIECIOCHO','DIECINUEVE','VEINTE'];
  const tens = ['','','VEINTI','TREINTA','CUARENTA','CINCUENTA','SESENTA','SETENTA','OCHENTA','NOVENTA'];
  function conv(n) {
    if (n === 0) return 'CERO';
    if (n <= 20) return nums[n];
    if (n < 30) return 'VEINTI' + nums[n - 20];
    if (n < 100) return tens[Math.floor(n/10)] + (n%10 ? ' Y ' + nums[n%10] : '');
    if (n === 100) return 'CIEN';
    if (n < 200) return 'CIENTO ' + (n > 100 ? conv(n - 100) : '');
    const h = ['','CIEN','DOSCIENTOS','TRESCIENTOS','CUATROCIENTOS','QUINIENTOS','SEISCIENTOS','SETECIENTOS','OCHOCIENTOS','NOVECIENTOS'];
    return h[Math.floor(n/100)] + (n%100 ? ' ' + conv(n%100) : '');
  }
  return conv(n) + ' CON ' + String(dec).padStart(2, '0') + '/100 SOLES';
}

/* ═══════════════════════════════
   BOLETAS — PÁGINA
═══════════════════════════════ */
function filtrarBoletas(per, btn) {
  boletaPeriodo = per;
  if (btn) { document.querySelectorAll('#page-boletas .range-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active'); }
  const bols = filtrarPorPeriodo(S.boletas, per).sort((a, b) => b.fecha > a.fecha ? 1 : -1);
  const el = document.getElementById('boletas-list');
  if (!bols.length) { el.innerHTML = '<div class="empty"><i class="fas fa-receipt"></i><h3>Sin boletas en este período</h3></div>'; return; }
  el.innerHTML = bols.map(b => {
    const p = S.pacientes.find(x => x.id === b.pacienteId);
    return `<div class="boleta-card" onclick="mostrarBoletaModal('${b.id}')">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div style="font-size:11px;font-weight:700;color:var(--teal);text-transform:uppercase;letter-spacing:.05em">📄 Boleta ${b.id}</div>
          <h4 style="font-size:14px;font-weight:800;color:var(--slate-900);margin-top:2px">${p ? p.nombres + ' ' + p.apellidos : '—'}</h4>
          <p style="font-size:11px;color:var(--slate-500);margin-top:2px">${b.fecha} ${b.hora || ''} · ${b.tipoPago} · ${b.diagnostico || ''}</p>
        </div>
        <div style="text-align:right">
          <div style="font-size:22px;font-weight:800;color:var(--green)">S/ ${parseFloat(b.monto).toFixed(2)}</div>
          <button class="btn btn-teal btn-xs" style="margin-top:6px" onclick="event.stopPropagation();imprimirBoleta('${b.id}')"><i class="fas fa-print"></i> PDF</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function imprimirBoleta(id) {
  const bol = S.boletas.find(b => b.id === id); if (!bol) return;
  generarPDFBoleta(bol, S.pacientes.find(x => x.id === bol.pacienteId));
}

function renderBoletasPac() {
  if (!currentPacId) return;
  const bols = S.boletas.filter(b => b.pacienteId === currentPacId).sort((a, b) => b.fecha > a.fecha ? 1 : -1);
  const el = document.getElementById('boletas-pac-items');
  if (!bols.length) { el.innerHTML = '<div class="empty"><i class="fas fa-receipt"></i><h3>Sin boletas</h3></div>'; return; }
  el.innerHTML = bols.map(b => `
    <div class="boleta-card" onclick="mostrarBoletaModal('${b.id}')">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div style="font-size:11px;font-weight:700;color:var(--teal)">📄 ${b.id}</div>
          <div style="font-size:13px;font-weight:700;color:var(--slate-900);margin-top:2px">${b.fecha} ${b.hora || ''}</div>
          <div style="font-size:11px;color:var(--slate-500)">${b.diagnostico || 'Atención médica'} · ${b.tipoPago}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:18px;font-weight:800;color:var(--green)">S/ ${parseFloat(b.monto).toFixed(2)}</div>
          <button class="btn btn-teal btn-xs" style="margin-top:5px" onclick="event.stopPropagation();imprimirBoleta('${b.id}')"><i class="fas fa-print"></i> PDF</button>
        </div>
      </div>
    </div>`).join('');
}

/* ═══════════════════════════════
   PACIENTES
═══════════════════════════════ */
function pacColor(id) {
  return COLORS[parseInt((id || '0').replace(/\D/g, '').slice(-3) || '0') % COLORS.length];
}

function abrirModalPac() {
  document.getElementById('mpac-id').value = '';
  document.getElementById('mpac-title').textContent = 'Nuevo paciente';
  ['mpac-nom','mpac-ape','mpac-dni','mpac-edad','mpac-tel','mpac-dir','mpac-email','mpac-emer','mpac-ant'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('mpac-sex').value = '';
  openModal('modal-paciente');
}

function guardarPaciente() {
  const nom = document.getElementById('mpac-nom').value.trim();
  const ape = document.getElementById('mpac-ape').value.trim();
  if (!nom || !ape) { toast('Nombre y apellido requeridos', 'error'); return; }
  const id = document.getElementById('mpac-id').value;
  const data = {
    id: id || Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    nombres: nom, apellidos: ape,
    dni: document.getElementById('mpac-dni').value,
    edad: document.getElementById('mpac-edad').value,
    sexo: document.getElementById('mpac-sex').value,
    telefono: document.getElementById('mpac-tel').value,
    direccion: document.getElementById('mpac-dir').value,
    email: document.getElementById('mpac-email').value,
    emergencia: document.getElementById('mpac-emer').value,
    antecedentes: document.getElementById('mpac-ant').value,
  };
  if (id) {
    const i = S.pacientes.findIndex(p => p.id === id);
    if (i >= 0) { data.creado = S.pacientes[i].creado; S.pacientes[i] = data; }
    addAct(`Paciente <strong>${nom} ${ape}</strong> actualizado`, 'amber');
  } else {
    data.creado = new Date().toISOString();
    S.pacientes.unshift(data);
    addAct(`Nuevo paciente <strong>${nom} ${ape}</strong>`, 'green');
  }
  save(); closeModal('modal-paciente'); renderPacientes(); updateDashboard();
  toast(id ? 'Paciente actualizado' : 'Paciente registrado');
}

function renderPacientes() {
  const q = (document.getElementById('pac-search')?.value || '').toLowerCase();
  const sex = document.getElementById('filter-sex')?.value || '';
  const perPage = parseInt(document.getElementById('pac-per-page')?.value || '25');
  let list = S.pacientes.filter(p => {
    const matchQ = !q || (p.nombres + ' ' + p.apellidos + (p.dni || '') + (p.antecedentes || '')).toLowerCase().includes(q)
      || S.historial.some(h => h.pacienteId === p.id && (h.diagnostico || '').toLowerCase().includes(q));
    return matchQ && (!sex || p.sexo === sex);
  });
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  if (pacPage >= totalPages) pacPage = 0;
  const paged = list.slice(pacPage * perPage, (pacPage + 1) * perPage);

  const infoEl = document.getElementById('pac-pag-info');
  const pagEl  = document.getElementById('pac-pagination');
  const el     = document.getElementById('pac-list');
  const cntLbl = document.getElementById('pac-count-lbl');
  if (cntLbl) cntLbl.textContent = `${total.toLocaleString('es-PE')} paciente${total !== 1 ? 's' : ''} registrado${total !== 1 ? 's' : ''}`;
  if (infoEl) infoEl.innerHTML = `<span>Mostrando ${paged.length ? pacPage * perPage + 1 : 0}–${Math.min((pacPage + 1) * perPage, total)} de ${total.toLocaleString('es-PE')} pacientes</span>`;

  if (!paged.length) {
    el.innerHTML = `<div class="empty"><i class="fas fa-users"></i><h3>${S.pacientes.length ? 'Sin resultados' : 'Sin pacientes'}</h3><p>${S.pacientes.length ? 'Intenta con otro término' : 'Registra el primer paciente'}</p></div>`;
    if (pagEl) pagEl.innerHTML = '';
    return;
  }

  el.innerHTML = paged.map(p => {
    const ult = S.historial.filter(h => h.pacienteId === p.id).sort((a, b) => b.fecha > a.fecha ? 1 : -1)[0];
    const bolCount = S.boletas.filter(b => b.pacienteId === p.id).length;
    return `<div class="pac-item" onclick="verPaciente('${p.id}')">
      <div class="pac-av" style="background:${pacColor(p.id)}">${initials(p.nombres + ' ' + p.apellidos)}</div>
      <div class="pac-info">
        <h4>${p.nombres} ${p.apellidos}</h4>
        <p>DNI: ${p.dni || '—'} · ${p.sexo === 'M' ? '♂ Masc.' : p.sexo === 'F' ? '♀ Fem.' : '—'} · ${p.edad ? p.edad + ' años' : '—'}${ult ? ' · Última: ' + ult.fecha : ' · Sin consultas'}${bolCount ? ` · <span style="color:var(--teal)">${bolCount} boleta${bolCount > 1 ? 's' : ''}</span>` : ''}</p>
      </div>
      <div class="pac-actions" onclick="event.stopPropagation()">
        <button class="btn btn-outline btn-icon btn-sm" title="Editar" onclick="editarPaciente('${p.id}')"><i class="fas fa-edit"></i></button>
        <button class="btn btn-icon btn-sm" style="background:var(--red-l);color:var(--red)" title="Eliminar" onclick="eliminarPaciente('${p.id}')"><i class="fas fa-trash"></i></button>
      </div>
    </div>`;
  }).join('');

  // Paginación
  if (pagEl) {
    let html = '';
    if (totalPages > 1) {
      html += `<button class="pag-btn" onclick="pacPage=Math.max(0,pacPage-1);renderPacientes()" ${pacPage === 0 ? 'disabled' : ''}>‹</button>`;
      const start = Math.max(0, pacPage - 2);
      const end   = Math.min(totalPages - 1, pacPage + 2);
      if (start > 0) html += `<button class="pag-btn" onclick="pacPage=0;renderPacientes()">1</button>${start > 1 ? '<span style="padding:5px 4px;font-size:12px;color:var(--slate-400)">…</span>' : ''}`;
      for (let i = start; i <= end; i++) html += `<button class="pag-btn ${i === pacPage ? 'active' : ''}" onclick="pacPage=${i};renderPacientes()">${i + 1}</button>`;
      if (end < totalPages - 1) html += `${end < totalPages - 2 ? '<span style="padding:5px 4px;font-size:12px;color:var(--slate-400)">…</span>' : ''}<button class="pag-btn" onclick="pacPage=${totalPages-1};renderPacientes()">${totalPages}</button>`;
      html += `<button class="pag-btn" onclick="pacPage=Math.min(${totalPages-1},pacPage+1);renderPacientes()" ${pacPage === totalPages - 1 ? 'disabled' : ''}>›</button>`;
    }
    pagEl.innerHTML = html;
  }
}

function verPaciente(id) {
  currentPacId = id;
  const p = S.pacientes.find(x => x.id === id); if (!p) return;
  document.getElementById('det-titulo').textContent = p.nombres + ' ' + p.apellidos;
  document.getElementById('det-nombre').textContent = p.nombres + ' ' + p.apellidos;
  document.getElementById('det-sub').textContent =
    (p.dni ? 'DNI: ' + p.dni : '') +
    (p.sexo ? ' · ' + (p.sexo === 'M' ? 'Masculino' : p.sexo === 'F' ? 'Femenino' : '—') : '') +
    (p.edad ? ' · ' + p.edad + ' años' : '');
  document.getElementById('det-avatar').textContent = initials(p.nombres + ' ' + p.apellidos);
  document.getElementById('det-info').innerHTML = `
    <div class="info-item"><label>DNI</label><p>${p.dni || '—'}</p></div>
    <div class="info-item"><label>Edad</label><p>${p.edad ? p.edad + ' años' : '—'}</p></div>
    <div class="info-item"><label>Sexo</label><p>${p.sexo === 'M' ? 'Masculino' : p.sexo === 'F' ? 'Femenino' : '—'}</p></div>
    <div class="info-item"><label>Teléfono</label><p>${p.telefono || '—'}</p></div>
    <div class="info-item"><label>Correo</label><p>${p.email || '—'}</p></div>
    <div class="info-item"><label>Dirección</label><p>${p.direccion || '—'}</p></div>
    <div class="info-item"><label>Emergencia</label><p>${p.emergencia || '—'}</p></div>
    ${p.antecedentes ? `<div class="info-item" style="grid-column:1/-1"><label>Antecedentes</label><p style="white-space:pre-wrap">${p.antecedentes}</p></div>` : ''}`;
  renderHistDet(); renderRecDet(); renderBoletasPac(); renderCitDet(); renderVitalesPaciente(); renderImagenesPaciente();
  gotoPage('detalle');
  document.querySelectorAll('#page-detalle .tab').forEach((t, i) => t.classList.toggle('active', i === 0));
  document.querySelectorAll('#page-detalle .tab-panel').forEach((t, i) => t.classList.toggle('active', i === 0));
}

function editarPaciente(id) {
  const p = S.pacientes.find(x => x.id === id); if (!p) return;
  document.getElementById('mpac-id').value = p.id;
  document.getElementById('mpac-nom').value = p.nombres;
  document.getElementById('mpac-ape').value = p.apellidos;
  document.getElementById('mpac-dni').value = p.dni || '';
  document.getElementById('mpac-edad').value = p.edad || '';
  document.getElementById('mpac-sex').value = p.sexo || '';
  document.getElementById('mpac-tel').value = p.telefono || '';
  document.getElementById('mpac-dir').value = p.direccion || '';
  document.getElementById('mpac-email').value = p.email || '';
  document.getElementById('mpac-emer').value = p.emergencia || '';
  document.getElementById('mpac-ant').value = p.antecedentes || '';
  document.getElementById('mpac-title').textContent = 'Editar paciente';
  openModal('modal-paciente');
}

function editarPacienteActual() { if (currentPacId) editarPaciente(currentPacId); }

function eliminarPaciente(id) {
  if (!confirm('¿Mover este paciente a la papelera?')) return;
  const p = S.pacientes.find(x => x.id === id); if (!p) return;
  S.papelera.push({ ...p, eliminado: new Date().toISOString() });
  S.pacientes = S.pacientes.filter(x => x.id !== id);
  addAct(`Paciente <strong>${p.nombres} ${p.apellidos}</strong> eliminado`, 'red');
  save(); renderPacientes(); updateDashboard(); updateTrashBadge();
  toast('Movido a papelera', 'warn');
}

/* ═══════════════════════════════
   HISTORIAL DETALLE
═══════════════════════════════ */
function renderHistDet() {
  if (!currentPacId) return;
  const items = S.historial
    .filter(h => h.pacienteId === currentPacId)
    .sort((a, b) => (b.fechaHora || b.fecha) > (a.fechaHora || a.fecha) ? 1 : -1);
  document.getElementById('hist-count').textContent = items.length + ' consulta' + (items.length !== 1 ? 's' : '');
  const el = document.getElementById('historial-items');
  if (!items.length) { el.innerHTML = '<div class="empty"><i class="fas fa-file-medical"></i><h3>Sin consultas registradas</h3></div>'; return; }

  const grupos = {};
  items.forEach(h => {
    const d = new Date(h.fecha + 'T00:00:00');
    const key = d.getFullYear() + '-' + String(d.getMonth()).padStart(2, '0');
    const lbl = MESES[d.getMonth()] + ' ' + d.getFullYear();
    if (!grupos[key]) grupos[key] = { lbl, items: [] };
    grupos[key].items.push(h);
  });

  let html = '';
  Object.keys(grupos).sort((a, b) => b.localeCompare(a)).forEach(key => {
    const g = grupos[key];
    html += `<div style="margin-bottom:6px;margin-top:18px;display:flex;align-items:center;gap:10px">
      <div style="background:linear-gradient(135deg,var(--brand),var(--brand2));color:#fff;font-size:11px;font-weight:800;padding:4px 14px;border-radius:20px;letter-spacing:.04em">${g.lbl}</div>
      <div style="flex:1;height:1px;background:var(--slate-200)"></div>
      <div style="font-size:10px;color:var(--slate-400);font-weight:600">${g.items.length} consulta${g.items.length !== 1 ? 's' : ''}</div>
    </div>`;
    g.items.forEach(h => { html += buildHistItem(h); });
  });
  el.innerHTML = html;
}

function buildHistItem(h) {
  const sv = SEVI[h.gravedad] || SEVI.leve;
  const [cls, ...rest] = sv.split(' ');
  const v = h.vitales || {};
  const vItems = [
    v.pa && { lbl: 'P.A.', val: v.pa, u: 'mmHg' },
    v.fc && { lbl: 'F.C.', val: v.fc, u: 'lpm' },
    v.sat && { lbl: 'SatO₂', val: v.sat, u: '%' },
    v.temp && { lbl: 'Temp.', val: v.temp, u: '°C' },
    v.peso && { lbl: 'Peso', val: v.peso, u: 'kg' },
    v.imc && { lbl: 'IMC', val: v.imc, u: 'kg/m²' }
  ].filter(Boolean);
  const bol = S.boletas.find(b => b.histId === h.id);
  const cobro = S.cobros.find(c => c.histId === h.id);
  const monto = bol ? bol.monto : (cobro ? cobro.monto : null);
  const d = new Date(h.fecha + 'T00:00:00');
  const isVirtual = h.tipo === 'virtual';

  return `<div class="hist-item">
    <div class="hist-hd" onclick="toggleHist(this)">
      <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;flex-wrap:wrap">
        <div style="background:var(--brand-light);border:1.5px solid var(--brand-mid);border-radius:8px;padding:5px 10px;text-align:center;min-width:52px;flex-shrink:0">
          <div style="font-size:17px;font-weight:800;color:var(--brand2);line-height:1">${d.getDate()}</div>
          <div style="font-size:9px;font-weight:700;color:var(--brand);text-transform:uppercase">${d.toLocaleDateString('es-PE',{weekday:'short'})}</div>
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:700;color:var(--slate-900)">${h.diagnostico}</div>
          <div style="font-size:11px;color:var(--slate-500);margin-top:2px">${h.hora || ''} ${h.motivo ? '· ' + h.motivo : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
          ${isVirtual ? '<span class="badge b-virtual">📹 Virtual</span>' : ''}
          ${bol ? `<span class="badge b-teal">📄 ${bol.id}</span>` : ''}
          ${monto ? `<span style="font-size:10px;background:var(--green-l);color:var(--green);padding:2px 8px;border-radius:10px;font-weight:700">S/ ${parseFloat(monto).toFixed(2)}</span>` : ''}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;margin-left:8px">
        <span class="badge ${cls}">${rest.join(' ')}</span>
        ${bol ? `<button class="btn btn-icon btn-xs" style="background:var(--teal-l);color:var(--teal)" onclick="mostrarBoletaModal('${bol.id}');event.stopPropagation()" title="Ver boleta"><i class="fas fa-receipt"></i></button>` : ''}
        <button class="btn btn-icon btn-xs" style="background:var(--brand-light);color:var(--brand2)" onclick="generarPDFHist('${h.id}',event)" title="PDF"><i class="fas fa-file-pdf"></i></button>
        <button class="btn btn-icon btn-xs" style="background:var(--red-l);color:var(--red)" onclick="eliminarHist('${h.id}',event)" title="Eliminar"><i class="fas fa-trash"></i></button>
        <i class="fas fa-chevron-down" style="color:var(--slate-400);font-size:11px;transition:.2s"></i>
      </div>
    </div>
    <div class="hist-body">
      ${isVirtual && h.meetLink ? `<div style="margin-bottom:12px;padding:8px 12px;background:var(--purple-l);border-radius:9px;border-left:3px solid var(--purple)"><span style="font-size:11px;font-weight:700;color:var(--purple)">📹 Enlace de videollamada: </span><a href="${h.meetLink}" target="_blank" style="color:var(--purple);font-size:11px;font-weight:600">${h.meetLink}</a></div>` : ''}
      ${vItems.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
        ${vItems.map(vi => `<div style="background:var(--brand-light);border:1px solid var(--brand-mid);border-radius:8px;padding:8px 12px;text-align:center;min-width:72px">
          <div style="font-size:9px;font-weight:700;color:var(--brand);text-transform:uppercase;letter-spacing:.04em;margin-bottom:3px">${vi.lbl}</div>
          <div style="font-size:15px;font-weight:800;color:var(--brand2);line-height:1">${vi.val}</div>
          <div style="font-size:9px;color:var(--slate-400);margin-top:2px">${vi.u}</div>
        </div>`).join('')}
      </div>` : ''}
      <div class="h-grid">
        ${h.motivo    ? `<div class="hf"><label>Motivo</label><p>${h.motivo}</p></div>` : ''}
        ${h.sintomas  ? `<div class="hf"><label>Síntomas</label><p>${h.sintomas}</p></div>` : ''}
        ${h.relatoCronologico ? `<div class="hf full"><label>Relato cronológico</label><p style="white-space:pre-wrap">${h.relatoCronologico}</p></div>` : ''}
        ${h.diagnostico ? `<div class="hf"><label>Diagnóstico</label><p style="font-weight:700;color:var(--brand)">${h.diagnostico}</p></div>` : ''}
        ${h.tratamiento ? `<div class="hf"><label>Tratamiento</label><p>${h.tratamiento}</p></div>` : ''}
        ${h.indicacionesGenerales ? `<div class="hf full"><label>Indicaciones al paciente</label><p style="white-space:pre-wrap">${h.indicacionesGenerales}</p></div>` : ''}
        ${h.observaciones ? `<div class="hf full"><label>Observaciones</label><p style="white-space:pre-wrap">${h.observaciones}</p></div>` : ''}
        ${h.evolucion ? `<div class="hf"><label>Evolución</label><p>${h.evolucion}</p></div>` : ''}
        ${h.proximaCita ? `<div class="hf"><label>Próxima cita</label><p>${h.proximaCita}</p></div>` : ''}
      </div>
      ${Array.isArray(h.imagenes) && h.imagenes.length ? `
      <div style="margin-top:14px">
        <div class="sec-title" style="margin-bottom:8px"><i class="fas fa-x-ray"></i>Imágenes / Laboratorio adjuntos</div>
        <div class="img-upload-grid">
          ${h.imagenes.map(im => (im.tipo || '').includes('pdf')
            ? `<a href="${im.dataUrl}" target="_blank" class="img-thumb"><div class="img-thumb-pdf"><i class="fas fa-file-pdf"></i></div><span>${im.nombre}</span></a>`
            : `<a href="${im.dataUrl}" target="_blank" class="img-thumb"><img src="${im.dataUrl}" alt="${im.nombre}"><span>${im.nombre}</span></a>`
          ).join('')}
        </div>
      </div>` : ''}
    </div>
  </div>`;
}

function toggleHist(el) {
  const body = el.nextElementSibling;
  body.classList.toggle('open');
  const icon = el.querySelector('.fa-chevron-down');
  if (icon) icon.style.transform = body.classList.contains('open') ? 'rotate(180deg)' : '';
}

function eliminarHist(id, e) {
  e.stopPropagation();
  if (!confirm('¿Eliminar esta consulta?')) return;
  S.historial = S.historial.filter(h => h.id !== id);
  save(); renderHistDet(); renderHistorialGlobal(); updateDashboard();
  toast('Consulta eliminada', 'warn');
}

function generarPDFHist(histId, e) {
  e.stopPropagation();
  const h = S.historial.find(x => x.id === histId); if (!h) return;
  const p = S.pacientes.find(x => x.id === h.pacienteId);
  const recs = S.recetas.filter(r => r.pacienteId === h.pacienteId && r.fecha === h.fecha);
  const bol = S.boletas.find(b => b.histId === h.id);
  generarPDFCompletoPaciente(h, p, recs, null, bol);
}

/* ═══════════════════════════════
   HISTORIAL GLOBAL
═══════════════════════════════ */
function renderHistorialGlobal() {
  const selPac = document.getElementById('hist-filter-pac');
  const selMes = document.getElementById('hist-filter-mes');
  if (!selPac || !selMes) return;
  const prevPac = selPac.value, prevMes = selMes.value;
  selPac.innerHTML = '<option value="">Todos los pacientes</option>' +
    S.pacientes.map(p => `<option value="${p.id}">${p.nombres} ${p.apellidos}</option>`).join('');
  selPac.value = prevPac;
  const mesesSet = new Set();
  S.historial.forEach(h => { const d = new Date(h.fecha + 'T00:00:00'); mesesSet.add(d.getFullYear() + '-' + String(d.getMonth()).padStart(2, '0')); });
  selMes.innerHTML = '<option value="">Todos los meses</option>' +
    [...mesesSet].sort((a, b) => b.localeCompare(a)).map(m => {
      const [y, mo] = m.split('-');
      return `<option value="${m}">${MESES[parseInt(mo)]} ${y}</option>`;
    }).join('');
  selMes.value = prevMes;

  let items = S.historial.sort((a, b) => (b.fechaHora || b.fecha) > (a.fechaHora || a.fecha) ? 1 : -1);
  if (prevPac) items = items.filter(h => h.pacienteId === prevPac);
  if (prevMes) {
    const [fy, fm] = prevMes.split('-');
    items = items.filter(h => {
      const d = new Date(h.fecha + 'T00:00:00');
      return d.getFullYear() === parseInt(fy) && d.getMonth() === parseInt(fm);
    });
  }

  const cont = document.getElementById('historial-global-content');
  if (!items.length) {
    cont.innerHTML = '<div class="card"><div class="card-body"><div class="empty"><i class="fas fa-file-medical"></i><h3>Sin consultas en este período</h3></div></div></div>';
    return;
  }
  const grupos = {};
  items.forEach(h => {
    const d = new Date(h.fecha + 'T00:00:00');
    const key = d.getFullYear() + '-' + String(d.getMonth()).padStart(2, '0');
    const lbl = MESES[d.getMonth()] + ' ' + d.getFullYear();
    if (!grupos[key]) grupos[key] = { lbl, items: [] };
    grupos[key].items.push(h);
  });

  let html = `<div style="font-size:12px;color:var(--slate-500);margin-bottom:12px;font-weight:600">${items.length} consulta${items.length !== 1 ? 's' : ''} encontrada${items.length !== 1 ? 's' : ''}</div>`;
  Object.keys(grupos).sort((a, b) => b.localeCompare(a)).forEach(key => {
    const g = grupos[key];
    html += `<div style="margin-bottom:6px;margin-top:16px;display:flex;align-items:center;gap:10px">
      <div style="background:linear-gradient(135deg,var(--brand),var(--brand2));color:#fff;font-size:11px;font-weight:800;padding:4px 16px;border-radius:20px;letter-spacing:.04em">${g.lbl}</div>
      <div style="flex:1;height:1px;background:var(--slate-200)"></div>
      <div style="font-size:10px;color:var(--slate-400);font-weight:600">${g.items.length} consulta${g.items.length !== 1 ? 's' : ''}</div>
    </div>`;
    g.items.forEach(h => {
      const p = S.pacientes.find(x => x.id === h.pacienteId);
      const bol = S.boletas.find(b => b.histId === h.id);
      const cobro = S.cobros.find(c => c.histId === h.id);
      const monto = bol ? bol.monto : (cobro ? cobro.monto : null);
      const sv = SEVI[h.gravedad] || SEVI.leve;
      const [cls, ...rest] = sv.split(' ');
      const d = new Date(h.fecha + 'T00:00:00');
      html += `<div class="hist-item card" style="margin-bottom:8px;border-radius:11px;overflow:hidden">
        <div class="hist-hd" onclick="toggleHist(this)" style="padding:13px 16px">
          <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;flex-wrap:wrap">
            <div style="background:var(--brand-light);border:1.5px solid var(--brand-mid);border-radius:8px;padding:5px 10px;text-align:center;min-width:48px;flex-shrink:0">
              <div style="font-size:16px;font-weight:800;color:var(--brand2);line-height:1">${d.getDate()}</div>
              <div style="font-size:9px;font-weight:700;color:var(--brand);text-transform:uppercase">${d.toLocaleDateString('es-PE',{weekday:'short'})}</div>
            </div>
            <div style="flex:1;min-width:0">
              <div style="font-size:13px;font-weight:700;color:var(--slate-900)">${h.diagnostico}</div>
              <div style="font-size:11px;color:var(--slate-500);margin-top:2px">${p ? `<strong>${p.nombres} ${p.apellidos}</strong> ·` : ''} ${h.hora || ''} ${h.motivo ? '· ' + h.motivo : ''}</div>
            </div>
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
              ${h.tipo === 'virtual' ? '<span class="badge b-virtual">📹 Virtual</span>' : ''}
              ${bol ? `<span class="badge b-teal">📄 ${bol.id}</span>` : ''}
              ${monto ? `<span style="font-size:10px;background:var(--green-l);color:var(--green);padding:2px 8px;border-radius:10px;font-weight:700">S/ ${parseFloat(monto).toFixed(2)}</span>` : ''}
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;margin-left:8px">
            <span class="badge ${cls}">${rest.join(' ')}</span>
            ${p ? `<button class="btn btn-outline btn-xs" onclick="verPaciente('${p.id}');event.stopPropagation()"><i class="fas fa-user"></i></button>` : ''}
            <button class="btn btn-icon btn-xs" style="background:var(--brand-light);color:var(--brand2)" onclick="generarPDFHist('${h.id}',event)"><i class="fas fa-file-pdf"></i></button>
            <i class="fas fa-chevron-down" style="color:var(--slate-400);font-size:11px;transition:.2s"></i>
          </div>
        </div>
        <div class="hist-body" style="padding:15px 16px">
          <div class="h-grid">
            ${h.motivo    ? `<div class="hf"><label>Motivo</label><p>${h.motivo}</p></div>` : ''}
            ${h.sintomas  ? `<div class="hf"><label>Síntomas</label><p>${h.sintomas}</p></div>` : ''}
            ${h.tratamiento ? `<div class="hf"><label>Tratamiento</label><p>${h.tratamiento}</p></div>` : ''}
            ${h.observaciones ? `<div class="hf full"><label>Observaciones</label><p style="white-space:pre-wrap">${h.observaciones}</p></div>` : ''}
          </div>
        </div>
      </div>`;
    });
  });
  cont.innerHTML = html;
}

/* ═══════════════════════════════
   RECETAS
═══════════════════════════════ */
function renderRecDet() {
  if (!currentPacId) return;
  const items = S.recetas.filter(r => r.pacienteId === currentPacId).sort((a, b) => b.fecha > a.fecha ? 1 : -1);
  const docs  = S.recetasDocs.filter(r => r.pacienteId === currentPacId).sort((a, b) => b.fecha > a.fecha ? 1 : -1);
  const el = document.getElementById('recetas-items');

  let html = '';
  if (docs.length) {
    html += `<div style="margin-bottom:16px">
      <div class="sec-title" style="margin-bottom:8px"><i class="fas fa-file-pdf"></i>PDFs de receta guardados</div>
      ${docs.map(r => `
        <div class="rec-item">
          <div style="font-size:22px">📄</div>
          <div class="rec-info" style="flex:1">
            <h4>${r.diagnostico || 'Receta médica'}</h4>
            <p style="color:var(--slate-400);font-size:10px;margin-top:2px">${r.fecha}${r.hora ? ' ' + r.hora : ''}</p>
          </div>
          <button class="btn btn-outline btn-xs" onclick="verRecetaGuardada('${r.id}')"><i class="fas fa-eye"></i> Ver</button>
          <button class="btn btn-primary btn-xs" onclick="descargarRecetaGuardada('${r.id}')"><i class="fas fa-download"></i></button>
        </div>`).join('')}
    </div>`;
  }

  if (!items.length && !docs.length) { el.innerHTML = '<div class="empty"><i class="fas fa-prescription-bottle-alt"></i><h3>Sin recetas</h3></div>'; return; }

  if (items.length) {
    html += `<div class="sec-title" style="margin-bottom:8px"><i class="fas fa-pills"></i>Medicamentos prescritos</div>`;
    html += items.map(r => `
      <div class="rec-item">
        <div style="font-size:22px">💊</div>
        <div class="rec-info" style="flex:1">
          <h4>${r.medicamento}</h4>
          <p>${[r.dosis, r.via, r.frecuencia, r.duracion].filter(Boolean).join(' · ')}${r.indicaciones ? ' — ' + r.indicaciones : ''}</p>
          <p style="color:var(--slate-400);font-size:10px;margin-top:2px">${r.fecha}${r.hora ? ' ' + r.hora : ''}</p>
        </div>
        <button class="btn btn-icon btn-xs" style="background:var(--red-l);color:var(--red)" onclick="eliminarRec('${r.id}')"><i class="fas fa-trash"></i></button>
      </div>`).join('');
  }
  el.innerHTML = html;
}

/* ═══════════════════════════════
   SIGNOS VITALES — HISTORIAL POR PACIENTE (laboratorio clínico)
═══════════════════════════════ */
function renderVitalesPaciente() {
  if (!currentPacId) return;
  const el = document.getElementById('vitales-items');
  if (!el) return;
  const items = S.historial
    .filter(h => h.pacienteId === currentPacId && h.vitales && Object.values(h.vitales).some(v => v))
    .sort((a, b) => (b.fechaHora || b.fecha) > (a.fechaHora || a.fecha) ? 1 : -1);
  if (!items.length) { el.innerHTML = '<div class="empty"><i class="fas fa-heartbeat"></i><h3>Sin signos vitales registrados</h3></div>'; return; }
  el.innerHTML = `<div class="tw"><table>
    <thead><tr>
      <th>Fecha</th><th>P.A.</th><th>F.C.</th><th>SatO₂</th><th>F.R.</th><th>Temp.</th><th>Peso</th><th>Talla</th><th>IMC</th>
    </tr></thead>
    <tbody>
      ${items.map(h => { const v = h.vitales || {}; return `<tr>
        <td>${h.fecha}${h.hora ? ' <span style="color:var(--slate-400);font-size:11px">' + h.hora + '</span>' : ''}</td>
        <td>${v.pa || '—'}</td><td>${v.fc || '—'}</td><td>${v.sat || '—'}</td>
        <td>${v.fr || '—'}</td><td>${v.temp || '—'}</td><td>${v.peso || '—'}</td>
        <td>${v.talla || '—'}</td><td>${v.imc || '—'}</td>
      </tr>`; }).join('')}
    </tbody>
  </table></div>`;
}

/* ═══════════════════════════════
   IMÁGENES / LABORATORIO — POR PACIENTE
═══════════════════════════════ */
function renderImagenesPaciente() {
  if (!currentPacId) return;
  const el = document.getElementById('imagenes-items');
  if (!el) return;
  const items = S.historial
    .filter(h => h.pacienteId === currentPacId && Array.isArray(h.imagenes) && h.imagenes.length)
    .sort((a, b) => (b.fechaHora || b.fecha) > (a.fechaHora || a.fecha) ? 1 : -1);
  if (!items.length) { el.innerHTML = '<p class="empty" style="grid-column:1/-1"><i class="fas fa-x-ray"></i><h3>Sin imágenes adjuntas</h3></p>'; return; }
  let html = '';
  items.forEach(h => {
    h.imagenes.forEach(im => {
      const isPdf = (im.tipo || '').includes('pdf');
      html += `<a href="${im.dataUrl}" target="_blank" class="img-thumb" title="${im.nombre} — ${h.fecha}">
        ${isPdf
          ? `<div class="img-thumb-pdf"><i class="fas fa-file-pdf"></i></div>`
          : `<img src="${im.dataUrl}" alt="${im.nombre}">`}
        <span>${h.fecha}</span>
      </a>`;
    });
  });
  el.innerHTML = html;
}

function eliminarRec(id) {
  if (!confirm('¿Eliminar receta?')) return;
  S.recetas = S.recetas.filter(r => r.id !== id);
  save(); renderRecDet(); toast('Receta eliminada', 'warn');
}

function renderRecetasDocsGlobal() {
  const el = document.getElementById('recetas-docs-list');
  if (!el) return;
  const docs = [...S.recetasDocs].sort((a, b) => (b.fecha + (b.hora || '')) > (a.fecha + (a.hora || '')) ? 1 : -1).slice(0, 30);
  if (!docs.length) { el.innerHTML = '<p style="font-size:12px;color:var(--slate-400)">Aún no se ha guardado ninguna receta en PDF.</p>'; return; }
  el.innerHTML = docs.map(r => {
    const p = S.pacientes.find(x => x.id === r.pacienteId);
    return `<div class="rec-item">
      <div style="font-size:22px">📄</div>
      <div class="rec-info" style="flex:1">
        <h4>${p ? p.nombres + ' ' + p.apellidos : 'Paciente'}</h4>
        <p>${r.diagnostico || '—'}</p>
        <p style="color:var(--slate-400);font-size:10px;margin-top:2px">${r.fecha}${r.hora ? ' ' + r.hora : ''}</p>
      </div>
      <button class="btn btn-outline btn-xs" onclick="verRecetaGuardada('${r.id}')"><i class="fas fa-eye"></i> Ver</button>
      <button class="btn btn-primary btn-xs" onclick="descargarRecetaGuardada('${r.id}')"><i class="fas fa-download"></i></button>
    </div>`;
  }).join('');
}

function filtrarRecetas(per, btn) {
  recPeriodo = per;
  if (btn) { document.querySelectorAll('#page-recetas .range-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active'); }
  const recs = filtrarPorPeriodo(S.recetas, per);
  const el = document.getElementById('recetas-list');
  if (!recs.length) { el.innerHTML = '<div class="empty"><i class="fas fa-prescription-bottle-alt"></i><h3>Sin recetas en este período</h3></div>'; return; }
  el.innerHTML = recs.map(r => {
    const p = S.pacientes.find(x => x.id === r.pacienteId);
    return `<div class="rec-item">
      <div style="font-size:22px">💊</div>
      <div class="rec-info" style="flex:1">
        <h4>${r.medicamento}</h4>
        <p>${[r.dosis, r.via, r.frecuencia, r.duracion].filter(Boolean).join(' · ')}${r.indicaciones ? ' — ' + r.indicaciones : ''}</p>
        <p style="color:var(--slate-400);font-size:10px;margin-top:2px">${r.fecha}${r.hora ? ' ' + r.hora : ''} · ${p ? p.nombres + ' ' + p.apellidos : '—'}</p>
      </div>
    </div>`;
  }).join('');
}

/* ═══════════════════════════════
   FINANZAS
═══════════════════════════════ */
function filtrarPorPeriodo(arr, per) {
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  return arr.filter(x => {
    const d = new Date(x.fecha);
    if (per === 'dia')    return x.fecha === today;
    if (per === 'semana') { const ini = new Date(now); ini.setDate(now.getDate() - now.getDay()); return d >= ini; }
    if (per === 'mes')    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    if (per === 'anual')  return d.getFullYear() === now.getFullYear();
    return true;
  });
}

function updateFinStats() {
  const sum = arr => arr.reduce((a, c) => a + (parseFloat(c.monto) || 0), 0);
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('fin-dia', 'S/ ' + sum(filtrarPorPeriodo(S.cobros, 'dia')).toFixed(2));
  set('fin-sem', 'S/ ' + sum(filtrarPorPeriodo(S.cobros, 'semana')).toFixed(2));
  set('fin-mes', 'S/ ' + sum(filtrarPorPeriodo(S.cobros, 'mes')).toFixed(2));
  set('fin-anio', 'S/ ' + sum(filtrarPorPeriodo(S.cobros, 'anual')).toFixed(2));
}

function filtrarFinanzas(per, btn) {
  finPeriodo = per;
  if (btn) { document.querySelectorAll('#page-finanzas .range-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active'); }
  updateFinStats();
  const cobros = filtrarPorPeriodo(S.cobros, per).sort((a, b) => b.fecha > a.fecha ? 1 : -1);
  const tbody = document.getElementById('fin-tabla');
  if (!cobros.length) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--slate-400);padding:32px">Sin cobros en este período</td></tr>'; return; }
  tbody.innerHTML = cobros.map(c => {
    const p = S.pacientes.find(x => x.id === c.pacienteId);
    const bol = S.boletas.find(b => b.cobroId === c.id);
    return `<tr>
      <td>${c.fecha}${c.hora ? ` <span style="color:var(--slate-400);font-size:11px">${c.hora}</span>` : ''}</td>
      <td>${p ? p.nombres + ' ' + p.apellidos : '—'}</td>
      <td><span class="badge b-blue">${c.tipoPago || 'Efectivo'}</span></td>
      <td>${bol ? `<span class="badge b-teal" style="cursor:pointer" onclick="mostrarBoletaModal('${bol.id}')">${bol.id}</span>` : '<span style="font-size:11px;color:var(--slate-400)">—</span>'}</td>
      <td style="font-weight:800;color:var(--green)">S/ ${parseFloat(c.monto).toFixed(2)}</td>
      <td><button class="btn btn-icon btn-xs" style="background:var(--red-l);color:var(--red)" onclick="eliminarCobro('${c.id}')"><i class="fas fa-trash"></i></button></td>
    </tr>`;
  }).join('');
}

function eliminarCobro(id) {
  if (!confirm('¿Eliminar este cobro?')) return;
  S.cobros = S.cobros.filter(c => c.id !== id);
  save(); filtrarFinanzas(finPeriodo, null); toast('Cobro eliminado', 'warn');
}

function limpiarFinanzas() {
  if (!confirm('¿Eliminar TODOS los registros de caja?')) return;
  S.cobros = []; save(); filtrarFinanzas(finPeriodo, null); toast('Caja limpiada', 'warn');
}

/* ═══════════════════════════════
   REPORTES
═══════════════════════════════ */
function updateReportes() {
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('rp-pac', S.pacientes.length.toLocaleString('es-PE'));
  set('rp-hist', S.historial.length);
  set('rp-rec', S.recetas.length);
  set('rp-ing', 'S/ ' + S.cobros.reduce((a, c) => a + (parseFloat(c.monto) || 0), 0).toFixed(2));

  const freq = {};
  S.historial.forEach(h => { if (h.diagnostico) freq[h.diagnostico] = (freq[h.diagnostico] || 0) + 1; });
  const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const el = document.getElementById('rp-diags');
  if (!sorted.length) { el.innerHTML = '<p style="font-size:12px;color:var(--slate-400)">Sin datos</p>'; }
  else {
    const max = sorted[0][1];
    el.innerHTML = '<div class="bar-chart">' + sorted.map(([k, v]) =>
      `<div class="bar-row"><div class="bar-lbl" title="${k}">${k.slice(0, 17)}</div><div class="bar-track"><div class="bar-fill" style="width:${Math.round(v/max*100)}%"></div></div><div class="bar-val">${v}</div></div>`
    ).join('') + '</div>';
  }

  const total = S.pacientes.length;
  const m = S.pacientes.filter(p => p.sexo === 'M').length;
  const f = S.pacientes.filter(p => p.sexo === 'F').length;
  const sexEl = document.getElementById('rp-sexo');
  if (sexEl) sexEl.innerHTML = `<div style="display:flex;gap:12px;margin-top:4px">
    <div style="flex:1;text-align:center;background:var(--brand-light);border-radius:11px;padding:18px"><div style="font-size:28px;font-weight:800;color:var(--brand2)">${m}</div><div style="font-size:11px;color:var(--slate-500);margin-top:3px;font-weight:600">Masculino</div><div style="font-size:10px;color:var(--slate-400);margin-top:2px">${total ? Math.round(m/total*100) : 0}%</div></div>
    <div style="flex:1;text-align:center;background:#fce7f3;border-radius:11px;padding:18px"><div style="font-size:28px;font-weight:800;color:#db2777">${f}</div><div style="font-size:11px;color:var(--slate-500);margin-top:3px;font-weight:600">Femenino</div><div style="font-size:10px;color:var(--slate-400);margin-top:2px">${total ? Math.round(f/total*100) : 0}%</div></div>
  </div>`;

  const tbody = document.getElementById('rp-ultimas');
  if (tbody) {
    const rows = S.pacientes
      .map(p => { const ult = S.historial.filter(h => h.pacienteId === p.id).sort((a, b) => b.fecha > a.fecha ? 1 : -1)[0]; return { p, ult }; })
      .sort((a, b) => { if (!a.ult && !b.ult) return 0; if (!a.ult) return 1; if (!b.ult) return -1; return b.ult.fecha > a.ult.fecha ? 1 : -1; });
    tbody.innerHTML = rows.map(({ p, ult }) =>
      `<tr><td><strong>${p.nombres} ${p.apellidos}</strong></td><td>${p.dni || '—'}</td><td>${ult ? ult.fecha + (ult.hora ? ' ' + ult.hora : '') : 'Sin consultas'}</td><td>${ult ? ult.diagnostico : '—'}</td><td><button class="btn btn-outline btn-xs" onclick="verPaciente('${p.id}')"><i class="fas fa-eye"></i></button></td></tr>`
    ).join('');
  }
}

/* ═══════════════════════════════
   PAPELERA
═══════════════════════════════ */
function updateTrashBadge() {
  const el = document.getElementById('trash-count');
  if (el) el.textContent = S.papelera.length;
}

function renderPapelera() {
  const el = document.getElementById('trash-list');
  if (!S.papelera.length) { el.innerHTML = '<div class="empty"><i class="fas fa-trash-alt"></i><h3>Papelera vacía</h3></div>'; return; }
  el.innerHTML = S.papelera.map(p => `
    <div class="trash-item">
      <div class="pac-av" style="background:${pacColor(p.id)};width:38px;height:38px;font-size:12px">${initials(p.nombres + ' ' + p.apellidos)}</div>
      <div style="flex:1">
        <div style="font-size:13px;font-weight:700">${p.nombres} ${p.apellidos}</div>
        <div style="font-size:11px;color:var(--slate-500)">DNI: ${p.dni || '—'} · Eliminado: ${new Date(p.eliminado).toLocaleDateString('es-PE')}</div>
      </div>
      <button class="btn btn-success btn-xs" onclick="recuperarPac('${p.id}')"><i class="fas fa-undo"></i> Recuperar</button>
      <button class="btn btn-danger btn-xs" onclick="borrarDef('${p.id}')"><i class="fas fa-times"></i></button>
    </div>`).join('');
}

function recuperarPac(id) {
  const p = S.papelera.find(x => x.id === id); if (!p) return;
  delete p.eliminado;
  S.pacientes.unshift(p);
  S.papelera = S.papelera.filter(x => x.id !== id);
  addAct(`Paciente <strong>${p.nombres} ${p.apellidos}</strong> recuperado`, 'green');
  save(); renderPapelera(); renderPacientes(); updateDashboard(); updateTrashBadge();
  toast('Paciente recuperado');
}

function borrarDef(id) {
  if (!confirm('¿Eliminar permanentemente?')) return;
  S.papelera = S.papelera.filter(x => x.id !== id);
  save(); renderPapelera(); updateTrashBadge(); toast('Eliminado', 'warn');
}

function vaciarPapelera() {
  if (!S.papelera.length) { toast('Ya está vacía', 'warn'); return; }
  if (!confirm(`¿Eliminar permanentemente ${S.papelera.length} paciente(s)?`)) return;
  S.papelera = []; save(); renderPapelera(); updateTrashBadge(); toast('Papelera vaciada');
}

/* ═══════════════════════════════
   CONFIGURACIÓN
═══════════════════════════════ */
function guardarConfig() {
  S.doctor = {
    nombre:      document.getElementById('cfg-nombre').value.trim() || DOCTOR_DEFAULT.nombre,
    cmp:         document.getElementById('cfg-cmp').value.trim()    || DOCTOR_DEFAULT.cmp,
    ruc:         document.getElementById('cfg-ruc').value.trim()    || DOCTOR_DEFAULT.ruc,
    especialidad: document.getElementById('cfg-spec').value.trim()  || DOCTOR_DEFAULT.especialidad,
    tel:         document.getElementById('cfg-tel').value,
    email:       document.getElementById('cfg-email').value,
    dir:         document.getElementById('cfg-dir').value,
    firma:       document.getElementById('cfg-firma').value
  };
  save(); updateDoctorUI(); toast('Configuración guardada');
}

function reinicioCompleto() {
  if (!confirm('⚠️ REINICIO TOTAL: Se eliminarán TODOS los datos. ¿Continuar?')) return;
  if (!confirm('Última confirmación. Esta acción es irreversible. ¿Seguro?')) return;
  S = { loggedIn: true, doctor: { ...S.doctor }, pacientes: [], papelera: [], historial: [], recetas: [], citas: [], cobros: [], boletas: [], actividad: [], boletaSeq: 1, cloudKey: S.cloudKey || '', cloudBin: S.cloudBin || '' };
  save(); refreshAllViews(); toast('Sistema reiniciado', 'warn');
}

function exportarDatos() {
  const b = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = 'backup_mendoza_' + new Date().toISOString().split('T')[0] + '.json';
  a.click();
  toast('Backup exportado');
}

function importarBackupJSON(input) {
  const f = input.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      if (!data.pacientes) throw new Error('Formato inválido');
      if (!confirm(`¿Importar backup?\nPacientes: ${data.pacientes.length}\nHistorial: ${data.historial?.length || 0}`)) return;
      const key = S.cloudKey, bin = S.cloudBin;
      S = { ...data, cloudKey: key, cloudBin: bin };
      save(); refreshAllViews(); toast('Backup importado correctamente');
    } catch (er) { toast('Error al importar: ' + er.message, 'error'); }
  };
  reader.readAsText(f);
  input.value = '';
}

/* ═══════════════════════════════
   EXCEL
═══════════════════════════════ */
function exportarPacientesExcel() {
  if (typeof XLSX === 'undefined') { toast('SheetJS no disponible', 'error'); return; }
  const data = [
    ['nombres','apellidos','dni','edad','sexo','telefono','correo','direccion','emergencia','antecedentes','creado'],
    ...S.pacientes.map(p => [p.nombres,p.apellidos,p.dni||'',p.edad||'',p.sexo||'',p.telefono||'',p.email||'',p.direccion||'',p.emergencia||'',p.antecedentes||'',p.creado||''])
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{wch:20},{wch:20},{wch:12},{wch:8},{wch:8},{wch:14},{wch:28},{wch:30},{wch:28},{wch:40},{wch:22}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pacientes');
  XLSX.writeFile(wb, 'pacientes_mendoza_' + new Date().toISOString().split('T')[0] + '.xlsx');
  toast('Excel exportado (' + S.pacientes.length + ' registros)');
}
function importarPacientesExcel(input) {
  const f = input.files[0]; if (!f) return;
  if (typeof XLSX === 'undefined') { toast('SheetJS no disponible', 'error'); return; }
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const wb = XLSX.read(e.target.result, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
      if (!rows.length) { toast('Archivo vacío', 'error'); return; }
      const hdrs = rows[0].map(h => (h || '').toString().toLowerCase().trim());
      const col = name => hdrs.indexOf(name);
      const iNom = col('nombres'), iApe = col('apellidos');
      if (iNom < 0 || iApe < 0) { toast('El archivo debe tener columnas "nombres" y "apellidos"', 'error'); return; }
      const nuevos = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const nom = (r[iNom] || '').toString().trim();
        const ape = (r[iApe] || '').toString().trim();
        if (!nom || !ape) continue;
        nuevos.push({
          id: Date.now() + '_' + Math.random().toString(36).slice(2, 7) + '_' + i,
          nombres:     nom,
          apellidos:   ape,
          dni:         col('dni')         >= 0 ? (r[col('dni')]         || '').toString() : '',
          edad:        col('edad')        >= 0 ? (r[col('edad')]        || '').toString() : '',
          sexo:        col('sexo')        >= 0 ? (r[col('sexo')]        || '').toString().toUpperCase().charAt(0) : '',
          telefono:    col('telefono')    >= 0 ? (r[col('telefono')]    || '').toString() : '',
          email:       col('correo')      >= 0 ? (r[col('correo')]      || '').toString() : '',
          direccion:   col('direccion')   >= 0 ? (r[col('direccion')]   || '').toString() : '',
          emergencia:  col('emergencia')  >= 0 ? (r[col('emergencia')]  || '').toString() : '',
          antecedentes:col('antecedentes')>= 0 ? (r[col('antecedentes')]|| '').toString() : '',
          creado: new Date().toISOString()
        });
      }
      if (!nuevos.length) { toast('No se encontraron filas válidas', 'error'); return; }
      if (!confirm(`¿Importar ${nuevos.length} paciente(s) desde Excel?`)) return;
      S.pacientes = [...nuevos, ...S.pacientes];
      addAct(`Excel importado: <strong>${nuevos.length} pacientes</strong>`, 'green');
      save(); renderPacientes(); updateDashboard();
      toast(`${nuevos.length} pacientes importados correctamente`);
    } catch (er) { toast('Error al leer el archivo: ' + er.message, 'error'); }
  };
  reader.readAsArrayBuffer(f);
  input.value = '';
}

function descargarPlantillaExcel() {
  if (typeof XLSX === 'undefined') { toast('SheetJS no disponible', 'error'); return; }
  const data = [
    ['nombres','apellidos','dni','edad','sexo','telefono','correo','direccion','emergencia','antecedentes'],
    ['Juan Carlos','Pérez García','12345678','35','M','999888777','juan@email.com','Av. Lima 123','María García — 999111222 — Esposa','Alérgico a penicilina'],
    ['Ana María','López Torres','87654321','28','F','988777666','ana@email.com','Jr. Cusco 456','Pedro López — 988333444 — Padre','Diabetes tipo 2']
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{wch:18},{wch:18},{wch:12},{wch:7},{wch:7},{wch:14},{wch:26},{wch:28},{wch:30},{wch:35}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pacientes');
  XLSX.writeFile(wb, 'plantilla_pacientes.xlsx');
  toast('Plantilla descargada');
}

/* ═══════════════════════════════
   BÚSQUEDA GLOBAL
═══════════════════════════════ */
function globalSearch(q) {
  if (!q.trim()) return;
  gotoPage('pacientes');
  const inp = document.getElementById('pac-search');
  if (inp) { inp.value = q; pacPage = 0; renderPacientes(); }
}

/* ═══════════════════════════════
   PDF — RECETA (diseño "doble ticket": Receta + Indicaciones)
═══════════════════════════════ */
function formatearFechaBonita(fechaStr) {
  try {
    const d = new Date((fechaStr || new Date().toISOString().split('T')[0]) + 'T00:00:00');
    return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch (e) { return fechaStr || ''; }
}

// Construye y devuelve el documento jsPDF de la receta (no lo descarga ni lo guarda)
function crearDocReceta(h, p, meds) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const d = S.doctor;
  const PW = 297, PH = 210, margin = 10, gap = 8;
  const colW = (PW - margin * 2 - gap) / 2;
  const leftX = margin, rightX = margin + colW + gap;
  const topY = 10, cardH = 190, hdrH = 26, ftrH = 9;

  const validMeds = (meds || []).filter(m => (m.medicamento || m.med || '').trim());

  /* ---------- utilitario: tarjeta base con cabecera y pie ---------- */
  function dibujarTarjeta(x, titulo, subt1, subt2) {
    // sombra sutil
    doc.setFillColor(226, 232, 240);
    doc.roundedRect(x + 1.2, topY + 1.4, colW, cardH, 3, 3, 'F');
    // fondo blanco
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, topY, colW, cardH, 3, 3, 'FD');
    // cabecera azul (rectángulo sharp recortado dentro del borde redondeado)
    doc.setFillColor(26, 52, 97);
    doc.roundedRect(x, topY, colW, hdrH, 3, 3, 'F');
    doc.rect(x, topY + hdrH - 6, colW, 6, 'F'); // cuadra la parte inferior de la cabecera
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5);
    doc.text(titulo, x + colW / 2, topY + 9, { align: 'center' });
    if (subt1) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text(subt1, x + colW / 2, topY + 15.5, { align: 'center' }); }
    if (subt2) { doc.setFontSize(8); doc.text(subt2, x + colW / 2, topY + 20.5, { align: 'center' }); }
    // pie azul
    const ftrY = topY + cardH - ftrH;
    doc.setFillColor(26, 52, 97);
    doc.rect(x, ftrY, colW, ftrH - 3, 'F');
    doc.roundedRect(x, ftrY, colW, ftrH, 3, 3, 'F');
    doc.setFillColor(26, 52, 97);
    doc.rect(x, ftrY, colW, ftrH - 3.5, 'F');
    return { bodyY: topY + hdrH + 6, bodyBottom: ftrY - 3 };
  }

  /* =================== TARJETA IZQUIERDA — RECETA =================== */
  const L = dibujarTarjeta(leftX, 'RECETA MÉDICA', d.nombre, d.especialidad + ' · ' + d.cmp);
  let y = L.bodyY;

  doc.setDrawColor(219, 226, 240);
  doc.setTextColor(30, 41, 59);

  const fLbl = (txt, valor, yy) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(26, 52, 97);
    doc.text(txt, leftX + 6, yy);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(15, 23, 42);
    doc.text(String(valor || '—'), leftX + 6 + doc.getTextWidth(txt) + 3, yy);
    doc.setDrawColor(219, 226, 240);
    doc.line(leftX + 6, yy + 2.5, leftX + colW - 6, yy + 2.5);
  };

  fLbl('Paciente:', p ? (p.nombres + ' ' + p.apellidos) : '—', y);
  y += 9;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(26, 52, 97);
  doc.text('Edad:', leftX + 6, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(15, 23, 42);
  doc.text((p && p.edad ? p.edad + ' años' : '—'), leftX + 6 + doc.getTextWidth('Edad:') + 3, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(26, 52, 97);
  doc.text('Fecha:', leftX + colW / 2, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(15, 23, 42);
  doc.text(formatearFechaBonita(h.fecha), leftX + colW / 2 + doc.getTextWidth('Fecha:') + 3, y);
  doc.setDrawColor(219, 226, 240);
  doc.line(leftX + 6, y + 2.5, leftX + colW - 6, y + 2.5);
  y += 10;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(26, 52, 97);
  doc.text('Dx:', leftX + 6, y);
  doc.setFont('helvetica', 'italic'); doc.setFontSize(9.5); doc.setTextColor(15, 23, 42);
  doc.text(String(h.diagnostico || '—'), leftX + 6 + doc.getTextWidth('Dx:') + 3, y, { maxWidth: colW - 22 });
  doc.setDrawColor(219, 226, 240);
  doc.line(leftX + 6, y + 3, leftX + colW - 6, y + 3);
  y += 11;

  y += 5; // espacio antes de listar medicamentos (ya no se usa etiqueta "Rp.", el Dx es el encabezado natural)

  if (!validMeds.length) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(148, 163, 184);
    doc.text('Sin medicamentos prescritos.', leftX + 10, y);
    y += 8;
  } else {
    validMeds.forEach((m, i) => {
      const nombre = m.medicamento || m.med || '';
      const dosis  = m.dosis || '';
      const via    = m.via || 'V.O.';
      const freq   = m.frecuencia || m.freq || '';
      const dur    = m.duracion || m.dur || '';
      const lineaDetalle = [dosis, via, freq ? 'cada ' + freq : '', dur ? 'por ' + dur : ''].filter(Boolean).join('  ·  ');

      doc.setFillColor(37, 99, 235);
      doc.circle(leftX + 9, y - 1.3, 2.6, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(255, 255, 255);
      doc.text(String(i + 1), leftX + 9, y - 0.1, { align: 'center' });

      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(15, 23, 42);
      doc.text(nombre, leftX + 14, y, { maxWidth: colW - 20 });
      if (lineaDetalle) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
        doc.text(lineaDetalle, leftX + 14, y + 5, { maxWidth: colW - 20 });
        y += 5;
      }
      y += 10; // espaciado generoso entre medicamentos, sin apelmazar
    });
  }

  /* =================== TARJETA DERECHA — INDICACIONES =================== */
  const R = dibujarTarjeta(rightX, 'INDICACIONES', null, null);
  let yr = R.bodyY + 2;

  doc.setDrawColor(219, 226, 240);
  doc.line(rightX + 6, yr - 4, rightX + colW - 6, yr - 4);

  // construir lista de indicaciones: cada línea escrita por el médico (Tratamiento
  // indicado + Indicaciones generales) aparece como una viñeta independiente,
  // una debajo de la otra, además de las indicaciones propias de cada medicamento.
  const bullets = [];
  const splitLineas = (txt) => (txt || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
  splitLineas(h.tratamiento).forEach(t => bullets.push(t));
  splitLineas(h.indicacionesGenerales).forEach(t => bullets.push(t));
  validMeds.forEach(m => {
    const inds = m.indicaciones || ([...(m.inds || []), m.ind || ''].filter(Boolean).join(', '));
    if (inds) bullets.push((m.medicamento || m.med || '') + ': ' + inds);
  });

  doc.setFontSize(9.5); doc.setTextColor(30, 41, 59);
  if (!bullets.length) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(148, 163, 184);
    doc.text('Sin indicaciones adicionales.', rightX + 8, yr + 4);
    yr += 10;
  } else {
    bullets.forEach(b => {
      doc.setFillColor(37, 99, 235);
      doc.circle(rightX + 8, yr, 1.1, 'F');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(37, 99, 235);
      const lines = doc.splitTextToSize(b, colW - 22);
      doc.text(lines, rightX + 12, yr + 1.2);
      yr += lines.length * 5 + 6; // espaciado entre indicaciones
    });
  }

  if (h.proximaCita) {
    yr += 2;
    doc.setDrawColor(219, 226, 240);
    doc.line(rightX + 6, yr - 4, rightX + colW - 6, yr - 4);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(5, 150, 105);
    doc.text('Próximo control: ', rightX + 8, yr + 2);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
    doc.text(String(h.proximaCita), rightX + 8 + doc.getTextWidth('Próximo control: ') + 1, yr + 2);
    yr += 10;
  }

  // Firma (parte inferior de la tarjeta derecha)
  const firmaY = R.bodyBottom - 14;
  doc.setDrawColor(148, 163, 184);
  doc.line(rightX + colW / 2 - 32, firmaY, rightX + colW / 2 + 32, firmaY);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(26, 52, 97);
  doc.text(d.nombre, rightX + colW / 2, firmaY + 5, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
  doc.text(d.cmp + ' · ' + d.especialidad, rightX + colW / 2, firmaY + 9.5, { align: 'center' });

  /* ---------- pies con texto ---------- */
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(255, 255, 255);
  doc.text('CITAS: ' + (d.tel || '—'), leftX + colW / 2, topY + cardH - 3.2, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
  doc.text(d.nombre, rightX + colW / 2, topY + cardH - 3.2, { align: 'center' });

  return doc;
}

function generarPDFReceta(h, p, meds) {
  if (typeof jspdf === 'undefined' && typeof window.jspdf === 'undefined') {
    toast('jsPDF no disponible', 'error'); return;
  }
  const doc = crearDocReceta(h, p, meds);
  const nombre = (p ? p.apellidos.replace(/\s/g, '_') : 'paciente') + '_receta_' + (h.fecha || '').replace(/-/g, '') + '.pdf';
  doc.save(nombre);
  toast('Receta PDF generada y descargada');
}

// Genera la receta y la guarda dentro del sistema (localStorage) como PDF en base64,
// para que nunca se pierda aunque no se haya descargado manualmente.
function guardarRecetaEnSistema(h, p, meds) {
  try {
    if (typeof window.jspdf === 'undefined') return null;
    const doc = crearDocReceta(h, p, meds);
    const dataUrl = doc.output('datauristring');
    const rec = {
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      pacienteId: h.pacienteId,
      histId: h.id || null,
      fecha: h.fecha || new Date().toISOString().split('T')[0],
      hora: h.hora || '',
      diagnostico: h.diagnostico || '',
      pdfDataUrl: dataUrl
    };
    S.recetasDocs.unshift(rec);
    return rec;
  } catch (e) {
    console.warn('No se pudo guardar la receta en el sistema:', e);
    return null;
  }
}

// Abre en una nueva pestaña / descarga un PDF de receta previamente guardado
function verRecetaGuardada(id) {
  const rec = S.recetasDocs.find(r => r.id === id);
  if (!rec) { toast('Receta no encontrada', 'error'); return; }
  const w = window.open();
  if (w) { w.document.write(`<iframe src="${rec.pdfDataUrl}" style="border:none;width:100%;height:100%"></iframe>`); }
  else { toast('Habilita las ventanas emergentes para ver el PDF', 'error'); }
}

function descargarRecetaGuardada(id) {
  const rec = S.recetasDocs.find(r => r.id === id);
  if (!rec) return;
  const p = S.pacientes.find(x => x.id === rec.pacienteId);
  const a = document.createElement('a');
  a.href = rec.pdfDataUrl;
  a.download = (p ? p.apellidos.replace(/\s/g, '_') : 'paciente') + '_receta_' + (rec.fecha || '').replace(/-/g, '') + '.pdf';
  a.click();
}


/* ═══════════════════════════════
   PDF — BOLETA
═══════════════════════════════ */
function generarPDFBoleta(bol, p) {
  if (typeof window.jspdf === 'undefined') { toast('jsPDF no disponible', 'error'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [148, 210] });
  const d = S.doctor;
  const W = 148, m = 12;
  const igv  = bol.monto / 1.18 * 0.18;
  const base = bol.monto / 1.18;

  // Cabecera
  doc.setFillColor(26, 52, 97);
  doc.rect(0, 0, W, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12); doc.setFont('helvetica', 'bold');
  doc.text(d.nombre.toUpperCase(), W / 2, 11, { align: 'center' });
  doc.setFontSize(8); doc.setFont('helvetica', 'normal');
  doc.text(d.especialidad + '  ·  ' + d.cmp, W / 2, 17, { align: 'center' });
  doc.text('RUC: ' + (d.ruc || '—'), W / 2, 22, { align: 'center' });
  doc.text(d.dir || 'Lima, Perú', W / 2, 27, { align: 'center' });

  // Banda boleta
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 32, W, 9, 'F');
  doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('BOLETA DE VENTA ELECTRÓNICA', W / 2, 38, { align: 'center' });

  let y = 47;
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8); doc.setFont('helvetica', 'bold');
  doc.text('N° ' + bol.id, m, y);
  doc.setFont('helvetica', 'normal');
  doc.text('Fecha: ' + bol.fecha + (bol.hora ? '  ' + bol.hora : ''), W - m, y, { align: 'right' });
  y += 6;

  // Datos cliente
  doc.setFillColor(239, 246, 255);
  doc.roundedRect(m, y, W - m * 2, 20, 2, 2, 'F');
  doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text('CLIENTE', m + 3, y + 5);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59); doc.setFontSize(8);
  doc.text('Nombre: ' + (p ? p.nombres + ' ' + p.apellidos : '—'), m + 3, y + 11);
  doc.text('DNI: ' + (p?.dni || '—') + '   Pago: ' + (bol.tipoPago || 'Efectivo') + '   Moneda: SOL', m + 3, y + 17);
  y += 24;

  // Tabla ítems
  doc.setFillColor(26, 52, 97);
  doc.rect(m, y, W - m * 2, 7, 'F');
  doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('CÓD.', m + 2, y + 4.5);
  doc.text('DESCRIPCIÓN', m + 18, y + 4.5);
  doc.text('CANT.', W - m - 28, y + 4.5);
  doc.text('PRECIO', W - m - 10, y + 4.5);
  y += 7;

  doc.setFillColor(248, 250, 252);
  doc.rect(m, y, W - m * 2, 14, 'F');
  doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
  doc.text('331274', m + 2, y + 6);
  doc.text('Atención Médica', m + 18, y + 5);
  doc.setFontSize(7); doc.setTextColor(100, 116, 139);
  doc.text(bol.diagnostico || '', m + 18, y + 10, { maxWidth: W - m * 2 - 50 });
  doc.setFontSize(8); doc.setTextColor(30, 41, 59);
  doc.text('1.00', W - m - 24, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.text('S/ ' + parseFloat(bol.monto).toFixed(2), W - m - 2, y + 6, { align: 'right' });
  y += 17;

  // Totales
  doc.setDrawColor(203, 213, 225);
  doc.line(m, y, W - m, y); y += 4;
  doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(71, 85, 105);
  doc.text('Valor Venta Gravada:', m, y + 5);
  doc.text('S/ ' + base.toFixed(2), W - m, y + 5, { align: 'right' });
  doc.text('IGV (18%):', m, y + 11);
  doc.text('S/ ' + igv.toFixed(2), W - m, y + 11, { align: 'right' });

  doc.setFillColor(26, 52, 97);
  doc.rect(m, y + 14, W - m * 2, 9, 'F');
  doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('IMPORTE TOTAL:', m + 3, y + 20);
  doc.text('S/ ' + parseFloat(bol.monto).toFixed(2), W - m - 2, y + 20, { align: 'right' });
  y += 26;

  doc.setFontSize(7); doc.setFont('helvetica', 'italic'); doc.setTextColor(71, 85, 105);
  doc.text(montoALetras(bol.monto), W / 2, y, { align: 'center' });
  y += 10;

  // Firma
  doc.setDrawColor(203, 213, 225);
  doc.line(W / 2 - 22, y + 8, W / 2 + 22, y + 8);
  doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text(d.nombre, W / 2, y + 13, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139);
  doc.text(d.cmp, W / 2, y + 18, { align: 'center' });

  // Pie
  doc.setFillColor(26, 52, 97);
  doc.rect(0, 200, W, 10, 'F');
  doc.setFontSize(6); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal');
  doc.text('Sistema Clínico Dr. Mendoza  ·  ' + new Date().toLocaleString('es-PE'), W / 2, 206, { align: 'center' });

  doc.save('boleta_' + bol.id + '.pdf');
  toast('Boleta PDF generada');
}

/* ═══════════════════════════════
   PDF — COMPLETO (consulta + boleta)
═══════════════════════════════ */
function generarPDFCompletoPaciente(h, p, meds, precio, bol) {
  if (typeof window.jspdf === 'undefined') { toast('jsPDF no disponible', 'error'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const d = S.doctor;
  const W = 210, mg = 18;

  const addHeader = (title) => {
    doc.setFillColor(26, 52, 97);
    doc.rect(0, 0, W, 38, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15); doc.setFont('helvetica', 'bold');
    doc.text(d.nombre.toUpperCase(), mg, 13);
    doc.setFontSize(9); doc.setFont('helvetica', 'normal');
    doc.text(d.especialidad + '  ·  ' + d.cmp, mg, 20);
    doc.text('RUC: ' + (d.ruc || '—') + '  ·  ' + (d.dir || ''), mg, 26);
    doc.setFillColor(37, 99, 235);
    doc.rect(0, 38, W, 10, 'F');
    doc.setFontSize(11); doc.setFont('helvetica', 'bold');
    doc.text(title, W / 2, 44.5, { align: 'center' });
  };

  const addSectionTitle = (doc, text, y, color = [26, 52, 97]) => {
    doc.setFillColor(...color);
    doc.rect(mg, y, W - mg * 2, 7, 'F');
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
    doc.text(text, mg + 4, y + 5);
    return y + 9;
  };

  // === PÁGINA 1: INFORME CLÍNICO ===
  addHeader('INFORME CLÍNICO DE CONSULTA');
  let y = 56;
  doc.setTextColor(30, 41, 59);

  // Paciente
  doc.setFillColor(239, 246, 255);
  doc.roundedRect(mg, y, W - mg * 2, 24, 3, 3, 'F');
  doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text('DATOS DEL PACIENTE', mg + 4, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59); doc.setFontSize(9);
  if (p) {
    doc.text('Nombre: ' + p.nombres + ' ' + p.apellidos, mg + 4, y + 12);
    doc.text('DNI: ' + (p.dni || '—') + '   Edad: ' + (p.edad || '—') + ' años   Sexo: ' + (p.sexo === 'M' ? 'Masculino' : p.sexo === 'F' ? 'Femenino' : '—'), mg + 4, y + 18);
    if (p.telefono) doc.text('Tel: ' + p.telefono + (p.email ? '   Email: ' + p.email : ''), mg + 4, y + 23);
  }
  y += 30;

  // Fecha y tipo
  doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text('Fecha:', mg, y);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
  doc.text((h.fecha || '') + (h.hora ? '  Hora: ' + h.hora : ''), mg + 16, y);
  const tipoLabel = h.tipo === 'virtual' ? '📹 Consulta Virtual' : '📋 Presencial';
  doc.setFont('helvetica', 'bold'); doc.setTextColor(37, 99, 235);
  doc.text(tipoLabel, W - mg, y, { align: 'right' });
  y += 8;

  // Signos vitales
  const v = h.vitales || {};
  const vItems = [
    v.pa   && { l: 'P. Arterial', v: v.pa,   u: 'mmHg' },
    v.fc   && { l: 'F. Cardíaca', v: v.fc,   u: 'lpm'  },
    v.sat  && { l: 'SatO₂',      v: v.sat,  u: '%'    },
    v.fr   && { l: 'F. Respir.', v: v.fr,   u: 'rpm'  },
    v.temp && { l: 'Temp.',       v: v.temp, u: '°C'   },
    v.peso && { l: 'Peso',        v: v.peso, u: 'kg'   },
    v.talla&& { l: 'Talla',       v: v.talla,u: 'm'    },
    v.imc  && { l: 'IMC',         v: v.imc,  u: 'kg/m²'}
  ].filter(Boolean);

  if (vItems.length) {
    y = addSectionTitle(doc, 'SIGNOS VITALES', y);
    const cols = 4, boxW = (W - mg * 2) / cols, boxH = 16;
    vItems.forEach((vi, i) => {
      const bx = mg + (i % cols) * boxW;
      const by = y + Math.floor(i / cols) * (boxH + 2);
      doc.setFillColor(i % 2 === 0 ? 239 : 248, i % 2 === 0 ? 246 : 250, i % 2 === 0 ? 255 : 252);
      doc.roundedRect(bx, by, boxW - 2, boxH, 2, 2, 'F');
      doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(100, 116, 139);
      doc.text(vi.l, bx + boxW / 2 - 1, by + 5, { align: 'center' });
      doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(37, 99, 235);
      doc.text(String(vi.v), bx + boxW / 2 - 1, by + 11, { align: 'center' });
      doc.setFontSize(6); doc.setFont('helvetica', 'normal'); doc.setTextColor(148, 163, 184);
      doc.text(vi.u, bx + boxW / 2 - 1, by + 15, { align: 'center' });
    });
    y += Math.ceil(vItems.length / cols) * (boxH + 2) + 4;
  }

  // Campos clínicos
  const campos = [
    { lbl: 'MOTIVO DE CONSULTA',      val: h.motivo },
    { lbl: 'RELATO CRONOLÓGICO',      val: h.relatoCronologico },
    { lbl: 'SÍNTOMAS Y SIGNOS',       val: h.sintomas },
    { lbl: 'DIAGNÓSTICO',             val: h.diagnostico, bold: true },
    { lbl: 'TRATAMIENTO',             val: h.tratamiento },
    { lbl: 'OBSERVACIONES CLÍNICAS',  val: h.observaciones },
    { lbl: 'EVOLUCIÓN',               val: h.evolucion },
    { lbl: 'PRÓXIMA CITA',            val: h.proximaCita },
  ];

  campos.forEach(c => {
    if (!c.val) return;
    if (y > 258) { doc.addPage(); addHeader('INFORME CLÍNICO (cont.)'); y = 56; }
    y = addSectionTitle(doc, c.lbl, y);
    doc.setFontSize(9); doc.setFont('helvetica', c.bold ? 'bold' : 'normal');
    doc.setTextColor(c.bold ? 26 : 30, c.bold ? 52 : 41, c.bold ? 97 : 59);
    const lines = doc.splitTextToSize(c.val, W - mg * 2 - 6);
    doc.text(lines, mg + 3, y + 1);
    y += lines.length * 5 + 5;
  });

  // Gravedad
  if (h.gravedad) {
    if (y > 265) { doc.addPage(); addHeader('INFORME CLÍNICO (cont.)'); y = 56; }
    const gevColors = { leve: [22,163,74], moderado: [202,138,4], grave: [234,88,12], critico: [220,38,38] };
    const gc = gevColors[h.gravedad] || gevColors.leve;
    doc.setFillColor(...gc);
    doc.roundedRect(mg, y, 60, 10, 2, 2, 'F');
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
    doc.text('Gravedad: ' + h.gravedad.toUpperCase(), mg + 4, y + 6.5);
    y += 14;
  }

  // Meet link si es virtual
  if (h.tipo === 'virtual' && h.meetLink) {
    if (y > 265) { doc.addPage(); addHeader('INFORME CLÍNICO (cont.)'); y = 56; }
    doc.setFillColor(237, 233, 254);
    doc.roundedRect(mg, y, W - mg * 2, 10, 2, 2, 'F');
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(109, 40, 217);
    doc.text('Enlace videollamada: ', mg + 4, y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.text(h.meetLink, mg + 44, y + 6.5);
    y += 14;
  }

  // Firma página 1
  y = Math.max(y + 8, 252);
  doc.setDrawColor(203, 213, 225);
  doc.line(W / 2 - 30, y, W / 2 + 30, y);
  doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text(d.nombre, W / 2, y + 5, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139); doc.setFontSize(7);
  doc.text(d.cmp + '  ·  ' + d.especialidad, W / 2, y + 10, { align: 'center' });

  // Pie pág 1
  doc.setFillColor(26, 52, 97);
  doc.rect(0, 285, W, 12, 'F');
  doc.setFontSize(7); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal');
  doc.text('Sistema Clínico Dr. Mendoza  ·  Generado: ' + new Date().toLocaleString('es-PE'), W / 2, 292, { align: 'center' });

  // === PÁGINA 2: RECETA ===
  const validMeds = (meds || []).filter(m => ((m.medicamento || m.med || '')).trim());
  if (validMeds.length) {
    doc.addPage();
    addHeader('RECETA MÉDICA');
    y = 56;
    doc.setTextColor(30, 41, 59);

    // Paciente compacto
    doc.setFillColor(239, 246, 255);
    doc.roundedRect(mg, y, W - mg * 2, 14, 3, 3, 'F');
    doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
    if (p) doc.text('Paciente: ' + p.nombres + ' ' + p.apellidos + (p.dni ? '  DNI: ' + p.dni : '') + (h.fecha ? '  Fecha: ' + h.fecha : ''), mg + 4, y + 9);
    y += 18;

    y = addSectionTitle(doc, 'Rp.   MEDICAMENTOS', y);

    validMeds.forEach((m, i) => {
      if (y > 252) { doc.addPage(); addHeader('RECETA (cont.)'); y = 56; }
      const nombre = m.medicamento || m.med || '';
      const dosis  = m.dosis || '';
      const via    = m.via || 'V.O.';
      const freq   = m.frecuencia || m.freq || '';
      const dur    = m.duracion   || m.dur  || '';
      const inds   = m.indicaciones || ([...(m.inds || []), m.ind || ''].filter(Boolean).join(', '));

      doc.setFillColor(i % 2 === 0 ? 248 : 255, i % 2 === 0 ? 250 : 255, i % 2 === 0 ? 252 : 255);
      doc.rect(mg, y, W - mg * 2, 23, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.rect(mg, y, W - mg * 2, 23, 'S');

      doc.setFillColor(37, 99, 235);
      doc.circle(mg + 5, y + 7, 3.5, 'F');
      doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
      doc.text(String(i + 1), mg + 5, y + 8.5, { align: 'center' });

      doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(15, 23, 42);
      doc.text(nombre, mg + 12, y + 8);
      doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(71, 85, 105);
      const l2 = [dosis, via, freq ? 'cada ' + freq : '', dur ? 'por ' + dur : ''].filter(Boolean).join('  —  ');
      doc.text(l2, mg + 12, y + 14);
      if (inds) {
        doc.setTextColor(37, 99, 235); doc.setFont('helvetica', 'italic');
        doc.text('↳ ' + inds, mg + 12, y + 20);
      }
      y += 26;
    });

    // Firma receta
    y = Math.max(y + 8, 252);
    doc.setDrawColor(203, 213, 225);
    doc.line(W / 2 - 30, y, W / 2 + 30, y);
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
    doc.text(d.nombre, W / 2, y + 5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139); doc.setFontSize(7);
    doc.text(d.cmp + '  ·  ' + d.especialidad, W / 2, y + 10, { align: 'center' });

    doc.setFillColor(26, 52, 97);
    doc.rect(0, 285, W, 12, 'F');
    doc.setFontSize(7); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal');
    doc.text('Sistema Clínico Dr. Mendoza  ·  Generado: ' + new Date().toLocaleString('es-PE'), W / 2, 292, { align: 'center' });
  }

  // === PÁGINA 3: BOLETA (si existe) ===
  if (bol) {
    doc.addPage();
    const igv  = bol.monto / 1.18 * 0.18;
    const base = bol.monto / 1.18;
    addHeader('BOLETA DE VENTA ELECTRÓNICA');
    y = 56;
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(9); doc.setFont('helvetica', 'bold');
    doc.text('N° ' + bol.id, mg, y);
    doc.setFont('helvetica', 'normal');
    doc.text('Fecha: ' + bol.fecha + (bol.hora ? '  ' + bol.hora : ''), W - mg, y, { align: 'right' });
    y += 8;

    doc.setFillColor(239, 246, 255);
    doc.roundedRect(mg, y, W - mg * 2, 22, 3, 3, 'F');
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
    doc.text('CLIENTE', mg + 4, y + 6);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59); doc.setFontSize(9);
    if (p) {
      doc.text('Nombre: ' + p.nombres + ' ' + p.apellidos, mg + 4, y + 12);
      doc.text('DNI: ' + (p.dni || '—') + '   Pago: ' + (bol.tipoPago || 'Efectivo') + '   Moneda: SOL', mg + 4, y + 18);
    }
    y += 26;

    // Tabla
    doc.setFillColor(26, 52, 97);
    doc.rect(mg, y, W - mg * 2, 8, 'F');
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
    doc.text('CÓD.', mg + 4, y + 5.5);
    doc.text('DESCRIPCIÓN', mg + 28, y + 5.5);
    doc.text('CANT.', W - mg - 36, y + 5.5);
    doc.text('PRECIO', W - mg - 10, y + 5.5);
    y += 8;

    doc.setFillColor(248, 250, 252);
    doc.rect(mg, y, W - mg * 2, 16, 'F');
    doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
    doc.text('331274', mg + 4, y + 7);
    doc.text('Atención Médica', mg + 28, y + 6);
    doc.setFontSize(7); doc.setTextColor(100, 116, 139);
    doc.text(bol.diagnostico || '', mg + 28, y + 12, { maxWidth: 100 });
    doc.setFontSize(9); doc.setTextColor(30, 41, 59);
    doc.text('1.00', W - mg - 32, y + 7);
    doc.setFont('helvetica', 'bold');
    doc.text('S/ ' + parseFloat(bol.monto).toFixed(2), W - mg - 2, y + 7, { align: 'right' });
    y += 19;

    doc.setDrawColor(203, 213, 225);
    doc.line(mg, y, W - mg, y); y += 5;
    doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(71, 85, 105);
    doc.text('Valor Venta Gravada:', mg, y + 5);
    doc.text('S/ ' + base.toFixed(2), W - mg, y + 5, { align: 'right' });
    doc.text('IGV (18%):', mg, y + 12);
    doc.text('S/ ' + igv.toFixed(2), W - mg, y + 12, { align: 'right' });

    doc.setFillColor(13, 148, 136);
    doc.rect(mg, y + 15, W - mg * 2, 11, 'F');
    doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
    doc.text('IMPORTE TOTAL:', mg + 4, y + 22);
    doc.text('S/ ' + parseFloat(bol.monto).toFixed(2), W - mg - 2, y + 22, { align: 'right' });
    y += 30;

    doc.setFontSize(8); doc.setFont('helvetica', 'italic'); doc.setTextColor(71, 85, 105);
    doc.text(montoALetras(bol.monto), W / 2, y, { align: 'center' });
    y += 14;

    doc.setDrawColor(203, 213, 225);
    doc.line(W / 2 - 30, y, W / 2 + 30, y);
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
    doc.text(d.nombre, W / 2, y + 5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139); doc.setFontSize(7);
    doc.text(d.cmp + '  ·  ' + d.especialidad, W / 2, y + 10, { align: 'center' });

    doc.setFillColor(26, 52, 97);
    doc.rect(0, 285, W, 12, 'F');
    doc.setFontSize(7); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal');
    doc.text('Sistema Clínico Dr. Mendoza  ·  Generado: ' + new Date().toLocaleString('es-PE'), W / 2, 292, { align: 'center' });
  }

  const nombre = (p ? p.apellidos.replace(/\s/g, '_') : 'paciente') + '_consulta_' + (h.fecha || '').replace(/-/g, '') + '.pdf';
  doc.save(nombre);
  toast('PDF completo generado (' + doc.getNumberOfPages() + ' páginas)');
}

/* ═══════════════════════════════
   PDF — HISTORIAL COMPLETO PACIENTE
═══════════════════════════════ */
function generarPDFPaciente() {
  if (!currentPacId) return;
  const p = S.pacientes.find(x => x.id === currentPacId); if (!p) return;
  const hists = S.historial.filter(h => h.pacienteId === currentPacId).sort((a, b) => b.fecha > a.fecha ? 1 : -1);
  if (!hists.length) { toast('Sin consultas para generar historial', 'warn'); return; }

  if (typeof window.jspdf === 'undefined') { toast('jsPDF no disponible', 'error'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const d = S.doctor;
  const W = 210, mg = 18;

  // Portada
  doc.setFillColor(26, 52, 97);
  doc.rect(0, 0, W, 45, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14); doc.setFont('helvetica', 'bold');
  doc.text(d.nombre.toUpperCase(), mg, 14);
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(d.especialidad + '  ·  ' + d.cmp, mg, 21);
  doc.text('RUC: ' + (d.ruc || '—') + '  ·  ' + (d.dir || ''), mg, 27);
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 45, W, 11, 'F');
  doc.setFontSize(11); doc.setFont('helvetica', 'bold');
  doc.text('HISTORIAL CLÍNICO COMPLETO DEL PACIENTE', W / 2, 52, { align: 'center' });

  let y = 64;
  doc.setFillColor(239, 246, 255);
  doc.roundedRect(mg, y, W - mg * 2, 28, 3, 3, 'F');
  doc.setFontSize(13); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text(p.nombres.toUpperCase() + ' ' + p.apellidos.toUpperCase(), mg + 4, y + 10);
  doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
  doc.text('DNI: ' + (p.dni || '—') + '   Edad: ' + (p.edad || '—') + ' años   Sexo: ' + (p.sexo === 'M' ? 'Masculino' : p.sexo === 'F' ? 'Femenino' : '—'), mg + 4, y + 18);
  doc.text('Tel: ' + (p.telefono || '—') + '   Email: ' + (p.email || '—'), mg + 4, y + 24);
  y += 32;

  doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text('Total de consultas: ' + hists.length, mg, y);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139);
  doc.text('Generado: ' + new Date().toLocaleString('es-PE'), W - mg, y, { align: 'right' });
  y += 10;

  hists.forEach((h, idx) => {
    if (y > 252 || idx === 0 && y > 200) { if (idx > 0) { doc.addPage(); y = 20; } }
    if (y > 252) { doc.addPage(); y = 20; }

    doc.setFillColor(26, 52, 97);
    doc.rect(mg, y, W - mg * 2, 8, 'F');
    doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
    doc.text('CONSULTA ' + (idx + 1) + '  —  ' + h.fecha + (h.hora ? '  ' + h.hora : '') + (h.tipo === 'virtual' ? '  [VIRTUAL]' : ''), mg + 4, y + 5.5);
    y += 10;

    const rows = [
      h.motivo       && ['Motivo', h.motivo],
      h.diagnostico  && ['Diagnóstico', h.diagnostico],
      h.tratamiento  && ['Tratamiento', h.tratamiento],
      h.observaciones&& ['Observaciones', h.observaciones],
      h.evolucion    && ['Evolución', h.evolucion],
      h.proximaCita  && ['Próxima cita', h.proximaCita],
    ].filter(Boolean);

    rows.forEach(([lbl, val]) => {
      if (y > 270) { doc.addPage(); y = 20; }
      doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(100, 116, 139);
      doc.text(lbl + ':', mg + 2, y + 4);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59); doc.setFontSize(8);
      const lines = doc.splitTextToSize(val, W - mg * 2 - 38);
      doc.text(lines, mg + 32, y + 4);
      y += lines.length * 4.5 + 3;
    });

    const v = h.vitales || {};
    const vt = [v.pa && 'PA: ' + v.pa, v.fc && 'FC: ' + v.fc, v.sat && 'SatO₂: ' + v.sat, v.temp && 'T°: ' + v.temp, v.peso && 'Peso: ' + v.peso + 'kg', v.imc && 'IMC: ' + v.imc].filter(Boolean);
    if (vt.length) {
      if (y > 270) { doc.addPage(); y = 20; }
      doc.setFontSize(7); doc.setFont('helvetica', 'italic'); doc.setTextColor(71, 85, 105);
      doc.text('Vitales: ' + vt.join('  ·  '), mg + 2, y + 4);
      y += 7;
    }

    const sv = h.gravedad;
    if (sv) {
      const gc = { leve:[22,163,74], moderado:[202,138,4], grave:[234,88,12], critico:[220,38,38] }[sv] || [22,163,74];
      doc.setFillColor(...gc);
      doc.roundedRect(mg, y, 40, 6, 1, 1, 'F');
      doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
      doc.text(sv.toUpperCase(), mg + 4, y + 4.2);
      y += 9;
    }
    y += 6;
  });

  // Pie final
  doc.setFillColor(26, 52, 97);
  doc.rect(0, 285, W, 12, 'F');
  doc.setFontSize(7); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal');
  doc.text('Sistema Clínico Dr. Mendoza  ·  Generado: ' + new Date().toLocaleString('es-PE'), W / 2, 292, { align: 'center' });

  doc.save(p.apellidos.replace(/\s/g, '_') + '_historial_completo.pdf');
  toast('Historial PDF generado (' + doc.getNumberOfPages() + ' páginas)');
}

/* ═══════════════════════════════
   PDF — FINANZAS
═══════════════════════════════ */
function exportarFinanzasPDF() {
  if (typeof window.jspdf === 'undefined') { toast('jsPDF no disponible', 'error'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const d = S.doctor;
  const W = 297, mg = 14;
  const cobros = filtrarPorPeriodo(S.cobros, finPeriodo).sort((a, b) => b.fecha > a.fecha ? 1 : -1);
  const total  = cobros.reduce((a, c) => a + (parseFloat(c.monto) || 0), 0);

  doc.setFillColor(26, 52, 97);
  doc.rect(0, 0, W, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13); doc.setFont('helvetica', 'bold');
  doc.text('REPORTE DE CAJA  —  ' + d.nombre.toUpperCase(), mg, 11);
  doc.setFontSize(8); doc.setFont('helvetica', 'normal');
  doc.text(d.especialidad + '  RUC: ' + (d.ruc || '—') + '  Generado: ' + new Date().toLocaleString('es-PE'), mg, 17);

  let y = 28;
  doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
  doc.text('Total período: S/ ' + total.toFixed(2) + '  (' + cobros.length + ' cobros)', mg, y);
  y += 8;

  // Encabezados tabla
  const cols = [['FECHA', 30], ['PACIENTE', 70], ['TIPO PAGO', 35], ['BOLETA', 30], ['MONTO', 25]];
  let x = mg;
  doc.setFillColor(26, 52, 97);
  doc.rect(mg, y, W - mg * 2, 8, 'F');
  doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
  cols.forEach(([lbl, w]) => { doc.text(lbl, x + 2, y + 5.5); x += w; });
  y += 8;

  cobros.forEach((c, i) => {
    if (y > 185) { doc.addPage(); y = 20; }
    const p = S.pacientes.find(x => x.id === c.pacienteId);
    const bol = S.boletas.find(b => b.cobroId === c.id);
    doc.setFillColor(i % 2 === 0 ? 248 : 255, i % 2 === 0 ? 250 : 255, i % 2 === 0 ? 252 : 255);
    doc.rect(mg, y, W - mg * 2, 7, 'F');
    doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
    x = mg;
    const row = [
      c.fecha + (c.hora ? ' ' + c.hora : ''),
      p ? p.nombres + ' ' + p.apellidos : '—',
      c.tipoPago || 'Efectivo',
      bol ? bol.id : '—',
      'S/ ' + parseFloat(c.monto).toFixed(2)
    ];
    cols.forEach(([, w], idx) => {
      doc.text(row[idx].slice(0, Math.floor(w / 2.2)), x + 2, y + 5);
      x += w;
    });
    y += 7;
  });

  // Total
  y += 4;
  doc.setFillColor(13, 148, 136);
  doc.rect(mg, y, W - mg * 2, 9, 'F');
  doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('TOTAL DEL PERÍODO:', mg + 4, y + 6);
  doc.text('S/ ' + total.toFixed(2), W - mg - 4, y + 6, { align: 'right' });

  doc.save('finanzas_mendoza_' + new Date().toISOString().split('T')[0] + '.pdf');
  toast('Reporte finanzas exportado');
}

/* ═══════════════════════════════
   PDF — REPORTE GENERAL
═══════════════════════════════ */
function exportarReportePDF() {
  if (typeof window.jspdf === 'undefined') { toast('jsPDF no disponible', 'error'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const d = S.doctor;
  const W = 210, mg = 18;

  doc.setFillColor(26, 52, 97);
  doc.rect(0, 0, W, 42, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14); doc.setFont('helvetica', 'bold');
  doc.text(d.nombre.toUpperCase(), mg, 14);
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(d.especialidad + '  ·  ' + d.cmp, mg, 21);
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 42, W, 11, 'F');
  doc.setFontSize(11); doc.setFont('helvetica', 'bold');
  doc.text('REPORTE ESTADÍSTICO GENERAL', W / 2, 49, { align: 'center' });

  let y = 60;
  doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139);
  doc.text('Generado: ' + new Date().toLocaleString('es-PE'), W - mg, y, { align: 'right' });
  y += 8;

  // Métricas
  const total = S.cobros.reduce((a, c) => a + (parseFloat(c.monto) || 0), 0);
  const stats = [
    ['Pacientes registrados', S.pacientes.length],
    ['Total de consultas', S.historial.length],
    ['Recetas emitidas', S.recetas.length],
    ['Boletas emitidas', S.boletas.length],
    ['Ingresos totales', 'S/ ' + total.toFixed(2)],
  ];

  const bw = (W - mg * 2 - 12) / 3;
  stats.forEach((s, i) => {
    const bx = mg + (i % 3) * (bw + 6);
    const by = y + Math.floor(i / 3) * 26;
    doc.setFillColor(239, 246, 255);
    doc.roundedRect(bx, by, bw, 22, 3, 3, 'F');
    doc.setFontSize(14); doc.setFont('helvetica', 'bold'); doc.setTextColor(37, 99, 235);
    doc.text(String(s[1]), bx + bw / 2, by + 13, { align: 'center' });
    doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139);
    doc.text(s[0], bx + bw / 2, by + 19, { align: 'center' });
  });
  y += Math.ceil(stats.length / 3) * 26 + 8;

  // Top diagnósticos
  const freq = {};
  S.historial.forEach(h => { if (h.diagnostico) freq[h.diagnostico] = (freq[h.diagnostico] || 0) + 1; });
  const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (sorted.length) {
    doc.setFillColor(26, 52, 97);
    doc.rect(mg, y, W - mg * 2, 8, 'F');
    doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
    doc.text('DIAGNÓSTICOS MÁS FRECUENTES', mg + 4, y + 5.5);
    y += 10;
    const max = sorted[0][1];
    sorted.forEach(([k, v], i) => {
      if (y > 270) { doc.addPage(); y = 20; }
      doc.setFillColor(i % 2 === 0 ? 248 : 255, i % 2 === 0 ? 250 : 255, i % 2 === 0 ? 252 : 255);
      doc.rect(mg, y, W - mg * 2, 7, 'F');
      doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
      doc.text(k.slice(0, 55), mg + 3, y + 4.8);
      const barW = Math.round((W - mg * 2 - 80) * v / max);
      doc.setFillColor(37, 99, 235);
      doc.rect(W - mg - 45, y + 1.5, barW, 4, 'F');
      doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 52, 97);
      doc.text(String(v), W - mg - 2, y + 4.8, { align: 'right' });
      y += 7;
    });
  }

  doc.setFillColor(26, 52, 97);
  doc.rect(0, 285, W, 12, 'F');
  doc.setFontSize(7); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal');
  doc.text('Sistema Clínico Dr. Mendoza  ·  Generado: ' + new Date().toLocaleString('es-PE'), W / 2, 292, { align: 'center' });

  doc.save('reporte_estadistico_' + new Date().toISOString().split('T')[0] + '.pdf');
  toast('Reporte PDF generado');
}

/* ═══════════════════════════════
   JARVIS — ASISTENTE DE VOZ INTELIGENTE
   Se activa manualmente (botón) o diciendo "oye Jarvis" (si la
   activación por voz está encendida). Cada orden debe mencionar la
   palabra "Jarvis" (ej: "Jarvis, diagnóstico gastritis aguda").
   Usa síntesis de voz para responder y reconocimiento de voz para
   entender órdenes clínicas, de agenda, de datos del paciente y
   reproducción de música (vista previa vía iTunes Search API).
═══════════════════════════════ */
function normalizarTexto(s) {
  return (s || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // quita tildes
    .trim();
}

function jarvisSetStatus(text, estado) {
  const st = document.getElementById('jarvis-status'); if (st) st.textContent = text;
  const dot = document.getElementById('jarvis-status-dot'); if (dot) dot.className = estado || '';
}

function initJarvis() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const esSeguro = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!esSeguro) {
    // El reconocimiento de voz de Chrome es poco fiable (o no funciona) al abrir el
    // archivo directamente (file://). Avisamos claramente en vez de fallar en silencio.
    jarvisSetStatus('⚠️ Sube el sistema a https (GitHub Pages) para que la voz funcione', 'warn');
  }
  if (!SR) {
    jarvisSetStatus('Voz no disponible (usa Chrome o Edge)', 'warn');
    return;
  }
  jarvisRecognition = new SR();
  jarvisRecognition.lang = 'es-PE';
  jarvisRecognition.continuous = true;
  jarvisRecognition.interimResults = true;

  jarvisRecognition.onstart = () => { jarvisEscuchando = true; actualizarUIJarvis(true); };

  jarvisRecognition.onresult = (ev) => {
    let finalText = '';
    let interimText = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) finalText += t; else interimText += t;
    }
    const transcriptEl = document.getElementById('jarvis-transcript');
    if (transcriptEl && (finalText || interimText)) {
      transcriptEl.innerHTML = '<strong>🎙️ ' + (finalText || interimText) + '</strong>';
    }
    if (finalText.trim()) jarvisManejarFrase(finalText.trim());
  };

  jarvisRecognition.onerror = (ev) => {
    if (ev.error === 'no-speech' || ev.error === 'aborted') return; // normal en escucha continua
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
      jarvisEscuchando = false; actualizarUIJarvis(false);
      jarvisSetStatus('🚫 Permiso de micrófono bloqueado', 'err');
      toast('Permite el micrófono en la configuración del sitio (candado en la barra de direcciones) y vuelve a intentar', 'error');
      return;
    }
    if (ev.error === 'network') {
      jarvisSetStatus('⚠️ Sin conexión al servicio de voz', 'warn');
      toast('El reconocimiento de voz necesita conexión a internet', 'error');
      return;
    }
    jarvisSetStatus('Error: ' + ev.error, 'warn');
  };

  jarvisRecognition.onend = () => {
    if (jarvisEscuchando) { try { jarvisRecognition.start(); } catch (e) {} } // reinicia si seguía activo
  };

  iniciarModoEsperaJarvis();
}

// Si la preferencia "activación por voz" está encendida, empieza a escuchar en segundo plano
function iniciarModoEsperaJarvis() {
  if (S.prefs.jarvis && S.prefs.jarvisWake) iniciarEscuchaJarvis();
}

function toggleJarvisPanel() {
  document.getElementById('jarvis-panel')?.classList.toggle('open');
}

function actualizarUIJarvis(on) {
  document.getElementById('jarvis-mic-btn')?.classList.toggle('listening', on);
  document.getElementById('jarvis-fab')?.classList.toggle('listening', on);
  const lbl = document.getElementById('jarvis-mic-lbl'); if (lbl) lbl.textContent = on ? 'Escuchando... toca para detener' : 'Toca para hablar';
  jarvisSetStatus(on ? 'Escuchando' : 'Apagado', on ? 'ok' : '');
}

// Pide permiso de micrófono explícitamente la PRIMERA vez (fuerza el diálogo del
// navegador). Una vez concedido, se guarda en memoria y ya no se vuelve a pedir
// durante esta sesión — activar/desactivar Jarvis después no muestra el permiso de nuevo.
function iniciarEscuchaJarvis() {
  if (!jarvisRecognition || jarvisEscuchando) return;

  if (jarvisPermisoConcedido) {
    try { jarvisRecognition.start(); } catch (e) {}
    jarvisEscuchando = true;
    actualizarUIJarvis(true);
    return;
  }

  jarvisSetStatus('Solicitando permiso de micrófono...', 'warn');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    // Navegador sin soporte moderno: intenta arrancar directo
    jarvisPermisoConcedido = true;
    try { jarvisRecognition.start(); } catch (e) {}
    jarvisEscuchando = true; actualizarUIJarvis(true);
    jarvisDesbloquearVoz();
    return;
  }
  navigator.mediaDevices.getUserMedia({ audio: true })
    .then(stream => {
      stream.getTracks().forEach(t => t.stop()); // sólo necesitábamos confirmar el permiso
      jarvisPermisoConcedido = true; // ya no se volverá a pedir en esta sesión
      jarvisDesbloquearVoz();
      try { jarvisRecognition.start(); } catch (e) {
        // ya podría estar iniciado (p. ej. reinicio automático) — no es un error real
      }
      jarvisEscuchando = true; actualizarUIJarvis(true);
    })
    .catch(() => {
      jarvisEscuchando = false;
      actualizarUIJarvis(false);
      jarvisSetStatus('🚫 Sin permiso de micrófono', 'err');
      toast('Jarvis necesita permiso del micrófono. Revisa el ícono de candado en la barra de direcciones y elige "Permitir siempre".', 'error');
    });
}

function detenerEscuchaJarvis() {
  jarvisEscuchando = false;
  if (jarvisRecognition) { try { jarvisRecognition.stop(); } catch (e) {} }
  actualizarUIJarvis(false);
}

function toggleJarvisEscucha() {
  if (!jarvisRecognition) { toast('El reconocimiento de voz no está disponible en este navegador (usa Chrome/Edge y accede por https)', 'error'); return; }
  if (jarvisEscuchando) {
    detenerEscuchaJarvis();
    if (S.prefs.jarvisWake) { S.prefs.jarvisWake = false; save(); const wt = document.getElementById('jarvis-wake-toggle'); if (wt) wt.checked = false; }
  } else {
    iniciarEscuchaJarvis();
  }
}

function toggleJarvisWakeMode(checked) {
  S.prefs.jarvisWake = checked; save();
  if (checked) iniciarEscuchaJarvis(); else if (jarvisEscuchando) detenerEscuchaJarvis();
}

// La síntesis de voz de Chrome exige que la primera vez que se use haya ocurrido
// dentro de un gesto del usuario (clic). La "desbloqueamos" con una frase silenciosa
// justo cuando el usuario concede el permiso del micrófono (que también es un gesto).
function jarvisDesbloquearVoz() {
  if (jarvisVozDesbloqueada || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.getVoices(); // fuerza la carga de voces
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
    jarvisVozDesbloqueada = true;
  } catch (e) {}
}

// Síntesis de voz — Jarvis responde hablando (y siempre deja el texto visible en el panel
// y como notificación, para que funcione igual aunque el navegador no soporte voz)
function jarvisSpeak(text) {
  const transcriptEl = document.getElementById('jarvis-transcript');
  if (transcriptEl) transcriptEl.innerHTML = '<strong>🔊 ' + text + '</strong>';
  jarvisRegistrarAccion({ tipo: 'respuesta_voz', texto: text });
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-PE'; u.rate = 1.12; u.pitch = 1;
    const voces = window.speechSynthesis.getVoices();
    const voz = voces.find(v => v.lang && v.lang.toLowerCase().startsWith('es-pe')) ||
                voces.find(v => v.lang && v.lang.toLowerCase().startsWith('es'));
    if (voz) u.voice = voz;
    window.speechSynthesis.speak(u);
  } catch (e) {}
}

// Registro de acciones de Jarvis en formato estructurado (JSON), visible en el panel
// y en la consola del navegador — útil para depurar o integrar con otros sistemas.
let jarvisLog = [];
function jarvisRegistrarAccion(accion) {
  const entrada = { ts: new Date().toISOString(), ...accion };
  jarvisLog.unshift(entrada);
  jarvisLog = jarvisLog.slice(0, 25);
  console.log('[Jarvis]', JSON.stringify(entrada));
  const logEl = document.getElementById('jarvis-log');
  if (logEl) {
    logEl.textContent = JSON.stringify(entrada, null, 2);
  }
}

function jarvisSaludar() {
  const nombre = (S.doctor && S.doctor.nombre) || 'doctor';
  const msg = `Bienvenido, ${nombre}. ¿En qué puedo ayudarte?`;
  document.getElementById('jarvis-panel')?.classList.add('open');
  jarvisRegistrarAccion({ tipo: 'activacion', usuario: nombre });
  jarvisSpeak(msg);
  toast('👋 ' + msg);
  if (!jarvisEscuchando) iniciarEscuchaJarvis();
}

function jarvisDespedirse() {
  const nombre = (S.doctor && S.doctor.nombre) || 'doctor';
  const msg = `Hasta luego, ${nombre}.`;
  jarvisSpeak(msg);
  toast('👋 ' + msg);
  if (S.prefs.jarvisWake) {
    S.prefs.jarvisWake = false; save();
    const wt = document.getElementById('jarvis-wake-toggle'); if (wt) wt.checked = false;
  }
  detenerEscuchaJarvis();
  setTimeout(() => document.getElementById('jarvis-panel')?.classList.remove('open'), 1400);
}

// Coloca un valor en un campo, dispara sus eventos y da retroalimentación visual
function jarvisSetField(id, value, extra) {
  const el = document.getElementById(id);
  if (!el) return false;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.classList.add('jarvis-filled');
  setTimeout(() => el.classList.remove('jarvis-filled'), 1200);
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (typeof extra === 'function') extra();
  return true;
}

// Determina si debe rellenar el modal de paciente (mpac-) o el registro rápido (rp-)
function campoPacienteId(base) {
  const modalOpen = document.getElementById('modal-paciente')?.classList.contains('open');
  if (modalOpen) return 'mpac-' + base;
  const formRapido = document.getElementById('form-rapido');
  if (formRapido && formRapido.style.display !== 'none') return 'rp-' + base;
  return 'mpac-' + base;
}

/* ─────────── MÚSICA — vista previa vía iTunes Search API (sin YouTube ni Spotify) ─────────── */
async function reproducirCancionJarvis(query) {
  const q = (query || '').trim();
  if (!q) { jarvisSpeak('¿Qué canción quieres escuchar?'); return; }
  jarvisSpeak('Buscando ' + q);
  toast('🎵 Buscando: ' + q);
  try {
    const resp = await fetch('https://itunes.apple.com/search?media=music&limit=1&term=' + encodeURIComponent(q) + '&country=PE');
    const data = await resp.json();
    const track = data.results && data.results[0];
    if (!track || !track.previewUrl) {
      jarvisSpeak('No encontré esa canción');
      toast('No encontré resultados para "' + q + '"', 'error');
      return;
    }
    const audio = document.getElementById('jarvis-audio');
    if (!audio) return;
    audio.pause();
    audio.src = track.previewUrl;
    audio.currentTime = 0;           // siempre empieza desde el inicio
    audio.volume = jarvisVolumen / 100;
    audio.play().catch(() => {});
    const mini = document.getElementById('jarvis-music-mini');
    if (mini) mini.style.display = 'flex';
    const titleEl = document.getElementById('jarvis-music-title');
    const subEl = document.getElementById('jarvis-music-sub');
    if (titleEl) titleEl.textContent = track.trackName || q;
    if (subEl) subEl.textContent = track.artistName || '';
    jarvisSpeak('Reproduciendo ' + (track.trackName || q));
    toast('🎵 Reproduciendo: ' + (track.trackName || q) + ' (vista previa de 30s)');
  } catch (e) {
    jarvisSpeak('No pude conectarme para buscar música');
    toast('Sin conexión para buscar música', 'error');
  }
}

function detenerMusicaJarvis() {
  const audio = document.getElementById('jarvis-audio');
  if (audio) { audio.pause(); audio.src = ''; }
  const mini = document.getElementById('jarvis-music-mini');
  if (mini) mini.style.display = 'none';
  toast('Música detenida');
}

/* ─────────── VOLUMEN (música propia) Y BRILLO (visual de la app) — controles reales ─────────── */
function ajustarVolumenJarvis(delta, absoluto) {
  jarvisVolumen = typeof absoluto === 'number' ? Math.max(0, Math.min(100, Math.round(absoluto))) : Math.max(0, Math.min(100, jarvisVolumen + delta));
  const audio = document.getElementById('jarvis-audio');
  if (audio) audio.volume = jarvisVolumen / 100;
  const slider = document.getElementById('jarvis-vol-slider'); if (slider) slider.value = jarvisVolumen;
  const lbl = document.getElementById('jarvis-vol-val'); if (lbl) lbl.textContent = jarvisVolumen + '%';
  return jarvisVolumen;
}

function ajustarBrilloJarvis(delta, absoluto) {
  jarvisBrillo = typeof absoluto === 'number' ? Math.max(40, Math.min(150, Math.round(absoluto))) : Math.max(40, Math.min(150, jarvisBrillo + delta));
  document.documentElement.style.filter = `brightness(${jarvisBrillo / 100})`;
  const slider = document.getElementById('jarvis-brillo-slider'); if (slider) slider.value = jarvisBrillo;
  const lbl = document.getElementById('jarvis-brillo-val'); if (lbl) lbl.textContent = jarvisBrillo + '%';
  return jarvisBrillo;
}

/* ─────────── INTÉRPRETE DE FRASES ─────────── */
// Distancia de edición (Levenshtein) — permite reconocer "Jarvis" sin importar
// cómo lo transcriba el motor de voz (Yarbis, Harves, Jarbis, Yarves, etc.)
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[m][n];
}

function esParecidoAJarvis(palabra) {
  const w = (palabra || '').replace(/[^a-z]/g, '');
  if (w.length < 4 || w.length > 8) return false;
  return levenshtein(w, 'jarvis') <= 2;
}

function detectarJarvisEnFrase(norm) {
  return norm.split(/\s+/).some(esParecidoAJarvis);
}

// Devuelve lo que sigue después de la palabra "Jarvis" (o su variante mal escuchada);
// null si no se detectó ninguna mención a Jarvis en la frase.
function extraerTrasJarvis(textoOriginal) {
  const palabras = textoOriginal.split(/\s+/);
  for (let i = 0; i < palabras.length; i++) {
    if (esParecidoAJarvis(normalizarTexto(palabras[i]))) {
      return palabras.slice(i + 1).join(' ').replace(/^[,:.\-¡!¿?]+\s*/, '').trim();
    }
  }
  return null;
}

function jarvisManejarFrase(textoOriginal) {
  const norm = normalizarTexto(textoOriginal);
  if (!detectarJarvisEnFrase(norm)) return; // Jarvis solo reacciona si lo mencionan

  if (/desactiv/.test(norm)) { jarvisDespedirse(); return; }

  const resto = extraerTrasJarvis(textoOriginal);
  if (!resto || /^(oye|hola|ey|eh)?[\s.,!?]*$/.test(normalizarTexto(resto))) { jarvisSaludar(); return; }

  ejecutarComandoJarvis(resto);
}

function ejecutarComandoJarvis(resto) {
  const t = normalizarTexto(resto);
  const num = (s) => (s || '').replace(',', '.');
  let m, hecho = false;

  /* Hora */
  if (!hecho && /(que hora es|dime la hora|hora actual)/.test(t)) {
    const horaTxt = new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    jarvisSpeak('Son las ' + horaTxt);
    toast('🕒 ' + horaTxt);
    hecho = true;
  }

  /* Agendar cita */
  if (!hecho && /(agenda|programa)r?\s+(una\s+)?cita|nueva cita/.test(t)) {
    openModal('modal-cita');
    jarvisSpeak('Abriendo la agenda de citas');
    toast('📅 Agenda de citas abierta');
    const mp = resto.match(/para\s+([a-zA-ZÀ-ÿñÑ\s]+?)(?:\s+(el|para el|mañana|hoy|a las)|[.,]|$)/i);
    if (mp && mp[1]) {
      const buscado = normalizarTexto(mp[1].trim());
      const opt = [...document.querySelectorAll('#mcit-pac option')].find(o => buscado && normalizarTexto(o.textContent).includes(buscado));
      if (opt) document.getElementById('mcit-pac').value = opt.value;
    }
    if (t.includes('manana')) {
      const d = new Date(); d.setDate(d.getDate() + 1);
      jarvisSetField('mcit-fecha', d.toISOString().split('T')[0]);
    } else if (t.includes('hoy')) {
      jarvisSetField('mcit-fecha', new Date().toISOString().split('T')[0]);
    }
    hecho = true;
  }

  /* Música */
  if (!hecho && (m = resto.match(/reproduc(?:e|ir)\s+(?:una\s+)?(?:canci[oó]n|m[uú]sica)\s*(?:de\s+|relajante\s*)?(.*)/i) ||
                     resto.match(/pon(?:me)?\s+(?:una\s+)?(?:canci[oó]n|m[uú]sica)\s*(?:de\s+|relajante\s*)?(.*)/i))) {
    let query = (m[1] || '').trim();
    if (/relaj|tranquila|calmada/.test(t) && !query) query = 'relaxing lofi instrumental music';
    else if (/relaj|tranquila|calmada/.test(t) && query) query = query + ' relax';
    if (!query) query = 'música instrumental';
    reproducirCancionJarvis(query);
    hecho = true;
  }
  if (!hecho && /(detener|para|pausa)r?\s+(la\s+)?m[uú]sica/.test(t)) {
    detenerMusicaJarvis(); hecho = true;
  }

  /* Signos vitales */
  if (!hecho && (m = t.match(/presion(?:\s+arterial)?\s+(\d{2,3})\s*(?:sobre|\/|-|,| y )?\s*(\d{2,3})/))) {
    jarvisSetField('v-pa', m[1] + '/' + m[2]); hecho = true; jarvisSpeak('Presión arterial ' + m[1] + ' sobre ' + m[2]);
  }
  if (!hecho && (m = t.match(/frecuencia card[ií]?aca\s+(\d{2,3})/) || t.match(/pulso\s+(\d{2,3})/))) {
    jarvisSetField('v-fc', m[1]); hecho = true; jarvisSpeak('Frecuencia cardíaca ' + m[1] + ' latidos por minuto');
  }
  if (!hecho && (m = t.match(/saturaci[oó]?n(?:\s+de)?(?:\s+ox[ií]?geno)?\s+(\d{2,3})/))) {
    jarvisSetField('v-sat', m[1]); hecho = true; jarvisSpeak('Saturación ' + m[1] + ' por ciento');
  }
  if (!hecho && (m = t.match(/frecuencia respiratoria\s+(\d{1,2})/))) {
    jarvisSetField('v-fr', m[1]); hecho = true; jarvisSpeak('Frecuencia respiratoria ' + m[1]);
  }
  if (!hecho && (m = t.match(/temperatura\s+(\d{1,2}(?:[.,]\d)?)/))) {
    jarvisSetField('v-temp', num(m[1])); hecho = true; jarvisSpeak('Temperatura ' + num(m[1]) + ' grados');
  }
  if (!hecho && (m = t.match(/peso\s+(\d{1,3}(?:[.,]\d)?)/))) {
    jarvisSetField('v-peso', num(m[1]), calcIMC); hecho = true; jarvisSpeak('Peso ' + num(m[1]) + ' kilos');
  }
  if (!hecho && (m = t.match(/(?:talla|altura)\s+(\d(?:[.,]\d{1,2})?)/))) {
    jarvisSetField('v-talla', num(m[1]), calcIMC); hecho = true; jarvisSpeak('Talla ' + num(m[1]) + ' metros');
  }

  // Quita muletillas comunes para reconocer frases más naturales
  // (ej: "anota como diagnóstico..." o "el motivo es...")
  const restoLimpio = resto
    .replace(/^(anota|anotar|escribe|escribir|pon|coloca|registra|registrar|dime|di)\s+(que\s+)?(como\s+)?(el|la|los|las)?\s*/i, '')
    .replace(/^(el|la|los|las)\s+/i, '')
    .trim();

  /* Datos clínicos — reconoce el texto tal cual lo dijo el doctor */
  if (!hecho && (m = restoLimpio.match(/^motivo(?:\s+de\s+consulta)?\s*(?:es|:)?\s*(.+)/i))) {
    jarvisSetField('c-motivo', m[1].trim()); hecho = true; jarvisSpeak('Motivo registrado');
  }
  if (!hecho && (m = restoLimpio.match(/^diagn[oó]stico\s*(?:es|:)?\s*(.+)/i))) {
    jarvisSetField('c-diag', m[1].trim()); hecho = true; jarvisSpeak('Diagnóstico registrado');
  }
  if (!hecho && (m = restoLimpio.match(/^s[ií]ntomas?\s*(?:son|es|:)?\s*(.+)/i))) {
    jarvisSetField('c-sint', m[1].trim()); hecho = true; jarvisSpeak('Síntomas registrados');
  }
  if (!hecho && (m = restoLimpio.match(/^tratamiento\s*(?:indicado|es|:)?\s*(.+)/i))) {
    jarvisSetField('c-trat', m[1].trim()); hecho = true; jarvisSpeak('Tratamiento registrado');
  }
  if (!hecho && (m = restoLimpio.match(/^indicaciones\s*(?:generales|es|:)?\s*(.+)/i))) {
    jarvisSetField('c-indic', m[1].trim()); hecho = true; jarvisSpeak('Indicaciones registradas');
  }
  if (!hecho && (m = restoLimpio.match(/^observaciones\s*(?:es|:)?\s*(.+)/i))) {
    jarvisSetField('c-obs', m[1].trim()); hecho = true; jarvisSpeak('Observaciones registradas');
  }
  if (!hecho && (m = restoLimpio.match(/^pr[oó]xima\s+cita\s*(?:es|:)?\s*(.+)/i) || restoLimpio.match(/^pr[oó]ximo\s+control\s*(?:es|:)?\s*(.+)/i))) {
    jarvisSetField('c-prox', m[1].trim()); hecho = true; jarvisSpeak('Próxima cita registrada');
  }
  if (!hecho && (m = t.match(/precio\s+(\d+(?:[.,]\d{1,2})?)/))) {
    jarvisSetField('c-precio', num(m[1])); hecho = true; jarvisSpeak('Precio ' + num(m[1]) + ' soles');
  }

  /* Datos del paciente (nombre, apellidos, DNI, edad, sexo, teléfono) */
  if (!hecho && (m = restoLimpio.match(/^nombres?\s*(?:es|:)?\s*(.+)/i))) {
    jarvisSetField(campoPacienteId('nom'), m[1].trim()); hecho = true; jarvisSpeak('Nombres registrados');
  }
  if (!hecho && (m = restoLimpio.match(/^apellidos?\s*(?:es|:)?\s*(.+)/i))) {
    jarvisSetField(campoPacienteId('ape'), m[1].trim()); hecho = true; jarvisSpeak('Apellidos registrados');
  }
  if (!hecho && (m = t.match(/\bdni\s+(\d{6,8})/))) {
    jarvisSetField(campoPacienteId('dni'), m[1]); hecho = true; jarvisSpeak('D N I registrado');
  }
  if (!hecho && (m = t.match(/^edad\s+(\d{1,3})/))) {
    jarvisSetField(campoPacienteId('edad'), m[1]); hecho = true; jarvisSpeak('Edad ' + m[1] + ' años');
  }
  if (!hecho && /sexo\s+masculino/.test(t)) { jarvisSetField(campoPacienteId('sex'), 'M'); hecho = true; jarvisSpeak('Sexo masculino'); }
  if (!hecho && /sexo\s+femenino/.test(t)) { jarvisSetField(campoPacienteId('sex'), 'F'); hecho = true; jarvisSpeak('Sexo femenino'); }
  if (!hecho && (m = t.match(/tel[eé]?fono\s+([\d\s]{6,12})/))) {
    jarvisSetField(campoPacienteId('tel'), m[1].replace(/\s+/g, ' ').trim()); hecho = true; jarvisSpeak('Teléfono registrado');
  }

  /* Gravedad */
  if (!hecho) {
    const sevMap = { leve: 'leve', moderado: 'moderado', moderada: 'moderado', grave: 'grave', critico: 'critico' };
    for (const k in sevMap) {
      if (t.includes(k)) {
        const opt = [...document.querySelectorAll('.sev-opt')].find(o => normalizarTexto(o.textContent).includes(sevMap[k]));
        if (opt) { selSev(opt, sevMap[k]); hecho = true; jarvisSpeak('Gravedad ' + sevMap[k]); }
        break;
      }
    }
  }

  /* Volumen — controla la música que reproduce Jarvis (nivel real, con memoria) */
  if (!hecho && /volumen/.test(t)) {
    const mv = t.match(/volumen\s*(?:al)?\s*(\d{1,3})/);
    if (mv) { ajustarVolumenJarvis(0, parseInt(mv[1])); jarvisSpeak('Volumen ' + jarvisVolumen); }
    else if (/sub/.test(t)) { ajustarVolumenJarvis(20); jarvisSpeak('Volumen ' + jarvisVolumen); }
    else if (/baj/.test(t)) { ajustarVolumenJarvis(-20); jarvisSpeak('Volumen ' + jarvisVolumen); }
    else jarvisSpeak('Volumen actual ' + jarvisVolumen);
    hecho = true;
  }

  /* Brillo — ajusta el brillo visual de la propia aplicación (filtro CSS en tiempo real) */
  if (!hecho && /brillo/.test(t)) {
    const mb = t.match(/brillo\s*(?:al)?\s*(\d{1,3})/);
    if (mb) { ajustarBrilloJarvis(0, parseInt(mb[1])); jarvisSpeak('Brillo ' + jarvisBrillo); }
    else if (/sub|aumenta/.test(t)) { ajustarBrilloJarvis(15); jarvisSpeak('Brillo ' + jarvisBrillo); }
    else if (/baj|reduce|disminuye/.test(t)) { ajustarBrilloJarvis(-15); jarvisSpeak('Brillo ' + jarvisBrillo); }
    else jarvisSpeak('Brillo actual ' + jarvisBrillo);
    hecho = true;
  }

  /* Acciones de formulario */
  if (!hecho && /(agregar|nuevo|a[ñn]adir)\s+medicamento/.test(t)) {
    agregarMed(); hecho = true; jarvisSpeak('Medicamento agregado, completa los detalles');
  }
  if (!hecho && /guardar\s+consulta/.test(t)) {
    jarvisSpeak('Guardando la consulta'); hecho = true;
    setTimeout(() => finalizarConsulta(false, false), 300);
  }

  if (!hecho) {
    jarvisSpeak('No entendí esa orden');
    toast('🤖 No reconocí: "' + resto + '"', 'error');
  }

  jarvisRegistrarAccion({ tipo: 'comando', texto: resto, resuelto: hecho });
}

/* ═══════════════════════════════
   ARRANQUE
═══════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  if (S.loggedIn) {
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display = 'flex';
    initApp();
  }
});