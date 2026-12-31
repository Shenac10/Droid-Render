(() => {
  async function save(url, name) {
    try {
      const blob = await (await fetch(url)).blob();
      if (!AndroidSaver.begin(name, blob.type || 'application/octet-stream')) return;
      const step = 768 * 1024;
      for (let i = 0; i < blob.size; i += step) {
        const data = await new Promise((ok, no) => {
          const r = new FileReader();
          r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
          r.onerror = no;
          r.readAsDataURL(blob.slice(i, i + step));
        });
        if (!AndroidSaver.chunk(data)) return;
      }
      AndroidSaver.end();
    } catch (e) { AndroidSaver.fail(String(e)); }
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[download]');
    if (a && a.href.startsWith('blob:')) { e.preventDefault(); save(a.href, a.download || 'droidrender.mp4'); }
  }, true);
})();
