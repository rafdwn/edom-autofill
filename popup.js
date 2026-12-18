const SCALES = ['Sangat Kurang', 'Kurang', 'Cukup', 'Baik', 'Sangat Baik'];
const options = (selected) =>
  ['<option value="0">Ikuti default</option>', ...SCALES.map((n, i) => `<option value="${i + 1}">${n}</option>`), '<option value="6">Acak Baik/Sangat Baik</option>']
    .map((o) => o.replace(`value="${selected}"`, `value="${selected}" selected`))
    .join('');

let s;

async function save(patch) {
  s = { ...s, ...patch };
  await chrome.storage.local.set(patch);
}

function render() {
  document.getElementById('default').innerHTML = SCALES.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('') +
    '<option value="6">Acak Baik/Sangat Baik</option>';
  document.getElementById('default').value = s.defaultScore;
  document.getElementById('delay').value = s.delay;
  const status = document.getElementById('status');
  status.textContent = s.running ? 'Sedang berjalan' : 'Tidak berjalan';
  status.dataset.running = s.running ? '1' : '0';
  const btn = document.getElementById('toggle');
  btn.textContent = s.running ? 'Stop' : 'Mulai';
  btn.className = s.running ? 'stop' : '';
}

function renderLecturers(tab, lecturers) {
  const box = document.getElementById('lecturers');
  // Empty also covers the form page (no list rows there) or a very slow table.
  if (!lecturers || !lecturers.length) {
    box.innerHTML = '<div class="hint">Buka halaman daftar EDOM untuk mengatur per dosen.</div>';
    return;
  }
  box.innerHTML = '<div class="label">Per dosen (opsional)</div><div class="list">' + lecturers.map(({ name, filled }) =>
    filled
      ? `<div class="row"><span title="${name}">${name}</span><span class="done">Sudah terisi</span></div>`
      : `<div class="row"><span title="${name}">${name}</span><select data-name="${name}">${options(s.overrides[name] || 0)}</select></div>`).join('') + '</div>';
  box.querySelectorAll('select').forEach((sel) => sel.addEventListener('change', async () => {
    const overrides = { ...s.overrides };
    const v = Number(sel.value);
    if (v) overrides[sel.dataset.name] = v; else delete overrides[sel.dataset.name];
    await save({ overrides });
  }));
}

// The tab may have been open before the extension loaded, so no content script
// runs in it yet: inject it once and retry. If it still doesn't answer, the open
// tab holds a dead script context (extension was reloaded); only reloading the
// page fixes that, and the academic year is restored from storage afterwards.
async function sendToTab(tabId, msg) {
  const first = await chrome.tabs.sendMessage(tabId, msg).catch(() => null);
  if (first) return first;
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] }).catch(() => {});
  const second = await chrome.tabs.sendMessage(tabId, msg).catch(() => null);
  if (second) return second;
  await chrome.tabs.reload(tabId).catch(() => {});
  for (let i = 0; i < 20; i++) {
    const r = await chrome.tabs.sendMessage(tabId, msg).catch(() => null);
    if (r) return r;
    await new Promise((res) => setTimeout(res, 500));
  }
  return null;
}

async function renderLog() {
  const { logs } = await chrome.storage.local.get({ logs: [] });
  const box = document.getElementById('log');
  box.textContent = logs.length ? logs[logs.length - 1] : 'Belum ada aktivitas.';
  box.title = box.textContent;
}

// Live while the popup is open.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.logs) renderLog();
  if (area === 'local' && changes.running) {
    s.running = changes.running.newValue;
    render();
  }
});

async function init() {
  s = await chrome.storage.local.get({ defaultScore: 4, overrides: {}, running: false, delay: 'normal' });
  render();
  renderLog();
  document.getElementById('default').addEventListener('change', (e) => save({ defaultScore: Number(e.target.value) }));
  document.getElementById('delay').addEventListener('change', (e) => save({ delay: e.target.value }));
  document.getElementById('toggle').addEventListener('click', async () => {
    if (s.running) return save({ running: false }).then(render);
    await save({ running: true, filled: 0, failed: 0 });
    await chrome.storage.local.set({ logs: [] });
    render();
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.url?.startsWith('https://academia.pnj.ac.id/dashboard/perkuliahan/isian-kuisioner-edom')) {
      // Kick the run in place; reloading would reset the academic year selection.
      sendToTab(tab.id, { type: 'start' });
    } else {
      chrome.tabs.create({ url: 'https://academia.pnj.ac.id/dashboard/perkuliahan/isian-kuisioner-edom' });
    }
  });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id && tab.url?.startsWith('https://academia.pnj.ac.id/')) {
    const names = await sendToTab(tab.id, { type: 'lecturers' });
    renderLecturers(tab, names);
  }
}

init();
