// Runs on the EDOM list page and on each questionnaire page.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.round(min + Math.random() * (max - min));

function settings() {
  return chrome.storage.local.get({ defaultScore: 4, overrides: {}, running: false, filled: 0, failed: 0, delay: 'normal' });
}

// Delay presets scale every human-like pause in the form flow.
const DELAYS = { cepat: 0.5, normal: 1, lambat: 2 };

// Score for one lecturer: per-lecturer override wins over the default. 6 = mixed.
function scoreFor(s, lecturer) {
  return s.overrides[lecturer] || s.defaultScore;
}

function waitFor(fn, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const v = fn();
      if (v) return resolve(v);
      if (Date.now() - t0 > timeout) return reject(new Error('timeout'));
      setTimeout(tick, 200);
    };
    tick();
  });
}

const isListPage = () => !!document.querySelector('#academic_year');
const isFormPage = () => !!document.querySelector('input[type=radio][name]:not([name="default-radio"])');

// Progress log shown in the popup; stored so it survives page navigation.
async function log(m) {
  const { logs } = await chrome.storage.local.get({ logs: [] });
  logs.push(new Date().toLocaleTimeString('id-ID', { hour12: false }) + '  ' + m);
  await chrome.storage.local.set({ logs: logs.slice(-100) });
}

// SPA navigation empties the year dropdown; re-select the year last used (or the first one).
// The visible TomSelect clone is the last #academic_year; read its DOM value only,
// because the TomSelect JS instance lives in the page world and extension
// scripts cannot see it. Drive it like a user: open the control, click the option.
const yearSelect = () => document.querySelector('#academic_year.tomselected');

async function selectYear() {
  const prev = (await chrome.storage.local.get({ academicYearId: '' })).academicYearId;
  const sel = yearSelect();
  if (!sel) return false;
  const opt = [...sel.options].find((o) => o.value && o.value === prev) || [...sel.options].find((o) => o.value);
  const ctrl = sel.closest('.form-group')?.querySelector('.ts-control');
  if (!opt || !ctrl) return false;
  if (ctrl.querySelector('.ts-dropdown')?.style.display === 'none') {
    ctrl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    ctrl.click();
    await sleep(250);
  }
  const item = [...ctrl.querySelectorAll('.ts-dropdown .option')].find((o) => o.dataset.value === opt.value);
  if (!item) return false;
  item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  item.click();
  await sleep(250);
  await chrome.storage.local.set({ academicYearId: opt.value });
  await log('Tahun akademik dipilih: ' + opt.textContent.trim());
  return true;
}

// Keep the year selected even after the run ends, when the SPA resets the dropdown.
let yearBusy = false;
async function keepYear() {
  if (yearBusy) return;
  const sel = yearSelect();
  if (!sel) return;
  yearBusy = true;
  try {
    const v = sel.value;
    if (v) {
      const prev = (await chrome.storage.local.get({ academicYearId: '' })).academicYearId;
      if (v !== prev) await chrome.storage.local.set({ academicYearId: v });
    } else {
      await selectYear();
    }
  } catch {
    // Extension context died (extension reloaded while this tab stayed open):
    // stop polling instead of spamming errors; the popup reloads the tab.
    clearInterval(yearTimer);
  } finally {
    yearBusy = false;
  }
}
const yearTimer = setInterval(keepYear, 500);

async function runList() {
  const s = await settings();
  if (!s.running) return;
  // The SPA resets the academic year dropdown after every navigation, so keep
  // re-selecting it until rows exist AND the selection has held for ~1s.
  let rows = [];
  let stable = 0;
  for (let i = 0; i < 40; i++) {
    if (!(await settings()).running) return;
    const sel = yearSelect();
    if (sel) {
      if (sel.value) {
        stable++;
        await chrome.storage.local.set({ academicYearId: sel.value });
      } else {
        stable = 0;
        await selectYear();
      }
    }
    rows = [...document.querySelectorAll('tbody tr')];
    if (rows.length && stable >= 2) break;
    await sleep(500);
  }
  const row = rows.find((tr) => /Belum Terisi/.test(tr.textContent));
  if (!row && rows.length === 0) return; // table never rendered: don't falsely report done
  if (!row) {
    await chrome.storage.local.set({ running: false });
    await log(`Selesai. Terisi: ${s.filled}, gagal: ${s.failed}`);
    chrome.runtime.sendMessage({ type: 'done', filled: s.filled, failed: s.failed });
    return;
  }
  const name = row.children[2]?.textContent.trim() || '';
  await log('Membuka kuesioner: ' + name);
  [...row.querySelectorAll('a')].find((a) => /Isi Kuisioner/.test(a.textContent)).click();
}

async function runForm() {
  const s = await settings();
  if (!s.running) return;
  // The form renders after its API call; wait for the first radio.
  await waitFor(isFormPage).catch(() => {});
  const header = [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('Isi Kuisioner'))?.textContent || '';
  const lecturer = (header.match(/Isi Kuisioner - (.+?) \|/) || [])[1] || '';
  const score = scoreFor(s, lecturer);
  const k = DELAYS[s.delay] || 1;

  const groups = () => [...new Set([...document.querySelectorAll('input[type=radio]:not([name="default-radio"])')].map((r) => r.name))];
  const allChecked = () => groups().every((g) => document.querySelector(`input[name="${g}"]:checked`));

  // Already filled (manually or earlier): leave without resubmitting.
  if (allChecked()) {
    await log('Dilewati (sudah terisi): ' + lecturer);
    history.back();
    return;
  }
  await log('Mengisi kuesioner: ' + lecturer);

  // Only one question is unlocked at a time; answer it, pause like a human, repeat.
  for (let guard = 0; guard < 100; guard++) {
    if (!(await settings()).running) return; // Stop button
    const group = [...new Set([...document.querySelectorAll('input[type=radio]:not([name="default-radio"])')]
      .filter((r) => !r.disabled && !r.checked)
      .map((r) => r.name))][0];
    if (!group) break;
    const pick = score === 6 ? (Math.random() < 0.5 ? 4 : 5) : score;
    document.querySelector(`input[name="${group}"][value="${pick}"]`)?.click();
    await sleep(rand(1500, 3500) * k);
  }

  if (!(await settings()).running) return;
  if (!allChecked()) { history.back(); return; } // incomplete: never submit a partial form
  await sleep(rand(1000, 2500) * k);
  [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Simpan')?.click();
  // Confirm only after the dialog is really shown, and only once, with a short pause.
  const confirm = await waitFor(() => document.querySelector('.swal2-confirm')).catch(() => null);
  let ok = false;
  if (confirm) {
    await sleep(rand(1000, 2000));
    confirm.click();
    ok = await waitFor(() => /Berhasil/.test(document.querySelector('[class*=toastify]')?.textContent || ''), 20000)
      .then(() => true).catch(() => false);
  }

  const cur = await settings();
  await chrome.storage.local.set({
    filled: cur.filled + (ok ? 1 : 0),
    failed: cur.failed + (ok ? 0 : 1),
  });
  await log((ok ? 'Berhasil disubmit: ' : 'GAGAL submit: ') + lecturer);
  await sleep(rand(5000, 15000) * k);
  history.back();
}

// This is a Vue SPA: navigation swaps the view without reloading, so the
// content script never runs again. Poll the URL and dispatch on each change.
let busy = false;
let lastPath = '';
async function dispatch() {
  if (busy) return;
  const path = location.pathname;
  if (path === lastPath) return;
  // The new view renders after the URL changes; if it isn't there yet, retry
  // on the next tick instead of marking this page as handled.
  if (!isListPage() && !isFormPage()) return;
  lastPath = path;
  busy = true;
  try {
    if (isListPage()) await runList();
    else await runForm();
  } catch {
    // Extension context died (extension reloaded while this tab stayed open).
    clearInterval(dispatchTimer);
    clearInterval(yearTimer);
  } finally {
    busy = false;
  }
}
const dispatchTimer = setInterval(dispatch, 500);
dispatch();

// Popup messages: lecturer names for the override list, and Start (re-kick the run
// on the current page without reloading it, which would lose the selected year).
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'lecturers') {
    (async () => {
      // The popup opens before the table is rendered; select the year and wait for rows.
      for (let i = 0; i < 25; i++) {
        if (isFormPage()) return reply([]); // form page: tbody rows are questions, not lecturers
        if (isListPage()) {
          const sel = yearSelect();
          if (sel && !sel.value) await selectYear();
          // Only real list rows carry the action link.
          const lecturers = [...document.querySelectorAll('tbody tr')]
            .filter((tr) => [...tr.querySelectorAll('a')].some((a) => /Isi Kuisioner|Lihat Jawaban/.test(a.textContent)))
            .map((tr) => ({ name: tr.children[2]?.textContent.trim() || '', filled: /Sudah Terisi/.test(tr.children[3]?.textContent || '') }))
            .filter((x) => x.name);
          if (lecturers.length) return reply(lecturers);
        }
        await sleep(200);
      }
      reply([]);
    })();
    return true; // keep the channel open for the async reply
  }
  if (msg.type === 'start') {
    lastPath = '';
    dispatch();
    reply('ok'); // acknowledges so the popup doesn't re-inject this script
  }
});
