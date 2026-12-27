// =========================================================================
//  SET THIS ONCE: paste the Web App /exec URL from Google Apps Script.
//  Example: 'https://script.google.com/macros/s/AKfycb.../exec'
// =========================================================================
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbx9K6jsrynpL8AKGvn1ce0cLvnqo-m6y_bardkXKUVZIy2w6xdL75xdQ1_Cd91HpbnUqw/exec';
const POLL_MS = 3000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

const $ = (s) => document.querySelector(s);
const state = { file: null, rid: null, timer: null, stream: null, facing: 'user',
  photos: [], selected: new Set(), selectMode: false, zipTimer: null };
let jsonpSeq = 0;

// Google Apps Script Web Apps are called via JSONP so no CORS header is needed.
function jsonp(params) {
  return new Promise((resolve, reject) => {
    const cb = '__pfCb_' + (++jsonpSeq) + '_' + Date.now();
    const s = document.createElement('script');
    const timer = setTimeout(() => { cleanup(); reject(new Error('Request timed out')); }, 15000);
    function cleanup() { clearTimeout(timer); delete window[cb]; s.remove(); }
    window[cb] = (data) => { cleanup(); resolve(data); };
    const qs = Object.entries({ ...params, callback: cb })
      .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
    s.src = APPS_SCRIPT_URL + (APPS_SCRIPT_URL.includes('?') ? '&' : '?') + qs;
    s.onerror = () => { cleanup(); reject(new Error('Network error')); };
    document.head.appendChild(s);
  });
}

function setStatus(msg, isError = false) {
  const el = $('#statusLine');
  el.textContent = msg || '';
  el.style.color = isError ? '#b4472a' : '#2e6b4f';
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function loadConfig() {
  if (APPS_SCRIPT_URL.includes('PASTE_')) return;
  try {
    const d = await jsonp({ action: 'config' });
    if (d.site_name) { $('#siteName').textContent = d.site_name; document.title = d.site_name + ' — Find your photos'; }
    if (d.ttl_minutes) $('#consentBox').closest('label').querySelector('span').textContent +=
      ` Links expire after ${d.ttl_minutes} minutes.`;
  } catch (_) { /* keep defaults */ }
}

function pickFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) return setStatus('Please choose an image file.', true);
  if (file.size > 8 * 1024 * 1024) return setStatus('That photo is larger than 8 MB.', true);
  state.file = file;
  $('#fileName').textContent = file.name;
  const reader = new FileReader();
  reader.onload = () => { $('#preview').src = reader.result; $('#previewWrap').hidden = false; };
  reader.readAsDataURL(file);
  setStatus('');
  updateButton();
}
function updateButton() {
  $('#searchBtn').disabled = !(state.file && $('#consentBox').checked && !APPS_SCRIPT_URL.includes('PASTE_'));
}

$('#dropzone').addEventListener('click', () => $('#fileInput').click());
$('#dropzone').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') $('#fileInput').click(); });
$('#dropzone').addEventListener('dragover', (e) => { e.preventDefault(); $('#dropzone').classList.add('over'); });
$('#dropzone').addEventListener('dragleave', () => $('#dropzone').classList.remove('over'));
$('#dropzone').addEventListener('drop', (e) => { e.preventDefault(); $('#dropzone').classList.remove('over'); pickFile(e.dataTransfer.files[0]); });
$('#fileInput').addEventListener('change', () => pickFile($('#fileInput').files[0]));
$('#consentBox').addEventListener('change', updateButton);

function stopStream() {
  if (state.stream) { state.stream.getTracks().forEach((t) => t.stop()); state.stream = null; }
}
async function startCamera(facing, fallbackToNative = true) {
  stopStream();
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing } }, audio: false
    });
    $('#camVideo').srcObject = state.stream;
    $('#camModal').hidden = false;
    $('#camFlipLabel').textContent = facing === 'user' ? 'Front camera' : 'Back camera';
    $('#camFlip').title = facing === 'user' ? 'Switch to back camera' : 'Switch to front camera';
    $('#camNote').hidden = true;
    return true;
  } catch (_) {
    if (fallbackToNative) {
      $('#camModal').hidden = true;
      $('#cameraInput').setAttribute('capture', facing);
      $('#cameraInput').click();
    }
    return false;
  }
}
$('#cameraBtn').addEventListener('click', () => {
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext) startCamera(state.facing);
  else $('#cameraInput').click();
});
$('#camFlip').addEventListener('click', async () => {
  const prev = state.facing;
  const next = prev === 'user' ? 'environment' : 'user';
  state.facing = next;
  if (!(await startCamera(next, false))) {
    state.facing = prev;
    await startCamera(prev, false);
    $('#camNote').textContent = 'Only one camera is available on this device.';
    $('#camNote').hidden = false;
  }
});
$('#cameraInput').addEventListener('change', () => pickFile($('#cameraInput').files[0]));
function stopCamera() {
  stopStream();
  $('#camModal').hidden = true;
  $('#camNote').hidden = true;
}
$('#camClose').addEventListener('click', stopCamera);
$('#camShutter').addEventListener('click', () => {
  const v = $('#camVideo');
  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  c.toBlob((blob) => { if (blob) pickFile(new File([blob], 'selfie.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.9);
  stopCamera();
});

function asBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

function updateSelectionUI() {
  $('#selectBtn').textContent = state.selectMode ? 'Done selecting' : 'Select';
  $('#zipSelectedBtn').disabled = !state.selected.size;
  $('#zipSelectedBtn').textContent = state.selected.size
    ? `Download selected (${state.selected.size})` : 'Download selected (ZIP)';
  for (const tile of $('#grid').querySelectorAll('.tile')) {
    const on = state.selected.has(tile.dataset.id);
    tile.classList.toggle('selected', on);
    const cb = tile.querySelector('input[type=checkbox]');
    if (cb) cb.checked = on;
  }
}

function renderResult(d) {
  $('#formView').hidden = true;
  $('#resultView').hidden = false;
  state.photos = d.photos || [];
  state.selected.clear();
  state.selectMode = false;
  $('#resultActions').hidden = !state.photos.length;
  $('#zipStatus').textContent = '';
  $('#resultTitle').textContent = d.count ? `Found ${d.count} photo${d.count === 1 ? '' : 's'}` : 'No matches found';
  $('#resultSub').textContent = d.count
    ? 'Download individual photos, or select several and get them as one ZIP.'
    : (d.message || d.error || 'Please try another selfie.');
  const mins = Math.max(1, Math.round(((d.expires_at || Date.now() / 1000 + (d.ttl_minutes || 120) * 60) - Date.now() / 1000) / 60));
  $('#resultNotice').textContent = d.count
    ? `Links and ZIPs expire in about ${mins} minutes. Download what you need before then.`
    : '';
  $('#resultNotice').hidden = !d.count;
  const grid = $('#grid');
  grid.innerHTML = '';
  for (const p of state.photos) {
    const tile = document.createElement('article');
    tile.className = 'tile';
    tile.dataset.id = p.id;
    const img = p.thumb_url
      ? `<img src="${esc(p.thumb_url)}" alt="${esc(p.filename)}" loading="lazy">`
      : '<img alt="Preview unavailable">';
    tile.innerHTML = `${img}
      <div class="tile-body">
        <label class="tile-check" onclick="event.stopPropagation()">
          <input type="checkbox" ${state.selectMode ? '' : 'hidden'}>
          <span class="tile-title" title="${esc(p.album + ' / ' + p.filename)}">${esc(p.album)}</span>
        </label>
        <div class="tile-meta"><span>${esc(p.taken_date || p.group || '')}</span><span class="badge">${Math.round(p.score * 100)}%</span></div>
        <a href="${esc(p.download_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Download original ↗</a>
      </div>`;
    tile.addEventListener('click', () => {
      if (!state.selectMode) return;
      if (state.selected.has(p.id)) state.selected.delete(p.id);
      else state.selected.add(p.id);
      updateSelectionUI();
    });
    tile.querySelector('input[type=checkbox]').addEventListener('change', (e) => {
      if (e.target.checked) state.selected.add(p.id); else state.selected.delete(p.id);
      updateSelectionUI();
    });
    grid.appendChild(tile);
  }
  updateSelectionUI();
}

async function pollResult(rid) {
  const started = Date.now();
  clearInterval(state.timer);
  state.timer = setInterval(async () => {
    if (Date.now() - started > POLL_TIMEOUT_MS) {
      clearInterval(state.timer);
      setStatus('Still processing — please refresh in a minute.', true);
      return;
    }
    try {
      const d = await jsonp({ action: 'status', rid });
      if (d.status === 'done' || d.error) {
        clearInterval(state.timer);
        setStatus('');
        $('#searchBtn').disabled = false;
        renderResult(d);
      }
    } catch (_) { /* retry */ }
  }, POLL_MS);
}

$('#searchBtn').addEventListener('click', async () => {
  if (!state.file || !$('#consentBox').checked) return;
  if (APPS_SCRIPT_URL.includes('PASTE_')) return setStatus('Set APPS_SCRIPT_URL in app.js first.', true);
  $('#searchBtn').disabled = true;
  setStatus('Uploading your selfie…');
  try {
    const b64 = await asBase64(state.file);
    const rid = (window.crypto && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : String(Date.now()) + Math.random().toString(36).slice(2)).slice(0, 20);
    // no-cors POST: the browser does not need a CORS response header; the
    // client-generated rid is then used to poll for results via JSONP.
    await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        rid,
        selfie: b64,
        mime: state.file.type,
        name: $('#nameInput').value.trim(),
        consent: '1',
      }),
    });
    state.rid = rid;
    setStatus('Searching your photos… this takes a few seconds.');
    pollResult(rid);
  } catch (err) {
    $('#searchBtn').disabled = false;
    setStatus(err.message || 'Upload failed. Please try again.', true);
  }
});

$('#selectBtn').addEventListener('click', () => {
  state.selectMode = !state.selectMode;
  if (!state.selectMode) state.selected.clear();
  for (const cb of $('#grid').querySelectorAll('input[type=checkbox]')) cb.hidden = !state.selectMode;
  updateSelectionUI();
});

function newRid() {
  return (window.crypto && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '')
    : String(Date.now()) + Math.random().toString(36).slice(2)).slice(0, 20);
}

async function requestZip(ids) {
  if (!ids.length || !state.rid) return;
  if (APPS_SCRIPT_URL.includes('PASTE_')) return setStatus('Set APPS_SCRIPT_URL in app.js first.', true);
  const zrid = newRid();
  const btn = $('#zipSelectedBtn');
  const btnAll = $('#zipAllBtn');
  btn.disabled = btnAll.disabled = true;
  $('#zipStatus').textContent = `Preparing a ZIP of ${ids.length} photo${ids.length === 1 ? '' : 's'}…`;
  try {
    await fetch(APPS_SCRIPT_URL, {
      method: 'POST', mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'zip', rid: zrid, source_rid: state.rid,
                             ids: ids.join(','), consent: '1' }),
    });
    const started = Date.now();
    clearInterval(state.zipTimer);
    state.zipTimer = setInterval(async () => {
      if (Date.now() - started > 5 * 60 * 1000) {
        clearInterval(state.zipTimer);
        $('#zipStatus').textContent = 'Still preparing — please refresh in a minute.';
        btn.disabled = btnAll.disabled = false;
        return;
      }
      try {
        const d = await jsonp({ action: 'status', rid: zrid });
        if (d.status === 'done' || d.error) {
          clearInterval(state.zipTimer);
          btn.disabled = btnAll.disabled = false;
          if (d.error) { $('#zipStatus').textContent = d.error; return; }
          if (!d.download_url) { $('#zipStatus').textContent = 'No photos available for that selection.'; return; }
          $('#zipStatus').textContent = 'Your ZIP is ready — download starting…';
          window.location.href = d.download_url;
        }
      } catch (_) { /* retry */ }
    }, 3000);
  } catch (err) {
    $('#zipStatus').textContent = err.message || 'Could not prepare the ZIP.';
    btn.disabled = btnAll.disabled = false;
  }
}

$('#zipSelectedBtn').addEventListener('click', () => requestZip(Array.from(state.selected)));
$('#zipAllBtn').addEventListener('click', () => requestZip(state.photos.map((p) => p.id)));

$('#newBtn').addEventListener('click', () => {
  clearInterval(state.timer);
  clearInterval(state.zipTimer);
  state.file = null; state.rid = null; state.selected.clear(); state.selectMode = false;
  $('#resultView').hidden = true; $('#formView').hidden = false;
  $('#previewWrap').hidden = true; $('#fileName').textContent = '';
  $('#fileInput').value = ''; $('#cameraInput').value = '';
  updateButton();
});

loadConfig();
updateButton();
