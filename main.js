const VERSION = '0.0.1-m0';
const $ = (id) => document.getElementById(id);
$('ver').textContent = 'v' + VERSION;

function netState() { $('net').textContent = navigator.onLine ? 'online' : 'offline'; }
addEventListener('online', netState);
addEventListener('offline', netState);
netState();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(
    () => { $('sw').textContent = 'offline cache on'; },
    () => { $('sw').textContent = 'offline cache failed'; }
  );
}

async function isDicom(file) {
  if (file.size < 132) return false;
  const b = new Uint8Array(await file.slice(128, 132).arrayBuffer());
  return b[0] === 0x44 && b[1] === 0x49 && b[2] === 0x43 && b[3] === 0x4d;
}

async function scanFolder(files) {
  const list = Array.from(files);
  let dicom = 0, other = 0, bytes = 0, i = 0;
  const dirs = new Set();
  const CONC = 16;
  async function worker() {
    while (i < list.length) {
      const f = list[i++];
      if (await isDicom(f)) {
        dicom++; bytes += f.size;
        const p = f.webkitRelativePath || f.name;
        dirs.add(p.split('/').slice(0, -1).join('/'));
      } else other++;
      if ((i & 63) === 0) $('out').textContent = 'Scanning ' + i + ' / ' + list.length;
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  $('out').textContent =
    'Files: ' + list.length + '\nDICOM (DICM preamble): ' + dicom +
    '\nOther/skipped: ' + other + '\nDICOM size: ' + (bytes / 1048576).toFixed(1) + ' MB' +
    '\nSubfolders with DICOM: ' + dirs.size +
    '\n\nM0 only counts files. Series parsing comes in M1.';
}

$('folder').addEventListener('change', (e) => {
  if (e.target.files.length) scanFolder(e.target.files);
});
$('zip').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (f) $('out').textContent = 'ZIP selected: ' + f.name + ' (' + (f.size / 1048576).toFixed(1) + ' MB)\nUnzipping comes in M1.';
});
