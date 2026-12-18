chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type !== 'done') return;
  const total = msg.filled + msg.failed;
  chrome.notifications.create({
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icon128.png'),
    title: 'EDOM Autofill selesai',
    message: `${msg.filled} dari ${total} kuesioner terisi` + (msg.failed ? `, ${msg.failed} gagal` : '') + '.',
  });
});
