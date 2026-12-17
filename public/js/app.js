/* ===STATE=== */
let session = null;
let currentView = 'dashboard';
let currentPeminjamanTab = 'form';
let formItems = [];
let rowCounter = 0;
let currentActivityRange = 30;
let assetsCache = [];
let usersCache = [];
let locationsCache = [];
let pendingPinjamAsetId = null;
const charts = {};
const THEME_KEY = 'asetlab_theme';

function updateThemeToggleLabel(theme){
  const dark = theme === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach(btn=>{
    btn.setAttribute('aria-label', dark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap');
    btn.title = dark ? 'Mode terang' : 'Mode gelap';
  });
}
function applyTheme(theme, persist){
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next;
  if(persist) localStorage.setItem(THEME_KEY, next);
  updateThemeToggleLabel(next);
  if(session && currentView === 'dashboard' && document.getElementById('view-dashboard').classList.contains('active')){
    renderDashboard();
  }
}
function toggleTheme(){
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
}
(function initTheme(){
  const saved = localStorage.getItem(THEME_KEY);
  applyTheme(saved === 'dark' ? 'dark' : 'light', false);
})();

const ICONS = {
  dashboard:'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>',
  aset:'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="M3.3 7 12 12l8.7-5"/><path d="M12 22V12"/></svg>',
  peminjaman:'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3"/><path d="M12 11v6"/><path d="m9 14 3 3 3-3"/></svg>',
  pengembalian:'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/></svg>',
  users:'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  edit:'<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
  trash:'<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  printer:'<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
  undo:'<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/></svg>',
  eye:'<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  x:'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
};

const ASET_KATEGORI = [
  { kode: 'P1', nama: 'Peralatan 1' },
  { kode: 'P2', nama: 'Peralatan 2' },
  { kode: 'P3', nama: 'Peralatan 3' },
  { kode: 'BU', nama: 'Bahan Umum' },
  { kode: 'SPL', nama: 'Sarana Penunjang Lab' }
];
const ASET_KATEGORI_NAMA = Object.fromEntries(ASET_KATEGORI.map(c => [c.kode, c.nama]));
function kategoriLabel(kode){
  return ASET_KATEGORI_NAMA[kode] || kode || '-';
}
function loanKodeVisible(l){
  return !!(l && Array.isArray(l.items) && l.items.length === 1 && l.items[0].asset_id);
}
function loanKodeText(l){
  return loanKodeVisible(l) ? l.kode : '-';
}

/* =============UTIL=============== */
function escapeHtml(str){
  return String(str ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function safeImageSrc(value){
  return /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(String(value ?? '')) ? value : '';
}
function cssVar(name){
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
function todayISO(){
  const d = new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function fmtTanggal(iso){
  if(!iso) return '-';
  const d = new Date(iso+'T00:00:00');
  return d.toLocaleDateString('id-ID', {day:'2-digit', month:'short', year:'numeric'});
}
function fmtTanggalPendek(iso){
  const d = new Date(iso+'T00:00:00');
  return d.toLocaleDateString('id-ID', {day:'2-digit', month:'short'});
}
function toast(msg, type){
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' '+type : '');
  el.textContent = msg;
  document.getElementById('toast-stack').appendChild(el);
  setTimeout(()=>{ el.style.opacity='0'; el.style.transition='opacity .25s'; setTimeout(()=>el.remove(),250); }, 3200);
}
function openModal(html, wide){
  document.getElementById('modal-root').innerHTML =
    '<div class="modal-backdrop" onmousedown="if(event.target===this) closeModal()">'+
      '<div class="modal-card'+(wide?' wide':'')+'">'+html+'</div>'+
    '</div>';
}
function closeModal(){ document.getElementById('modal-root').innerHTML=''; }
function initials(name){
  return (name||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
}
/** Wrap an api.* promise: shows a toast on error, force-logout on 401, rethrows so callers can bail out. */
async function guard(promise){
  try{
    return await promise;
  }catch(err){
    if(err.status===401){
      toast('Sesi berakhir, silakan login kembali.', 'error');
      logout();
    }else{
      toast(err.message, 'error');
    }
    throw err;
  }
}

/* ====================AUTH======================== */
document.getElementById('login-form').addEventListener('submit', async function(e){
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errBox = document.getElementById('login-error');
  errBox.style.display = 'none';
  try{
    const resp = await api.login(username, password);
    setToken(resp.token);
    session = resp.user;
    enterApp();
  }catch(err){
    errBox.textContent = err.message || 'Username atau kata sandi salah.';
    errBox.style.display = 'block';
  }
});

function enterApp(){
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app').style.display = 'grid';
  initSidebarState();
  document.getElementById('user-avatar').textContent = initials(session.nama);
  document.getElementById('user-name').textContent = session.nama;
  document.getElementById('user-role').textContent = session.role==='admin' ? 'Administrator' : session.kategori;
  buildNav();
  navigateTo(session.role==='admin' ? 'dashboard' : 'aset');
}

function logout(){
  setToken(null);
  session = null;
  document.getElementById('login-form').reset();
  document.getElementById('login-error').style.display='none';
  document.getElementById('app').style.display = 'none';
  document.getElementById('login-screen').style.display = 'grid';
}

function buildNav(){
  const isAdmin = session.role==='admin';
  const items = [];
  if(isAdmin) items.push(['dashboard','Dashboard']);
  items.push(['aset','Data Aset']);
  items.push(['peminjaman','Peminjaman']);
  items.push(['pengembalian','Pengembalian']);
  if(isAdmin) items.push(['users','Manajemen Pengguna']);
  document.getElementById('nav-container').innerHTML = items.map(([key,label])=>
    '<div class="nav-item" data-view="'+key+'" onclick="navigateTo(\''+key+'\')">'+ICONS[key]+'<span>'+label+'</span></div>'
  ).join('');
}

function toggleSidebar(){
  document.getElementById('app').classList.toggle('sidebar-open');
  // Chart.js tidak selalu menangkap ukuran akhir kontainer saat lebarnya berubah lewat
  // transisi CSS, jadi paksa semua grafik menghitung ulang ukurannya setelah animasi selesai.
  setTimeout(resizeAllCharts, 230);
}
function resizeAllCharts(){
  Object.values(charts).forEach(function(c){
    if(c && typeof c.resize === 'function') c.resize();
  });
}
window.addEventListener('resize', function(){
  clearTimeout(window.__resizeDebounce);
  window.__resizeDebounce = setTimeout(resizeAllCharts, 150);
});
function closeMobileSidebar(){
  if(window.innerWidth <= 980) document.getElementById('app').classList.remove('sidebar-open');
}
function initSidebarState(){
  const app = document.getElementById('app');
  if(window.innerWidth > 980) app.classList.add('sidebar-open');
  else app.classList.remove('sidebar-open');
}

/* ===========NAVIGATION============= */
const VIEW_TITLES = {
  dashboard:['Ringkasan','Dashboard'],
  aset:['Inventaris','Data Aset'],
  peminjaman:['Transaksi','Peminjaman'],
  pengembalian:['Transaksi','Pengembalian'],
  users:['Administrasi','Manajemen Pengguna']
};

async function navigateTo(view){
  currentView = view;
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.getElementById('view-'+view).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active', n.dataset.view===view));
  const [eyebrow,title] = VIEW_TITLES[view];
  document.getElementById('view-eyebrow').textContent = eyebrow;
  document.getElementById('view-title').textContent = title;

  if(view==='dashboard') await renderDashboard();
  if(view==='aset') await renderAsetView();
  if(view==='peminjaman') await renderPeminjamanView();
  if(view==='pengembalian') await renderPengembalianView();
  if(view==='users') await renderUsersView();
  closeMobileSidebar();
}

function statusBadgeClass(label){
  if(label==='Dikembalikan') return 'badge-neutral';
  if(label==='Terlambat') return 'badge-danger';
  if(label==='Menunggu Konfirmasi Admin') return 'badge-info';
  return 'badge-warn';
}

/* =========================DATA ASET============================ */
let asetCurrentPage = 1;
const ASET_PAGE_SIZE = 10;

/**
 * Status ketersediaan efektif: 'Maintenance' (manual, admin) selalu menang.
 * Selain itu dihitung otomatis: habis (tersedia=0) < sebagian (tersedia <= dipinjam) < tersedia.
 */
function ketersediaanInfo(a){
  if(a.status_admin==='Maintenance') return {key:'maintenance', label:'Maintenance', cls:'badge-neutral'};
  const dipinjam = a.jumlah_total - a.jumlah_tersedia - (a.jumlah_rusak||0);
  if(a.jumlah_tersedia<=0) return {key:'habis', label:'Habis Dipinjam', cls:'badge-danger'};
  if(a.jumlah_tersedia<=dipinjam) return {key:'sebagian', label:'Dipinjam Sebagian', cls:'badge-warn'};
  return {key:'tersedia', label:'Tersedia', cls:'badge-success'};
}

/** Komponen pagination generik yang bisa dipakai ulang untuk tabel manapun. */
function renderPagination(containerId, totalItems, pageSize, currentPage, onPageChange){
  const container = document.getElementById(containerId);
  if(!container) return;
  if(!totalItems){ container.innerHTML=''; return; }
  const totalPages = Math.max(1, Math.ceil(totalItems/pageSize));
  const startItem = (currentPage-1)*pageSize + 1;
  const endItem = Math.min(currentPage*pageSize, totalItems);

  const maxButtons = 5;
  let startPage = Math.max(1, currentPage - Math.floor(maxButtons/2));
  let endPage = Math.min(totalPages, startPage + maxButtons - 1);
  startPage = Math.max(1, endPage - maxButtons + 1);
  let pageButtons = '';
  for(let p=startPage; p<=endPage; p++){
    pageButtons += '<button class="'+(p===currentPage?'active':'')+'" data-page="'+p+'">'+p+'</button>';
  }

  container.innerHTML =
    '<div class="pg-info">Menampilkan '+startItem+'–'+endItem+' dari '+totalItems+' data</div>'+
    '<div class="pg-controls">'+
      '<button data-page="prev" '+(currentPage<=1?'disabled':'')+'>&laquo;</button>'+
      pageButtons+
      '<button data-page="next" '+(currentPage>=totalPages?'disabled':'')+'>&raquo;</button>'+
    '</div>';

  container.querySelectorAll('button[data-page]').forEach(btn=>{
    btn.addEventListener('click', function(){
      const p = btn.dataset.page;
      let newPage = currentPage;
      if(p==='prev') newPage = currentPage-1;
      else if(p==='next') newPage = currentPage+1;
      else newPage = parseInt(p,10);
      onPageChange(newPage);
    });
  });
}

async function renderAsetView(){
  const isAdmin = session.role==='admin';
  document.getElementById('btn-tambah-aset').style.display = isAdmin ? 'inline-flex' : 'none';

  const thead = document.getElementById('aset-table-head');
  thead.innerHTML = isAdmin
    ? '<tr><th>Kode</th><th>Nama Barang</th><th>Kategori</th><th>Lokasi</th><th>Jumlah</th><th>Tersedia</th><th>Kondisi</th><th>Ketersediaan</th><th></th></tr>'
    : '<tr><th>Nama Barang</th><th>Lokasi</th><th>Ketersediaan</th><th>Kondisi</th><th></th></tr>';

  const colCount = isAdmin ? 9 : 5;
  document.getElementById('aset-table-body').innerHTML = '<tr class="empty-row"><td colspan="'+colCount+'">Memuat data...</td></tr>';
  try{
    assetsCache = await guard(api.getAssets());
  }catch(e){ return; }

  const katSel = document.getElementById('aset-filter-kategori');
  if(isAdmin){
    katSel.innerHTML = '<option value="">Semua Kategori</option>' + ASET_KATEGORI.map(c=>'<option value="'+c.kode+'">'+escapeHtml(c.kode+' - '+c.nama)+'</option>').join('');
    katSel.style.display = '';
  }else{
    katSel.style.display = 'none';
  }

  asetCurrentPage = 1;
  renderAsetTable();
}
function resetAsetPageAndRender(){ asetCurrentPage = 1; renderAsetTable(); }
document.getElementById('aset-search').addEventListener('input', resetAsetPageAndRender);
document.getElementById('aset-filter-kategori').addEventListener('change', resetAsetPageAndRender);
document.getElementById('aset-filter-ketersediaan').addEventListener('change', resetAsetPageAndRender);

function kondisiBadgeClass(label){ return label==='Rusak Sebagian' ? 'badge-danger' : 'badge-success'; }
/** Jaga-jaga: kalau data lama/cache tidak punya kondisi_info, jangan sampai "undefined" muncul di layar. */
function kondisiLabel(a){ return a.kondisi_info || 'Baik'; }

function renderAsetTable(){
  const isAdmin = session.role==='admin';
  const q = document.getElementById('aset-search').value.trim().toLowerCase();
  const fk = document.getElementById('aset-filter-kategori').value;
  const fa = document.getElementById('aset-filter-ketersediaan').value;

  let rows = assetsCache.filter(a=>{
    if(q && !(a.nama.toLowerCase().includes(q) || a.lokasi.toLowerCase().includes(q) || (a.kode && a.kode.toLowerCase().includes(q)))) return false;
    if(isAdmin && fk && a.kategori!==fk) return false;
    if(fa && ketersediaanInfo(a).key!==fa) return false;
    return true;
  }).sort((a,b)=>a.nama.localeCompare(b.nama));

  const tbody = document.getElementById('aset-table-body');
  const colCount = isAdmin ? 9 : 5;
  if(!rows.length){
    tbody.innerHTML = '<tr class="empty-row"><td colspan="'+colCount+'">Tidak ada aset yang cocok dengan pencarian/filter.</td></tr>';
    document.getElementById('aset-pagination').innerHTML = '';
    return;
  }

  const totalPages = Math.max(1, Math.ceil(rows.length/ASET_PAGE_SIZE));
  if(asetCurrentPage > totalPages) asetCurrentPage = totalPages;
  if(asetCurrentPage < 1) asetCurrentPage = 1;
  const pageRows = rows.slice((asetCurrentPage-1)*ASET_PAGE_SIZE, asetCurrentPage*ASET_PAGE_SIZE);

  if(!isAdmin){
    tbody.innerHTML = pageRows.map(a=>{
      const ket = ketersediaanInfo(a);
      const bisaPinjam = a.jumlah_tersedia>0 && a.status_admin!=='Maintenance';
      return '<tr>'+
        '<td data-label="Nama Barang">'+escapeHtml(a.nama)+'</td>'+
        '<td data-label="Lokasi">'+escapeHtml(a.lokasi)+'</td>'+
        '<td data-label="Ketersediaan"><span class="badge '+ket.cls+'"><span class="dot"></span>'+ket.label+'</span></td>'+
        '<td data-label="Kondisi"><span class="badge '+kondisiBadgeClass(kondisiLabel(a))+'"><span class="dot"></span>'+kondisiLabel(a)+'</span></td>'+
        '<td class="cell-actions-cell" data-label="Aksi"><div class="cell-actions">'+
          '<button class="btn btn-accent btn-sm" onclick="pinjamAset('+a.id+')"'+(bisaPinjam?'':' disabled')+'>Pinjam</button>'+
          '<button class="btn btn-ghost btn-sm" onclick="openAsetDetailModal('+a.id+')" title="Detail">'+ICONS.eye+'</button>'+
        '</div></td>'+
      '</tr>';
    }).join('');
  }else{
    tbody.innerHTML = pageRows.map(a=>{
      const ket = ketersediaanInfo(a);
      const bisaPinjam = a.jumlah_tersedia>0 && a.status_admin!=='Maintenance';
      const actions =
        '<div class="cell-actions">'+
          '<button class="btn btn-accent btn-sm" onclick="pinjamAset('+a.id+')"'+(bisaPinjam?'':' disabled')+'>Pinjam</button>'+
          '<button class="btn btn-ghost btn-sm" onclick="openAsetDetailModal('+a.id+')" title="Detail">'+ICONS.eye+'</button>'+
          '<button class="btn btn-ghost btn-sm" onclick="openAsetModal('+a.id+')">'+ICONS.edit+'</button>'+
          '<button class="btn btn-danger btn-sm" onclick="deleteAset('+a.id+')">'+ICONS.trash+'</button>'+
        '</div>';
      return '<tr>'+
        '<td class="cell-code" data-label="Kode">'+escapeHtml(a.kode)+'</td>'+
        '<td data-label="Nama Barang">'+escapeHtml(a.nama)+(a.keterangan?'<div class="muted" style="font-size:11.5px;margin-top:2px;">'+escapeHtml(a.keterangan)+'</div>':'')+'</td>'+
        '<td data-label="Kategori">'+escapeHtml(a.kategori_nama || kategoriLabel(a.kategori))+'</td>'+
        '<td data-label="Lokasi">'+escapeHtml(a.lokasi)+'</td>'+
        '<td data-label="Jumlah">'+a.jumlah_total+'</td>'+
        '<td data-label="Tersedia">'+a.jumlah_tersedia+'</td>'+
        '<td data-label="Kondisi"><span class="badge '+kondisiBadgeClass(kondisiLabel(a))+'"><span class="dot"></span>'+kondisiLabel(a)+'</span></td>'+
        '<td data-label="Ketersediaan"><span class="badge '+ket.cls+'"><span class="dot"></span>'+ket.label+'</span></td>'+
        '<td class="cell-actions-cell" data-label="Aksi">'+actions+'</td>'+
      '</tr>';
    }).join('');
  }

  renderPagination('aset-pagination', rows.length, ASET_PAGE_SIZE, asetCurrentPage, function(newPage){
    asetCurrentPage = newPage;
    renderAsetTable();
    const viewEl = document.getElementById('view-aset');
    if(viewEl && typeof viewEl.scrollIntoView === 'function') viewEl.scrollIntoView({block:'start', behavior:'smooth'});
  });
}

let currentAsetFotoData = '';

async function ensureLocations(force){
  if(!force && locationsCache.length) return locationsCache;
  locationsCache = await guard(api.getLocations());
  return locationsCache;
}

function renderLocationList(){
  const box = document.getElementById('kpi-locations');
  if(!box) return;
  if(!locationsCache.length){
    box.innerHTML = '<div class="location-empty">Belum ada lokasi. Tambahkan lokasi untuk mulai mengelompokkan aset.</div>';
    return;
  }
  const rows = locationsCache.slice().sort((a,b)=>Number(a.id)-Number(b.id));
  box.innerHTML = rows.map((l,i)=>
    '<div class="location-item">'+
      '<span class="location-name" title="'+escapeHtml(l.nama)+'">'+(i+1)+'. Jenis Aset di '+escapeHtml(l.nama)+'</span>'+
      '<b class="location-count">'+Number(l.jumlah_aset || 0)+'</b>'+
    '</div>'
  ).join('');
}

async function refreshLocations(){
  try{ locationsCache = await guard(api.getLocations()); }catch(e){ return; }
  renderLocationList();
}

function openLocationModal(){
  const html =
    '<div class="modal-head"><h3>Tambah Lokasi</h3><button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    '<form id="location-form">'+
      '<div class="field"><label>Nama Lokasi</label><input type="text" id="lf-nama" maxlength="255" required placeholder="mis. Lab Komputer 3" autocomplete="off"></div>'+
      '<p class="hint">Lokasi ini akan muncul sebagai pilihan saat menambah atau mengubah aset.</p>'+
      '<div class="modal-actions"><button type="button" class="btn btn-ghost" onclick="closeModal()">Batal</button><button type="submit" class="btn btn-primary">Simpan Lokasi</button></div>'+
    '</form>';
  openModal(html);
  document.getElementById('location-form').addEventListener('submit', saveLocationForm);
  const input = document.getElementById('lf-nama');
  if(input) input.focus();
}

async function saveLocationForm(e){
  e.preventDefault();
  const nama = document.getElementById('lf-nama').value.trim();
  if(!nama){ toast('Nama lokasi wajib diisi.', 'error'); return; }
  try{ await guard(api.createLocation({nama})); }catch(err){ return; }
  closeModal();
  toast('Lokasi berhasil ditambahkan.', 'success');
  await refreshLocations();
}

async function openAsetModal(id){
  const editing = !!id;
  const a = editing ? assetsCache.find(x=>x.id===id) : null;
  try{ await ensureLocations(); }catch(e){ return; }
  if(!locationsCache.length){
    toast('Tambahkan lokasi terlebih dahulu melalui card Jenis Aset di dashboard.', 'error');
    return;
  }
  currentAsetFotoData = a ? (a.foto || '') : '';
  const dipinjamAktif = a ? (a.jumlah_total - a.jumlah_tersedia - a.jumlah_rusak) : 0;
  const knownLokasi = a && locationsCache.some(l=>l.nama === a.lokasi);
  const lokasiOptions = locationsCache.map(l=>
    '<option value="'+escapeHtml(l.nama)+'" '+(a&&a.lokasi===l.nama?'selected':'')+'>'+escapeHtml(l.nama)+'</option>'
  ).join('');
  const extraLokasi = a && a.lokasi && !knownLokasi
    ? '<option value="'+escapeHtml(a.lokasi)+'" selected>'+escapeHtml(a.lokasi)+'</option>'
    : '';
  const html =
    '<div class="modal-head"><h3>'+(editing?'Ubah Aset':'Tambah Aset Baru')+'</h3>'+
      '<button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    '<form id="aset-form">'+
      '<div class="form-grid">'+
        '<div class="field"><label>Kode Aset</label><input type="text" value="'+(editing?escapeHtml(a.kode):'Otomatis sesuai kategori')+'" disabled class="locked-field"></div>'+
        '<div class="field"><label>Nama Barang</label><input type="text" id="af-nama" required value="'+(a?escapeHtml(a.nama):'')+'"></div>'+
        '<div class="field"><label>Kategori</label><select id="af-kategori">'+ASET_KATEGORI.map(c=>'<option value="'+c.kode+'" '+(a&&a.kategori===c.kode?'selected':'')+'>'+escapeHtml(c.kode+' - '+c.nama)+'</option>').join('')+'</select></div>'+
        '<div class="field"><label>Ketersediaan</label><select id="af-status-admin">'+
          ['Tersedia','Maintenance'].map(k=>'<option '+(a&&a.status_admin===k?'selected':'')+'>'+k+'</option>').join('')+
        '</select></div>'+
        '<div class="field"><label>Jumlah Total</label><input type="number" id="af-jumlah" min="0" step="1" required value="'+(a?a.jumlah_total:1)+'"></div>'+
        (editing ?
          '<div class="field"><label>Jumlah Rusak</label><input type="number" id="af-jumlah-rusak" min="0" step="1" value="'+a.jumlah_rusak+'"></div>'
          : '')+
        '<div class="field"><label>Lokasi</label><select id="af-lokasi" required>'+
          '<option value="" disabled '+(a?'':'selected')+'>-- Pilih lokasi --</option>'+extraLokasi+lokasiOptions+
        '</select></div>'+
        '<div class="field full"><label>Spesifikasi Barang (opsional)</label><textarea id="af-spesifikasi" placeholder="mis. merk, tipe, tahun, kapasitas, dll.">'+(a?escapeHtml(a.spesifikasi||''):'')+'</textarea></div>'+
        '<div class="field full"><label>Foto Barang (opsional)</label>'+
          '<input type="file" id="af-foto-input" accept="image/*">'+
          '<div id="af-foto-preview" style="margin-top:8px;">'+(safeImageSrc(currentAsetFotoData)?'<img src="'+safeImageSrc(currentAsetFotoData)+'" style="max-width:160px;max-height:120px;border-radius:8px;border:1px solid var(--line);">':'')+'</div>'+
        '</div>'+
        '<div class="field full"><label>Keterangan (opsional)</label><textarea id="af-keterangan">'+(a?escapeHtml(a.keterangan||''):'')+'</textarea></div>'+
      '</div>'+
      '<p class="hint">Kondisi "Maintenance" akan membuat barang tidak bisa dipinjam oleh pengguna, apa pun jumlah stoknya. Status "Habis Dipinjam" dan "Dipinjam Sebagian" ditentukan otomatis oleh sistem dan tidak bisa dipilih manual.</p>'+
      (editing ?
        '<p class="hint">Sedang dipinjam saat ini: <b>'+dipinjamAktif+'</b> unit (tidak bisa diubah dari sini). '+
        'Turunkan "Jumlah Rusak" setelah barang diperbaiki agar unitnya kembali tersedia — grafik status ketersediaan di dashboard akan ikut ter-update otomatis.</p>'
        : '')+
      '<div class="modal-actions"><button type="button" class="btn btn-ghost" onclick="closeModal()">Batal</button><button type="submit" class="btn btn-primary">Simpan Aset</button></div>'+
    '</form>';
  openModal(html);
  document.getElementById('af-foto-input').addEventListener('change', handleFotoInputChange);
  document.getElementById('aset-form').addEventListener('submit', function(e){ saveAsetForm(e, id); });
}

/** Mengecilkan & mengompresi gambar jadi data URL base64 supaya ukurannya wajar disimpan di database. */
function readImageCompressed(file, maxDim, quality){
  return new Promise(function(resolve, reject){
    const reader = new FileReader();
    reader.onerror = function(){ reject(new Error('Gagal membaca file gambar.')); };
    reader.onload = function(){
      const img = new Image();
      img.onerror = function(){ reject(new Error('File bukan gambar yang valid.')); };
      img.onload = function(){
        let w = img.width, h = img.height;
        if(w > maxDim || h > maxDim){
          if(w > h){ h = Math.round(h * maxDim / w); w = maxDim; }
          else{ w = Math.round(w * maxDim / h); h = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
async function handleFotoInputChange(e){
  const file = e.target.files && e.target.files[0];
  if(!file) return;
  if(!file.type.startsWith('image/')){ toast('File harus berupa gambar.', 'error'); return; }
  try{
    currentAsetFotoData = await readImageCompressed(file, 800, 0.8);
    document.getElementById('af-foto-preview').innerHTML = '<img src="'+safeImageSrc(currentAsetFotoData)+'" style="max-width:160px;max-height:120px;border-radius:8px;border:1px solid var(--line);">';
  }catch(err){
    toast(err.message || 'Gagal memproses gambar.', 'error');
  }
}

async function saveAsetForm(e, id){
  e.preventDefault();
  const nama = document.getElementById('af-nama').value.trim();
  const kategori = document.getElementById('af-kategori').value;
  const status_admin = document.getElementById('af-status-admin').value;
  const jumlah_total = parseInt(document.getElementById('af-jumlah').value, 10);
  const lokasi = document.getElementById('af-lokasi').value.trim();
  const spesifikasi = document.getElementById('af-spesifikasi').value.trim();
  const keterangan = document.getElementById('af-keterangan').value.trim();
  const rusakEl = document.getElementById('af-jumlah-rusak');
  const jumlah_rusak = rusakEl ? parseInt(rusakEl.value, 10) : undefined;
  const foto = currentAsetFotoData;

  if(!nama || !lokasi || isNaN(jumlah_total) || jumlah_total<0){ toast('Lengkapi data dengan benar.', 'error'); return; }
  if(rusakEl && (isNaN(jumlah_rusak) || jumlah_rusak<0)){ toast('Jumlah rusak tidak valid.', 'error'); return; }

  let saved;
  try{
    if(id) saved = await guard(api.updateAsset(id, {nama,kategori,jumlah_total,jumlah_rusak,lokasi,status_admin,spesifikasi,foto,keterangan}));
    else saved = await guard(api.createAsset({nama,kategori,jumlah_total,lokasi,status_admin,spesifikasi,foto,keterangan}));
  }catch(err){ return; }

  closeModal();
  toast(id ? 'Aset berhasil diperbarui.' : 'Aset baru berhasil ditambahkan dengan kode '+saved.kode+'.', 'success');
  await renderAsetView();
}

async function deleteAset(id){
  const a = assetsCache.find(x=>x.id===id);
  if(!a) return;
  if(!confirm('Hapus aset "'+a.nama+'"? Tindakan ini tidak dapat dibatalkan.')) return;
  try{ await guard(api.deleteAsset(id)); }catch(err){ return; }
  toast('Aset dihapus.', 'success');
  await renderAsetView();
}

/** Tombol "Pinjam" di Data Aset: buka menu Peminjaman dengan barang sudah terpilih. */
function pinjamAset(id){
  const a = assetsCache.find(x=>String(x.id)===String(id));
  if(!a) return;
  if(a.jumlah_tersedia<=0 || a.status_admin==='Maintenance'){
    toast('Barang ini sedang tidak tersedia untuk dipinjam.', 'error');
    return;
  }
  pendingPinjamAsetId = a.id;
  navigateTo('peminjaman');
}

function openAsetDetailModal(id){
  const a = assetsCache.find(x=>x.id===id);
  if(!a) return;
  const isAdmin = session.role==='admin';
  const ket = ketersediaanInfo(a);
  const html =
    '<div class="modal-head"><h3>Detail Barang</h3><button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    (safeImageSrc(a.foto) ? '<img src="'+safeImageSrc(a.foto)+'" style="width:100%;max-height:260px;object-fit:contain;border-radius:10px;border:1px solid var(--line);background:var(--paper);margin-bottom:16px;">' : '')+
    '<h3 style="font-size:17px;">'+escapeHtml(a.nama)+'</h3>'+
    (isAdmin ? '<p class="card-sub" style="margin-top:2px;">'+escapeHtml(a.kode)+' · '+escapeHtml(a.kategori_nama || kategoriLabel(a.kategori))+'</p>' : '')+
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 18px;margin:16px 0;font-size:12.5px;">'+
      '<div><span class="muted">Lokasi</span><br>'+escapeHtml(a.lokasi)+'</div>'+
      '<div><span class="muted">Ketersediaan</span><br><span class="badge '+ket.cls+'"><span class="dot"></span>'+ket.label+'</span></div>'+
      '<div><span class="muted">Kondisi</span><br><span class="badge '+kondisiBadgeClass(kondisiLabel(a))+'"><span class="dot"></span>'+kondisiLabel(a)+'</span></div>'+
    '</div>'+
    '<div class="field full"><label>Spesifikasi</label>'+
      '<p style="font-size:13.5px;line-height:1.6;white-space:pre-wrap;color:var(--ink);">'+(a.spesifikasi?escapeHtml(a.spesifikasi):'<span class="muted">Belum ada spesifikasi yang dicantumkan.</span>')+'</p>'+
    '</div>'+
    '<div class="modal-actions"><button type="button" class="btn btn-ghost" onclick="closeModal()">Tutup</button></div>';
  openModal(html);
}

/* =====================================================================
   PEMINJAMAN
===================================================================== */
function switchPeminjamanTab(tab){
  currentPeminjamanTab = tab;
  document.querySelectorAll('#view-peminjaman .subtabs button').forEach(b=>b.classList.toggle('active', b.dataset.ptab===tab));
  document.getElementById('ptab-form').classList.toggle('hidden', tab!=='form');
  document.getElementById('ptab-list').classList.toggle('hidden', tab!=='list');
  if(tab==='list') renderLoanTable();
}

async function renderPeminjamanView(){
  const isUser = session.role!=='admin';
  const listLabel = document.getElementById('ptab-list-label');
  listLabel.textContent = session.role==='admin' ? 'History Peminjaman' : 'History Peminjaman Saya';

  const namaEl = document.getElementById('pj-nama');
  const kategoriEl = document.getElementById('pj-kategori');
  const identitasEl = document.getElementById('pj-identitas');

  if(isUser){
    namaEl.value = session.nama;
    kategoriEl.value = session.kategori;
    identitasEl.value = session.identitas;
  }

  namaEl.readOnly = false;
  identitasEl.readOnly = false;
  kategoriEl.disabled = isUser;
  namaEl.classList.remove('locked-field');
  identitasEl.classList.remove('locked-field');
  kategoriEl.classList.toggle('locked-field', isUser);

  updateIdentitasLabel();

  document.getElementById('pj-tgl-pinjam').value = todayISO();
  document.getElementById('pj-tgl-pinjam').min = todayISO();
  document.getElementById('pj-tgl-kembali').min = todayISO();
  try{
    assetsCache = await guard(api.getAssets());
  }catch(e){ assetsCache = []; }
  formItems = [{rowId:'row'+(++rowCounter), asetId:'', customNama:'', jumlah:1}];

  // Datang dari tombol "Pinjam" di Data Aset: langsung pilih barang tersebut.
  let fromPinjamButton = false;
  if(pendingPinjamAsetId !== null){
    const wanted = assetsCache.find(a=>String(a.id)===String(pendingPinjamAsetId));
    pendingPinjamAsetId = null;
    if(wanted && wanted.jumlah_tersedia>0 && wanted.status_admin!=='Maintenance'){
      formItems = [{rowId:'row'+(++rowCounter), asetId:wanted.id, customNama:'', jumlah:1}];
      fromPinjamButton = true;
    }
  }

  renderItemRows();
  switchPeminjamanTab(fromPinjamButton ? 'form' : currentPeminjamanTab);
}

function updateIdentitasLabel(){
  const kategori = document.getElementById('pj-kategori').value;
  document.getElementById('pj-identitas-label').textContent = kategori==='Mahasiswa' ? 'NIM' : 'NIP';
}
document.getElementById('pj-kategori').addEventListener('change', updateIdentitasLabel);

function restrictInputChars(el, allowedRegex){
  el.addEventListener('input', function(){
    const cleaned = el.value.split('').filter(ch=>allowedRegex.test(ch)).join('');
    if(cleaned !== el.value) el.value = cleaned;
  });
}
restrictInputChars(document.getElementById('pj-nama'), /[A-Za-zÀ-ÿ\s.,'-]/);
restrictInputChars(document.getElementById('pj-identitas'), /[0-9]/);
restrictInputChars(document.getElementById('pj-kontak'), /[0-9]/);

function renderItemRows(){
  const availAssets = assetsCache.filter(a=>a.jumlah_tersedia>0 && a.status_admin!=='Maintenance').sort((a,b)=>a.nama.localeCompare(b.nama));
  const container = document.getElementById('item-rows');
  container.innerHTML = formItems.map(row=>{
    const isCustom = row.asetId==='__custom__';
    const picked = (!isCustom && row.asetId) ? availAssets.find(a=>String(a.id)===String(row.asetId)) : null;
    const pickHtml = isCustom
      ? '<div class="item-pick filled"><span class="pick-name">Barang tidak terdaftar</span><span class="pick-meta">ketik manual</span></div>'
      : '<button type="button" class="item-pick'+(picked?' filled':'')+'" onclick="openItemPicker(\''+row.rowId+'\')">'+
          '<span class="pick-name">'+(picked?escapeHtml(picked.nama):'— Pilih barang terdaftar —')+'</span>'+
          '<span class="pick-meta">'+(picked?('tersedia: '+picked.jumlah_tersedia):'pilih')+'</span>'+
        '</button>';
    return '<div class="item-row-group">'+
      '<div class="item-row">'+
        pickHtml+
        '<input type="number" min="1"'+(picked?' max="'+picked.jumlah_tersedia+'"':'')+' value="'+row.jumlah+'" onchange="updateItemRow(\''+row.rowId+'\',\'jumlah\',this.value)">'+
        '<button type="button" class="row-remove" onclick="removeItemRow(\''+row.rowId+'\')">'+ICONS.x.replace('icon','icon-sm')+'</button>'+
      '</div>'+
      '<div class="item-row-sub">'+
        (isCustom
          ? '<button type="button" class="link-btn" onclick="setRowCustom(\''+row.rowId+'\',false)">Batal — pilih barang terdaftar</button>'
          : '<button type="button" class="link-btn" onclick="setRowCustom(\''+row.rowId+'\',true)">Barang tidak terdaftar (ketik manual)</button>')+
      '</div>'+
      (isCustom ? '<input type="text" class="custom-nama-input" maxlength="20" placeholder="Nama barang tidak terdaftar (maks. 20 karakter)" value="'+escapeHtml(row.customNama||'')+'" oninput="updateItemRow(\''+row.rowId+'\',\'customNama\',this.value)">' : '')+
    '</div>';
  }).join('');
  if(!availAssets.length){
    container.innerHTML = '<p class="hint" style="margin-bottom:8px;">Tidak ada aset terdaftar yang tersedia saat ini — kamu tetap bisa meminjam barang tidak terdaftar lewat opsi di bawah baris barang.</p>' + container.innerHTML;
  }
}

/* --- pop-up pemilihan barang terdaftar --- */
let pickerRowId = null;
function openItemPicker(rowId){
  const avail = assetsCache.filter(a=>a.jumlah_tersedia>0 && a.status_admin!=='Maintenance').sort((a,b)=>a.nama.localeCompare(b.nama));
  if(!avail.length){ toast('Tidak ada aset terdaftar yang tersedia saat ini.', 'error'); return; }
  pickerRowId = rowId;
  window.__pickerAssets = avail;
  const searchIcon = '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';
  openModal(
    '<div class="modal-head"><h3>Pilih Barang Terdaftar</h3><button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    '<p class="card-sub" style="margin-bottom:12px;">Klik barang yang ingin Anda pinjam. Gunakan pencarian untuk menemukan barang lebih cepat.</p>'+
    '<div class="search-box picker-search">'+searchIcon+'<input type="text" id="picker-search" placeholder="Cari nama, kode, kategori, atau lokasi..." oninput="filterPickerList()"></div>'+
    '<div class="picker-list" id="picker-list"></div>'
  );
  filterPickerList();
  const s = document.getElementById('picker-search');
  if(s) s.focus();
}
function filterPickerList(){
  const input = document.getElementById('picker-search');
  const el = document.getElementById('picker-list');
  if(!input || !el) return;
  const q = input.value.trim().toLowerCase();
  const rows = (window.__pickerAssets||[]).filter(a=>
    !q || a.nama.toLowerCase().includes(q) || (a.kode&&a.kode.toLowerCase().includes(q)) ||
    (a.kategori||'').toLowerCase().includes(q) || kategoriLabel(a.kategori).toLowerCase().includes(q) || (a.lokasi||'').toLowerCase().includes(q));
  if(!rows.length){ el.innerHTML = '<div class="picker-empty">Tidak ada barang yang cocok dengan pencarian.</div>'; return; }
  el.innerHTML = rows.map(a=>
    '<button type="button" class="picker-item" onclick="pickAsset(\''+a.id+'\')">'+
      '<span><span class="pi-name">'+escapeHtml(a.nama)+'</span>'+
      '<span class="pi-meta">'+escapeHtml(a.kode||'')+' · '+escapeHtml(a.kategori_nama || kategoriLabel(a.kategori))+' · '+escapeHtml(a.lokasi)+'</span></span>'+
      '<span class="pi-stock">'+a.jumlah_tersedia+' tersedia</span>'+
    '</button>').join('');
}
function pickAsset(assetId){
  const row = formItems.find(r=>r.rowId===pickerRowId);
  const a = (window.__pickerAssets||[]).find(x=>String(x.id)===String(assetId));
  if(!row || !a) return;
  row.asetId = a.id;
  if(row.jumlah > a.jumlah_tersedia) row.jumlah = a.jumlah_tersedia;
  closeModal();
  renderItemRows();
}
function setRowCustom(rowId, on){
  const row = formItems.find(r=>r.rowId===rowId);
  if(!row) return;
  if(on){ row.asetId = '__custom__'; row.customNama = row.customNama || ''; }
  else { row.asetId = ''; row.customNama = ''; }
  renderItemRows();
}
function addItemRow(){ formItems.push({rowId:'row'+(++rowCounter), asetId:'', customNama:'', jumlah:1}); renderItemRows(); }
function removeItemRow(rowId){
  if(formItems.length<=1){ toast('Minimal harus ada satu baris barang.', 'error'); return; }
  formItems = formItems.filter(r=>r.rowId!==rowId);
  renderItemRows();
}
function updateItemRow(rowId, field, value){
  const r = formItems.find(x=>x.rowId===rowId);
  if(!r) return;
  r[field] = field==='jumlah' ? (parseInt(value,10)||1) : value;
  if(field==='asetId') renderItemRows();
}

document.getElementById('peminjaman-form').addEventListener('submit', submitPeminjaman);
async function submitPeminjaman(e){
  e.preventDefault();
  const errBox = document.getElementById('pj-form-error');
  errBox.style.display='none';

  const nama = document.getElementById('pj-nama').value.trim();
  const kategori = document.getElementById('pj-kategori').value;
  const identitas = document.getElementById('pj-identitas').value.trim();
  const kontak = document.getElementById('pj-kontak').value.trim();
  const tglPinjam = document.getElementById('pj-tgl-pinjam').value;
  const tglKembali = document.getElementById('pj-tgl-kembali').value;
  const keperluan = document.getElementById('pj-keperluan').value.trim();

  if(!nama||!identitas||!kontak||!tglPinjam||!tglKembali||!keperluan){
    errBox.textContent='Mohon lengkapi seluruh data peminjam terlebih dahulu.'; errBox.style.display='block'; return;
  }
  const LIMITS = { nama:25, identitas:20, kontak:16, keperluan:150, barang:20 };
  if(nama.length > LIMITS.nama){
    errBox.textContent='Nama peminjam maksimal '+LIMITS.nama+' karakter.'; errBox.style.display='block'; return;
  }
  if(identitas.length > LIMITS.identitas){
    errBox.textContent='NIP/NIM maksimal '+LIMITS.identitas+' karakter.'; errBox.style.display='block'; return;
  }
  if(kontak.length > LIMITS.kontak){
    errBox.textContent='Nomor HP/kontak maksimal '+LIMITS.kontak+' karakter.'; errBox.style.display='block'; return;
  }
  if(keperluan.length > LIMITS.keperluan){
    errBox.textContent='Keperluan maksimal '+LIMITS.keperluan+' karakter.'; errBox.style.display='block'; return;
  }
  if(tglKembali < tglPinjam){
    errBox.textContent='Rencana tanggal kembali tidak boleh sebelum tanggal pinjam.'; errBox.style.display='block'; return;
  }
  const validItems = [];
  for(const r of formItems){
    if(!r.asetId || !(r.jumlah>0)) continue;
    if(r.asetId==='__custom__'){
      const nm = (r.customNama||'').trim();
      if(!nm) continue;
      if(nm.length > LIMITS.barang){
        errBox.textContent='Nama barang tidak terdaftar maksimal '+LIMITS.barang+' karakter.'; errBox.style.display='block'; return;
      }
      validItems.push({nama: nm, jumlah: Number(r.jumlah)});
    }else{
      validItems.push({asset_id: Number(r.asetId), jumlah: Number(r.jumlah)});
    }
  }
  if(!validItems.length){
    errBox.textContent='Pilih atau isi minimal satu barang untuk dipinjam.'; errBox.style.display='block'; return;
  }

  let created;
  try{
    created = await api.createLoan({
      nama_peminjam: nama, kategori_peminjam: kategori, identitas_peminjam: identitas, kontak,
      tanggal_pinjam: tglPinjam, tanggal_rencana_kembali: tglKembali, keperluan,
      items: validItems
    });
  }catch(err){
    if(err.status===401){ toast('Sesi berakhir, silakan login kembali.', 'error'); logout(); return; }
    errBox.textContent = err.message; errBox.style.display='block'; return;
  }

  toast('Pengajuan peminjaman berhasil dibuat.', 'success');
  openPrintModal(created);
  await renderPeminjamanView();
}

async function renderLoanTable(){
  const tbody = document.getElementById('loan-table-body');
  tbody.innerHTML = '<tr class="empty-row"><td colspan="8">Memuat data...</td></tr>';
  let rows;
  try{ rows = await guard(api.getLoans()); }catch(e){ return; }
  window.__loansCache = rows;
  filterAndRenderLoanTable();
}
document.getElementById('loan-search').addEventListener('input', filterAndRenderLoanTable);
document.getElementById('loan-filter-status').addEventListener('change', filterAndRenderLoanTable);

function filterAndRenderLoanTable(){
  const rows0 = window.__loansCache || [];
  const q = document.getElementById('loan-search').value.trim().toLowerCase();
  const fs = document.getElementById('loan-filter-status').value;
  const rows = rows0.filter(l=>{
    if(q && !((loanKodeVisible(l) && l.kode.toLowerCase().includes(q)) || l.nama_peminjam.toLowerCase().includes(q))) return false;
    if(fs && l.status_label!==fs) return false;
    return true;
  });
  const tbody = document.getElementById('loan-table-body');
  if(!rows.length){ tbody.innerHTML = '<tr class="empty-row"><td colspan="8">Belum ada history peminjaman.</td></tr>'; return; }
  tbody.innerHTML = rows.map(l=>{
    const itemSummary = l.items.map(it=>it.nama_snapshot+' ×'+it.jumlah).join(', ');
    return '<tr>'+
      '<td class="cell-code" data-label="Kode">'+loanKodeText(l)+'</td>'+
      '<td data-label="Peminjam">'+escapeHtml(l.nama_peminjam)+'</td>'+
      '<td data-label="Kategori">'+escapeHtml(l.kategori_peminjam)+'</td>'+
      '<td data-label="Tgl Pinjam">'+fmtTanggal(l.tanggal_pinjam)+'</td>'+
      '<td data-label="Rencana Kembali">'+fmtTanggal(l.tanggal_rencana_kembali)+'</td>'+
      '<td style="max-width:220px;font-size:12.5px;" class="muted" data-label="Item">'+escapeHtml(itemSummary)+'</td>'+
      '<td data-label="Status"><span class="badge '+statusBadgeClass(l.status_label)+'"><span class="dot"></span>'+l.status_label+'</span></td>'+
      '<td class="cell-actions-cell" data-label="Aksi"><button class="btn btn-ghost btn-sm" onclick="reprintLoan('+l.id+')">'+ICONS.printer+'</button></td>'+
    '</tr>';
  }).join('');
}

/* =====================PENGEMBALIAN======================= */
let pengembalianLoansCache = [];

function openReturnFotoModal(loanId){
  const l = pengembalianLoansCache.find(x=>x.id===loanId);
  if(!l || !l.foto_pengembalian) return;
  openModal(
    '<div class="modal-head"><h3>Bukti Foto Pengembalian</h3><button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    '<p class="card-sub" style="margin-bottom:12px;">Kode: <b class="cell-code">'+escapeHtml(loanKodeText(l))+'</b> — '+escapeHtml(l.nama_peminjam)+'</p>'+
    '<img src="'+safeImageSrc(l.foto_pengembalian)+'" style="width:100%;max-height:400px;object-fit:contain;border-radius:10px;border:1px solid var(--line);background:var(--paper);">'+
    '<div class="modal-actions"><button class="btn btn-ghost" onclick="closeReturnFotoModal()">Tutup</button></div>'
  );
}

/** Modal review admin: detail pengembalian yang diajukan pengguna + aksi Reject/Confirm. */
function openReturnReviewModal(loanId){
  const l = pengembalianLoansCache.find(x=>x.id===loanId);
  if(!l) return;
  returnReviewLoanId = loanId;
  const itemsRows = l.items.map(it=>{
    const cls = it.kondisi_kembali==='Rusak' ? 'badge-danger' : 'badge-success';
    return '<tr>'+
      '<td>'+escapeHtml(it.nama_snapshot)+'</td>'+
      '<td style="text-align:center;">'+it.jumlah+'</td>'+
      '<td><span class="badge '+cls+'"><span class="dot"></span>'+escapeHtml(it.kondisi_kembali||'-')+'</span></td>'+
    '</tr>';
  }).join('');
  const html =
    '<div class="modal-head"><h3>Review Pengembalian</h3><button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    '<div class="review-grid">'+
      '<div><span class="muted">Kode Unik</span><br><b class="cell-code">'+loanKodeText(l)+'</b></div>'+
      '<div><span class="muted">Nama Peminjam</span><br>'+escapeHtml(l.nama_peminjam)+'</div>'+
      '<div><span class="muted">Tanggal Pinjam</span><br>'+fmtTanggal(l.tanggal_pinjam)+'</div>'+
      '<div><span class="muted">Diajukan Pada</span><br>'+fmtTanggal(l.tanggal_kembali_aktual)+'</div>'+
    '</div>'+
    '<label style="display:block;font-size:12.5px;font-weight:600;color:var(--ink-soft);margin-bottom:6px;">Barang yang Dikembalikan</label>'+
    '<table class="review-table"><thead><tr><th>Barang</th><th style="text-align:center;">Jumlah Kembali</th><th>Kondisi</th></tr></thead>'+
    '<tbody>'+itemsRows+'</tbody></table>'+
    (l.foto_pengembalian
      ? '<div class="review-photo"><span class="muted" style="font-size:11.5px;">Bukti Foto</span><br>'+
        '<img src="'+safeImageSrc(l.foto_pengembalian)+'" alt="Bukti foto pengembalian" onclick="openReturnFotoModal('+l.id+')" title="Klik untuk memperbesar"></div>'
      : '<p class="hint" style="margin-top:12px;">Tidak ada bukti foto yang dilampirkan.</p>')+
    '<div class="review-note"><span class="muted" style="font-size:11.5px;">Catatan Pengguna</span><br>'+
      (l.catatan_pengembalian ? escapeHtml(l.catatan_pengembalian) : '<span class="muted">Tidak ada catatan.</span>')+'</div>'+
    '<div class="modal-actions">'+
      '<button class="btn btn-danger" onclick="rejectPendingReturn('+l.id+')">Reject</button>'+
      '<button class="btn btn-primary" onclick="confirmPendingReturn('+l.id+')">Confirm</button>'+
    '</div>';
  openModal(html, true);
}

async function renderPengembalianView(){
  const isAdmin = session.role==='admin';
  const pendingSection = document.getElementById('pengembalian-pending-section');
  const aktifTitle = document.getElementById('pengembalian-aktif-title');

  const tbody = document.getElementById('return-table-body');
  tbody.innerHTML = '<tr class="empty-row"><td colspan="7">Memuat data...</td></tr>';
  let all;
  try{ all = await guard(api.getLoans()); }catch(e){ return; }
  pengembalianLoansCache = all;

  if(isAdmin){
    pendingSection.classList.remove('hidden');
    const pending = all.filter(l=>l.status==='Menunggu Konfirmasi').sort((a,b)=>(b.tanggal_kembali_aktual||'').localeCompare(a.tanggal_kembali_aktual||''));
    const pendingBody = document.getElementById('pending-return-body');
    if(!pending.length){
      pendingBody.innerHTML = '<tr class="empty-row"><td colspan="5">Tidak ada pengajuan pengembalian yang menunggu konfirmasi.</td></tr>';
    }else{
      pendingBody.innerHTML = pending.map(l=>{
        return '<tr>'+
          '<td class="cell-code" data-label="Kode">'+loanKodeText(l)+'</td>'+
          '<td data-label="Peminjam">'+escapeHtml(l.nama_peminjam)+'</td>'+
          '<td style="max-width:280px;font-size:12.5px;" data-label="Item &amp; Kondisi">'+l.items.map(it=>escapeHtml(it.nama_snapshot)+' ×'+it.jumlah).join(', ')+'</td>'+
          '<td data-label="Diajukan">'+fmtTanggal(l.tanggal_kembali_aktual)+'</td>'+
          '<td class="cell-actions-cell" data-label="Aksi"><div class="cell-actions">'+
            '<button class="btn btn-primary btn-sm" onclick="openReturnReviewModal('+l.id+')">Review</button>'+
          '</div></td>'+
        '</tr>';
      }).join('');
    }
  }else{
    pendingSection.classList.add('hidden');
  }

  aktifTitle.textContent = isAdmin ? 'Peminjaman Aktif' : 'Barang Sedang Anda Pinjam';
  // Admin punya tabel khusus untuk pengajuan pengembalian; pengguna tetap melihat
  // peminjaman yang menunggu konfirmasi admin di tabel ini.
  const rows = all.filter(l=> l.status==='Dipinjam' || (!isAdmin && l.status==='Menunggu Konfirmasi'))
    .sort((a,b)=>a.tanggal_rencana_kembali.localeCompare(b.tanggal_rencana_kembali));

  if(!rows.length){
    tbody.innerHTML = '<tr class="empty-row"><td colspan="7">Tidak ada peminjaman aktif yang perlu dikembalikan.</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(l=>{
    const itemSummary = l.items.map(it=>it.nama_snapshot+' ×'+it.jumlah).join(', ');
    const action = l.status==='Menunggu Konfirmasi'
      ? '<span class="muted" style="font-size:12px;">Menunggu konfirmasi admin</span>'
      : '<button class="btn btn-accent btn-sm" onclick="openReturnModal('+l.id+')">'+ICONS.undo+' Proses</button>';
    return '<tr>'+
      '<td class="cell-code" data-label="Kode">'+loanKodeText(l)+'</td>'+
      '<td data-label="Peminjam">'+escapeHtml(l.nama_peminjam)+'</td>'+
      '<td data-label="Tgl Pinjam">'+fmtTanggal(l.tanggal_pinjam)+'</td>'+
      '<td data-label="Rencana Kembali">'+fmtTanggal(l.tanggal_rencana_kembali)+'</td>'+
      '<td style="max-width:220px;font-size:12.5px;" class="muted" data-label="Item">'+escapeHtml(itemSummary)+'</td>'+
      '<td data-label="Status"><span class="badge '+statusBadgeClass(l.status_label)+'"><span class="dot"></span>'+l.status_label+'</span></td>'+
      '<td class="cell-actions-cell" data-label="Aksi">'+action+'</td>'+
    '</tr>';
  }).join('');
}

let returnReviewLoanId = null;

function closeReturnFotoModal(){
  if(returnReviewLoanId !== null && pengembalianLoansCache.some(x=>x.id===returnReviewLoanId)) openReturnReviewModal(returnReviewLoanId);
  else closeModal();
}

async function confirmPendingReturn(loanId){
  if(!confirm('Konfirmasi pengembalian ini? Stok aset akan diperbarui sesuai kondisi yang dilaporkan pengguna.')) return;
  returnReviewLoanId = null;
  closeModal();
  let updated;
  try{ updated = await guard(api.confirmReturn(loanId)); }catch(e){ return; }
  toast('Pengembalian dikonfirmasi, stok diperbarui.', 'success');
  openPrintModal(updated);
  await renderPengembalianView();
  if(currentView==='dashboard') await renderDashboard();
}

async function rejectPendingReturn(loanId){
  if(!confirm('Tolak pengajuan pengembalian ini? Status akan kembali "Dipinjam" dan pengguna perlu mengajukan ulang.')) return;
  returnReviewLoanId = null;
  closeModal();
  try{ await guard(api.rejectReturn(loanId)); }catch(e){ return; }
  toast('Pengajuan pengembalian ditolak.', 'success');
  await renderPengembalianView();
}

let currentReturnFotoData = '';

async function openReturnModal(loanId){
  let l;
  try{ l = await guard(api.getLoan(loanId)); }catch(e){ return; }

  currentReturnFotoData = '';

  const isAdmin = session.role==='admin';
  const rowsHtml = l.items.map((it,idx)=>
    '<div class="item-row" style="grid-template-columns:1fr 120px;">'+
      '<div style="font-size:13px;padding:6px 0;">'+escapeHtml(it.nama_snapshot)+' <span class="muted">×'+it.jumlah+'</span></div>'+
      '<select id="rc-'+idx+'"><option value="Baik">Baik</option><option value="Rusak">Rusak</option></select>'+
    '</div>'
  ).join('');
  const html =
    '<div class="modal-head"><h3>Proses Pengembalian</h3><button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    '<p class="card-sub">Kode: <b class="cell-code">'+loanKodeText(l)+'</b> — Peminjam: '+escapeHtml(l.nama_peminjam)+'</p>'+
    (isAdmin ? '' : '<p class="hint">Pengajuan ini akan diperiksa dan dikonfirmasi admin lab terlebih dahulu sebelum stok tersedia diperbarui.</p>')+
    '<form id="return-form" style="margin-top:14px;">'+
      '<label style="display:block;font-size:12.5px;font-weight:600;color:var(--ink-soft);margin-bottom:8px;">Kondisi barang saat dikembalikan</label>'+
      rowsHtml+
      '<div class="field full" style="margin-top:14px;"><label>Bukti Foto Pengembalian</label>'+
        '<input type="file" id="rc-foto-input" accept="image/*">'+
        '<div id="rc-foto-preview" style="margin-top:8px;"></div>'+
        '<p class="hint" style="margin-top:4px;">Masukkan bukti foto kondisi barang saat dikembalikan.</p>'+
      '</div>'+
      '<div class="field full" style="margin-top:14px;"><label>Catatan (opsional)</label><textarea id="rc-catatan" placeholder="mis. kondisi fisik, kelengkapan, dll."></textarea></div>'+
      '<div class="modal-actions"><button type="button" class="btn btn-ghost" onclick="closeModal()">Batal</button>'+
      '<button type="submit" class="btn btn-primary">'+(isAdmin ? 'Konfirmasi &amp; Cetak Bukti' : 'Ajukan Pengembalian')+'</button></div>'+
    '</form>';
  openModal(html);
  document.getElementById('rc-foto-input').addEventListener('change', async function(e){
    const file = e.target.files && e.target.files[0];
    if(!file) return;
    if(!file.type.startsWith('image/')){ toast('File harus berupa gambar.', 'error'); return; }
    try{
      currentReturnFotoData = await readImageCompressed(file, 800, 0.8);
      document.getElementById('rc-foto-preview').innerHTML = '<img src="'+safeImageSrc(currentReturnFotoData)+'" style="max-width:160px;max-height:120px;border-radius:8px;border:1px solid var(--line);">';
    }catch(err){
      toast(err.message || 'Gagal memproses gambar.', 'error');
    }
  });
  document.getElementById('return-form').addEventListener('submit', function(e){ confirmReturn(e, l); });
}

async function confirmReturn(e, loan){
  e.preventDefault();
  const items = loan.items.map((it,idx)=>({
    loan_item_id: it.id,
    kondisi: document.getElementById('rc-'+idx).value
  }));
  const catatan = document.getElementById('rc-catatan').value.trim();
  const foto_pengembalian = currentReturnFotoData || null;

  let updated;
  try{ updated = await guard(api.returnLoan(loan.id, {items, catatan, foto_pengembalian})); }catch(err){ return; }

  closeModal();
  if(updated.status==='Dikembalikan'){
    toast('Pengembalian berhasil diproses.', 'success');
    openPrintModal(updated);
  }else{
    toast('Pengajuan pengembalian terkirim, menunggu konfirmasi admin.', 'success');
  }
  await renderPengembalianView();
  if(currentView==='dashboard') await renderDashboard();
}

/* ===============================PRINT DOCUMENTS======================================== */
function buildPeminjamanDoc(l){
  const itemsRows = l.items.map(it=>'<tr><td>'+escapeHtml(it.nama_snapshot)+'</td><td style="text-align:center;">'+it.jumlah+'</td></tr>').join('');
  return '<div class="print-doc">'+
    '<h2>Bukti Pengajuan Peminjaman Aset Laboratorium</h2>'+
    '<div class="doc-sub">Kode: '+loanKodeText(l)+' · Dicetak: '+fmtTanggal(todayISO())+'</div>'+
    '<div class="doc-meta">'+
      '<div><span>Nama Peminjam</span><br>'+escapeHtml(l.nama_peminjam)+'</div>'+
      '<div><span>Kategori</span><br>'+escapeHtml(l.kategori_peminjam)+'</div>'+
      '<div><span>NIP/NIM</span><br>'+escapeHtml(l.identitas_peminjam)+'</div>'+
      '<div><span>Kontak</span><br>'+escapeHtml(l.kontak)+'</div>'+
      '<div><span>Tanggal Pinjam</span><br>'+fmtTanggal(l.tanggal_pinjam)+'</div>'+
      '<div><span>Rencana Kembali</span><br>'+fmtTanggal(l.tanggal_rencana_kembali)+'</div>'+
      '<div style="grid-column:1/-1;"><span>Keperluan</span><br>'+escapeHtml(l.keperluan)+'</div>'+
    '</div>'+
    '<table style="width:100%;border-collapse:collapse;"><thead><tr><th>Nama Barang</th><th style="width:80px;">Jumlah</th></tr></thead><tbody>'+itemsRows+'</tbody></table>'+
    '<div class="sign-row">'+
      '<div class="sign-box">Peminjam<div class="sign-line">'+escapeHtml(l.nama_peminjam)+'</div></div>'+
      '<div class="sign-box">PLP<div class="sign-line">&nbsp;</div></div>'+
    '</div>'+
  '</div>';
}
function buildPengembalianDoc(l){
  const itemsRows = l.items.map(it=>
    '<tr><td>'+escapeHtml(it.nama_snapshot)+'</td><td style="text-align:center;">'+it.jumlah+'</td><td style="text-align:center;">'+(it.kondisi_kembali||'-')+'</td></tr>'
  ).join('');
  return '<div class="print-doc">'+
    '<h2>Bukti Pengembalian Aset Laboratorium</h2>'+
    '<div class="doc-sub">Kode: '+loanKodeText(l)+' · Dicetak: '+fmtTanggal(todayISO())+'</div>'+
    '<div class="doc-meta">'+
      '<div><span>Nama Peminjam</span><br>'+escapeHtml(l.nama_peminjam)+'</div>'+
      '<div><span>Kategori</span><br>'+escapeHtml(l.kategori_peminjam)+'</div>'+
      '<div><span>Tanggal Pinjam</span><br>'+fmtTanggal(l.tanggal_pinjam)+'</div>'+
      '<div><span>Tanggal Dikembalikan</span><br>'+fmtTanggal(l.tanggal_kembali_aktual)+'</div>'+
      (l.catatan_pengembalian ? '<div style="grid-column:1/-1;"><span>Catatan</span><br>'+escapeHtml(l.catatan_pengembalian)+'</div>' : '')+
    '</div>'+
    '<table style="width:100%;border-collapse:collapse;"><thead><tr><th>Nama Barang</th><th style="width:80px;">Jumlah</th><th style="width:100px;">Kondisi</th></tr></thead><tbody>'+itemsRows+'</tbody></table>'+
    (safeImageSrc(l.foto_pengembalian) ? '<div style="margin:18px 0;text-align:center;"><p style="font-size:12px;font-weight:600;color:#555;margin-bottom:8px;">Bukti Foto Pengembalian</p><img src="'+safeImageSrc(l.foto_pengembalian)+'" style="max-width:300px;max-height:220px;border-radius:8px;border:1px solid #ccc;"></div>' : '')+
    '<div class="sign-row">'+
      '<div class="sign-box">Yang Mengembalikan<div class="sign-line">'+escapeHtml(l.nama_peminjam)+'</div></div>'+
      '<div class="sign-box">PLP<div class="sign-line">&nbsp;</div></div>'+
    '</div>'+
  '</div>';
}
function openPrintModal(l){
  const docHtml = l.status==='Dikembalikan' ? buildPengembalianDoc(l) : buildPeminjamanDoc(l);
  document.getElementById('print-area').innerHTML = docHtml;
  openModal(
    docHtml +
    '<div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Tutup</button>'+
    '<button class="btn btn-primary" onclick="window.print()">'+ICONS.printer+' Cetak</button></div>',
    true
  );
}
async function reprintLoan(id){
  let l;
  try{ l = await guard(api.getLoan(id)); }catch(e){ return; }
  openPrintModal(l);
}

/* ============================USERS==================================== */
async function renderUsersView(){
  const tbody = document.getElementById('users-table-body');
  tbody.innerHTML = '<tr class="empty-row"><td colspan="6">Memuat data...</td></tr>';
  let rows;
  try{ rows = await guard(api.getUsers()); }catch(e){ return; }
  rows.sort((a,b)=>a.username.localeCompare(b.username));
  usersCache = rows;
  filterAndRenderUsersTable();
}
document.getElementById('user-search').addEventListener('input', filterAndRenderUsersTable);

function filterAndRenderUsersTable(){
  const q = document.getElementById('user-search').value.trim().toLowerCase();
  const rows = usersCache.filter(u=>{
    if(!q) return true;
    return u.username.toLowerCase().includes(q) ||
           u.nama.toLowerCase().includes(q) ||
           (u.kategori||'').toLowerCase().includes(q) ||
           (u.role==='admin' ? 'admin' : 'user').includes(q);
  });
  const tbody = document.getElementById('users-table-body');
  if(!rows.length){ tbody.innerHTML = '<tr class="empty-row"><td colspan="6">Tidak ada pengguna yang cocok dengan pencarian.</td></tr>'; return; }
  tbody.innerHTML = rows.map(u=>
    '<tr>'+
      '<td class="cell-code" data-label="Username">'+escapeHtml(u.username)+'</td>'+
      '<td data-label="Nama">'+escapeHtml(u.nama)+'</td>'+
      '<td data-label="Role"><span class="badge '+(u.role==='admin'?'badge-warn':'badge-neutral')+'"><span class="dot"></span>'+(u.role==='admin'?'Admin':'User')+'</span></td>'+
      '<td data-label="Kategori">'+escapeHtml(u.kategori||'-')+'</td>'+
      '<td data-label="Identitas">'+escapeHtml(u.identitas||'-')+'</td>'+
      '<td class="cell-actions-cell" data-label="Aksi"><div class="cell-actions">'+
        '<button class="btn btn-ghost btn-sm" onclick="openUserModal('+u.id+')">'+ICONS.edit+'</button>'+
        '<button class="btn btn-danger btn-sm" onclick="deleteUser('+u.id+')">'+ICONS.trash+'</button>'+
      '</div></td>'+
    '</tr>'
  ).join('');
}

function openUserModal(id){
  const editing = !!id;
  const u = editing ? usersCache.find(x=>x.id===id) : null;
  const html =
    '<div class="modal-head"><h3>'+(editing?'Ubah Pengguna':'Tambah Pengguna')+'</h3><button class="modal-close" onclick="closeModal()">'+ICONS.x+'</button></div>'+
    '<form id="user-form">'+
      '<div class="form-grid">'+
        '<div class="field"><label>Username</label><input type="text" id="uf-username" required value="'+(u?escapeHtml(u.username):'')+'"></div>'+
        '<div class="field"><label>Kata Sandi'+(editing?' (kosongkan jika tidak diubah)':'')+'</label><input type="password" id="uf-password" autocomplete="new-password" minlength="8" maxlength="128" '+(editing?'':'required')+' placeholder="'+(editing?'••••••••':'')+'"></div>'+
        '<div class="field full"><label>Nama Lengkap</label><input type="text" id="uf-nama" required value="'+(u?escapeHtml(u.nama):'')+'"></div>'+
        '<div class="field"><label>Role</label><select id="uf-role" onchange="toggleKategoriField()"><option value="user" '+(u&&u.role==='user'?'selected':'')+'>User</option><option value="admin" '+(u&&u.role==='admin'?'selected':'')+'>Admin</option></select></div>'+
        '<div class="field" id="uf-kategori-wrap"><label>Kategori</label><select id="uf-kategori"><option '+(u&&u.kategori==='Dosen'?'selected':'')+'>Dosen</option><option '+(u&&u.kategori==='Tendik'?'selected':'')+'>Tendik</option><option '+(u&&u.kategori==='Mahasiswa'?'selected':'')+'>Mahasiswa</option></select></div>'+
        '<div class="field full"><label>NIP / NIM</label><input type="text" id="uf-identitas" value="'+(u?escapeHtml(u.identitas||''):'')+'"></div>'+
      '</div>'+
      '<div class="modal-actions"><button type="button" class="btn btn-ghost" onclick="closeModal()">Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div>'+
    '</form>';
  openModal(html);
  toggleKategoriField();
  document.getElementById('user-form').addEventListener('submit', function(e){ saveUserForm(e, id); });
}
function toggleKategoriField(){
  const role = document.getElementById('uf-role').value;
  document.getElementById('uf-kategori-wrap').style.display = role==='admin' ? 'none' : 'block';
}
async function saveUserForm(e, id){
  e.preventDefault();
  const username = document.getElementById('uf-username').value.trim();
  const password = document.getElementById('uf-password').value;
  const nama = document.getElementById('uf-nama').value.trim();
  const role = document.getElementById('uf-role').value;
  const kategori = role==='admin' ? null : document.getElementById('uf-kategori').value;
  const identitas = document.getElementById('uf-identitas').value.trim() || '-';

  if(!username || !nama){ toast('Lengkapi data pengguna.', 'error'); return; }
  if(!id && !password){ toast('Kata sandi wajib diisi untuk pengguna baru.', 'error'); return; }

  const payload = {username, nama, role, kategori, identitas};
  if(password) payload.password = password;

  try{
    if(id) await guard(api.updateUser(id, payload));
    else await guard(api.createUser(payload));
  }catch(err){ return; }

  closeModal();
  toast('Pengguna berhasil disimpan.', 'success');
  await renderUsersView();
}
async function deleteUser(id){
  const u = usersCache.find(x=>x.id===id);
  if(!u) return;
  if(!confirm('Hapus pengguna "'+u.nama+'"?')) return;
  try{ await guard(api.deleteUser(id)); }catch(err){ return; }
  toast('Pengguna dihapus.', 'success');
  await renderUsersView();
}

/* ====================================DASHBOARD====================================== */
async function renderDashboard(){
  let data;
  try{ data = await guard(api.getDashboard(currentActivityRange)); }catch(e){ return; }
  try{ locationsCache = await guard(api.getLocations()); }catch(e){ locationsCache = []; }

  document.getElementById('kpi-jenis').textContent = data.kpi.totalJenis;
  document.getElementById('kpi-dipinjam').textContent = data.kpi.totalDipinjam;
  document.getElementById('kpi-dipinjam-sub').textContent = data.kpi.aktifCount + ' transaksi aktif';
  document.getElementById('kpi-tersedia').textContent = data.kpi.totalTersedia;

  renderLocationList();
  renderStatusChart(data.statusDist);
  renderActivityChart(data.activity);
  renderActiveItemsTable(data.activeItems);
}

document.querySelectorAll('#range-toggle button').forEach(btn=>{
  btn.addEventListener('click', async function(){
    document.querySelectorAll('#range-toggle button').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    currentActivityRange = btn.dataset.range==='all' ? 'all' : parseInt(btn.dataset.range,10);
    try{
      const d2 = await guard(api.getDashboard(currentActivityRange));
      renderActivityChart(d2.activity);
    }catch(e){ /* toast sudah ditampilkan oleh guard() */ }
  });
});

function safeRenderChart(fn, label){
  try{ fn(); }
  catch(err){
    console.error('Gagal membuat grafik ' + label + ':', err);
    toast('Gagal menampilkan grafik ' + label + '.', 'error');
  }
}

function renderStatusChart(dist){
  safeRenderChart(function(){
    const ctx = document.getElementById('chart-status');
    if(charts.status) charts.status.destroy();
    charts.status = new Chart(ctx, {
      type:'doughnut',
      data:{ labels:['Tersedia','Dipinjam','Rusak/Maintenance'], datasets:[{ data:[dist.tersedia,dist.dipinjam,dist.rusak], backgroundColor:[cssVar('--success'),cssVar('--accent-dark'),cssVar('--danger')], borderColor:cssVar('--surface'), borderWidth:2 }] },
      options:{
        responsive:true, maintainAspectRatio:false,
        cutout:'68%',
        plugins:{ legend:{ position:'bottom', labels:{ boxWidth:10, color:cssVar('--ink-soft'), font:{family:'IBM Plex Sans', size:11.5} } } }
      }
    });
  }, 'status ketersediaan');
}
function renderActivityChart(activity){
  safeRenderChart(function(){
    const labels = activity.dates.map(fmtTanggalPendek);
    const ctx = document.getElementById('chart-activity');
    if(charts.activity) charts.activity.destroy();
    // Rentang panjang (90 hari, 6 bulan/180 hari, semua) pakai line chart supaya
    // titik tanggal yang banyak tetap terbaca; rentang pendek tetap bar chart.
    const useLine = currentActivityRange === 'all' || Number(currentActivityRange) >= 90;
    function dataset(label, data, color){
      if(useLine){
        return { label, data, borderColor: color, backgroundColor: color, borderWidth: 2, tension: 0.3,
                 fill: false, pointRadius: 2, pointHoverRadius: 4, pointBackgroundColor: color };
      }
      return { label, data, backgroundColor: color, borderRadius: 4, maxBarThickness: 16 };
    }
    charts.activity = new Chart(ctx, {
      type: useLine ? 'line' : 'bar',
      data:{ labels, datasets:[
        dataset('Dipinjam', activity.dipinjam, cssVar('--accent-dark')),
        dataset('Dikembalikan', activity.dikembalikan, cssVar('--primary'))
      ]},
      options:{
        responsive:true, maintainAspectRatio:false,
        plugins:{ legend:{ position:'bottom', labels:{boxWidth:10, color:cssVar('--ink-soft'), font:{family:'IBM Plex Sans', size:11.5}} } },
        scales:{
          x:{ ticks:{ color:cssVar('--ink-soft'), font:{family:'IBM Plex Mono', size:10}, maxRotation:0, autoSkip:true, maxTicksLimit: 12 }, grid:{display:false} },
          y:{ beginAtZero:true, ticks:{ stepSize:1, color:cssVar('--ink-soft'), font:{family:'IBM Plex Mono', size:10} }, grid:{color:cssVar('--line-soft')} }
        }
      }
    });
  }, 'aktivitas per tanggal');
}
function renderActiveItemsTable(rows){
  const tbody = document.getElementById('active-items-body');
  if(!rows || !rows.length){ tbody.innerHTML = '<tr class="empty-row"><td colspan="5">Tidak ada barang yang sedang dipinjam.</td></tr>'; return; }
  tbody.innerHTML = rows.map(r=>
    '<tr><td data-label="Barang">'+escapeHtml(r.nama)+'</td><td data-label="Jumlah">'+r.jumlah+'</td><td data-label="Peminjam">'+escapeHtml(r.nama_peminjam)+'</td><td data-label="Sejak">'+fmtTanggal(r.tanggal_pinjam)+'</td>'+
    '<td data-label="Status"><span class="badge '+statusBadgeClass(r.status_label)+'"><span class="dot"></span>'+r.status_label+'</span></td></tr>'
  ).join('');
}

/* =====================================================================
   INIT — pulihkan sesi dari token tersimpan (jika ada) saat halaman dimuat
===================================================================== */
(async function init(){
  if(authToken){
    try{
      const resp = await api.me();
      session = resp.user;
      enterApp();
      return;
    }catch(e){
      setToken(null);
    }
  }
})();
