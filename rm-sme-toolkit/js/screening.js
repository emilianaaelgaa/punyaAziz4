/*
 * Modul 7 — Pre-screening: DTTOT (offline), SIPP PN se-Sulawesi Selatan, OSS (NIB), Direktori Putusan MA.
 *
 * Privasi: pencocokan DTTOT berjalan offline terhadap daftar resmi PPATK yang tersimpan di laptop.
 * Nama hanya dikirim ke situs resmi pengadilan/OSS saat Anda menekan tombolnya sendiri,
 * dan pencarian itu berjalan di browser Anda (tab baru), persis seperti mengetik manual.
 */
'use strict';
(function () {
  const { $, el, toast, store, readFileAs, exportXlsx, copyText, todayISO, fmtDateLong, safeFileName, linesOf } = App;

  /* ============================ DTTOT ============================ */
  const PPATK_PAGE = 'https://www.ppatk.go.id/dalam_negeri/read/1400/daftar-terduga-teroris-dan-organisasi-teroris-dttot.html';
  const TITLES = new Set(['H', 'HJ', 'HAJI', 'HAJAH', 'DR', 'DRS', 'DRA', 'IR', 'SH', 'SE', 'MM', 'MH', 'ST', 'SKOM', 'SPD', 'MPD', 'SSOS', 'AMD', 'MBA', 'MSI', 'MKN', 'SPN',
    'PT', 'CV', 'UD', 'TBK', 'PERSERO', 'FA', 'TN', 'NY', 'NN', 'SDR', 'SDRI', 'BPK', 'IBU', 'BAPAK', 'TUAN', 'NYONYA']);
  const RELATION = new Set(['BIN', 'BINTI', 'BINT', 'BT', 'BTI']);

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
      .replace(/[’'`]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }
  function tokens(s) { return norm(s).split(' ').filter((t) => t && !TITLES.has(t) && !RELATION.has(t)); }

  function jaroWinkler(a, b) {
    if (a === b) return 1;
    const la = a.length, lb = b.length;
    if (!la || !lb) return 0;
    const md = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1);
    const ma = new Array(la).fill(false), mb = new Array(lb).fill(false);
    let m = 0;
    for (let i = 0; i < la; i++) {
      for (let j = Math.max(0, i - md); j < Math.min(lb, i + md + 1); j++) {
        if (!mb[j] && a[i] === b[j]) { ma[i] = mb[j] = true; m++; break; }
      }
    }
    if (!m) return 0;
    let t = 0, k = 0;
    for (let i = 0; i < la; i++) { if (!ma[i]) continue; while (!mb[k]) k++; if (a[i] !== b[k]) t++; k++; }
    const jaro = (m / la + m / lb + (m - t / 2) / m) / 3;
    let p = 0;
    while (p < 4 && a[p] && a[p] === b[p]) p++;
    return jaro + p * 0.1 * (1 - jaro);
  }

  /** Skor kemiripan nama 0..1 (berbasis token, tahan salah ketik & urutan kata). */
  function nameScore(q, c) {
    const tq = tokens(q), tc = tokens(c);
    if (!tq.length || !tc.length) return 0;
    if (tq.join(' ') === tc.join(' ')) return 1;
    const used = new Array(tc.length).fill(false);
    let hit = 0;
    for (const a of tq) {
      let best = -1, bs = 0;
      tc.forEach((b, j) => { if (used[j]) return; const s = jaroWinkler(a, b); if (s > bs) { bs = s; best = j; } });
      if (best >= 0 && bs >= 0.92 && (a.length > 2 || bs === 1)) { used[best] = true; hit += bs; }
    }
    const coverage = hit / tq.length, precision = hit / tc.length;
    let score = 0.75 * coverage + 0.25 * precision;
    if (tq.length === 1 && tc.length > 1) score = Math.min(score, 0.6); // nama satu kata terlalu umum
    if (tq.length >= 2 && tc.length >= 2) score = Math.max(score, jaroWinkler(tq.join(' '), tc.join(' ')) * (Math.min(tq.length, tc.length) / Math.max(tq.length, tc.length) >= 0.75 ? 1 : 0.85));
    return score;
  }

  function dttotList() {
    const custom = store.get('dttot.custom', null);
    return custom || window.DTTOT_BUILTIN || { rows: [], jumlah: 0 };
  }
  let prepared = null, preparedFor = null;
  function prepare() {
    const L = dttotList();
    if (preparedFor === L) return prepared;
    prepared = L.rows.map((r, i) => ({
      i, row: r,
      names: String(r.nama || '').replace(/;+\s*$/, '').split(/\s+(?:alias|als\.?|a\.k\.a\.?|aka)\s+|;/i).map((s) => s.trim()).filter(Boolean),
      niks: (String(r.deskripsi || '').match(/\b\d{16}\b/g) || []),
    }));
    preparedFor = L;
    return prepared;
  }
  const STRONG = 0.93, WEAK = 0.85;
  function screenName(name) {
    const P = prepare();
    const out = [];
    for (const e of P) {
      let best = 0, bestName = '';
      for (const n of e.names) { const s = nameScore(name, n); if (s > best) { best = s; bestName = n; } }
      if (best >= WEAK) out.push({ entry: e.row, score: best, matched: bestName });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 10);
  }
  function screenNik(nik) {
    return prepare().filter((e) => e.niks.includes(nik)).map((e) => ({ entry: e.row, score: 1, matched: e.names[0], nikHit: true }));
  }

  function parseDttotSheet(aoa) {
    let hr = aoa.findIndex((r) => (r || []).some((c) => /^nama$/i.test(String(c || '').trim())));
    if (hr < 0) return null;
    const head = aoa[hr].map((h) => String(h || '').trim().toLowerCase());
    const col = (...ns) => { for (const n of ns) { const i = head.findIndex((h) => h.startsWith(n)); if (i >= 0) return i; } return -1; };
    const C = { nama: col('nama'), deskripsi: col('deskripsi', 'keterangan'), jenis: col('terduga', 'jenis'), kode: col('kode'), tempat: col('tempat'), tgl: col('tanggal', 'tgl'), wn: col('wn', 'kewarganegaraan'), alamat: col('alamat') };
    const cell = (r, k) => {
      const v = C[k] >= 0 ? r[C[k]] : '';
      if (v instanceof Date) return App.fmtDate(App.parseDate(v));
      return String(v == null ? '' : v).trim();
    };
    return aoa.slice(hr + 1).filter((r) => r && cell(r, 'nama')).map((r) => Object.fromEntries(Object.keys(C).map((k) => [k, cell(r, k)])));
  }
  async function importDttot(file) {
    const wb = XLSX.read(await readFileAs(file, 'array'), { type: 'array', cellDates: true });
    let rows = null;
    for (const n of wb.SheetNames) { rows = parseDttotSheet(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })); if (rows && rows.length) break; }
    if (!rows || !rows.length) { toast('Kolom "Nama" tidak ditemukan. Gunakan file EXCEL DTTOT dari situs PPATK.', 5000); return; }
    const d = new Date(file.lastModified || Date.now());
    const L = { sumber: 'PPATK — DTTOT (diimpor)', halaman: PPATK_PAGE, file: file.name, tanggal: App.isoDate(d.getFullYear(), d.getMonth() + 1, d.getDate()), diimpor: todayISO(), jumlah: rows.length, rows };
    if (store.set('dttot.custom', L)) { toast(`Daftar DTTOT diperbarui: ${rows.length} entri`); renderDttotInfo(); if (S.checked) runChecks(); }
  }

  /* ============================ SIPP Sulsel ============================ */
  // 23 PN di wilayah Pengadilan Tinggi Makassar (sumber: www.pt-makassar.go.id). host SIPP = sipp.pn-<kode>.go.id
  const COURTS = [
    ['makassar', 'PN Makassar', 'termasuk Pengadilan Niaga (pailit/PKPU), Tipikor & PHI Sulsel'],
    ['maros', 'PN Maros', ''], ['sungguminasa', 'PN Sungguminasa', 'Gowa'], ['takalar', 'PN Takalar', ''], ['pangkajene', 'PN Pangkajene', 'Pangkep'],
    ['barru', 'PN Barru', ''], ['parepare', 'PN Parepare', ''], ['sidrap', 'PN Sidrap', 'Sidenreng Rappang'], ['pinrang', 'PN Pinrang', ''],
    ['enrekang', 'PN Enrekang', ''], ['makale', 'PN Makale', 'Tana Toraja'], ['palopo', 'PN Palopo', ''], ['belopa', 'PN Belopa', 'Luwu'],
    ['masamba', 'PN Masamba', 'Luwu Utara'], ['malili', 'PN Malili', 'Luwu Timur'], ['sengkang', 'PN Sengkang', 'Wajo'], ['watansoppeng', 'PN Watansoppeng', 'Soppeng'],
    ['watampone', 'PN Watampone', 'Bone'], ['sinjai', 'PN Sinjai', ''], ['bulukumba', 'PN Bulukumba', ''], ['bantaeng', 'PN Bantaeng', ''],
    ['jeneponto', 'PN Jeneponto', ''], ['selayar', 'PN Selayar', 'Kep. Selayar'],
  ].map(([id, nama, ket]) => ({ id, nama, ket, sipp: `https://sipp.pn-${id}.go.id/list_perkara/search` }));
  const DEFAULT_COURTS = ['makassar', 'maros'];

  /** Kata kunci SIPP: buang bentuk usaha & tanda baca agar cocok dengan cara penulisan di register perkara. */
  function keyword(name) {
    return String(name || '').replace(/\b(PT|CV|UD|FA|TBK|PERSERO|KOPERASI)\b\.?/gi, ' ').replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  /** Buka hasil pencarian SIPP di tab baru (POST seperti tombol "Cari" di situs SIPP). */
  function openSipp(court, kw) {
    const f = el('form', { method: 'post', action: court.sipp, target: '_blank', style: { display: 'none' } },
      el('input', { type: 'hidden', name: 'search_keyword', value: kw }));
    document.body.appendChild(f);
    f.submit();
    f.remove();
  }
  const maUrl = (kw) => 'https://putusan3.mahkamahagung.go.id/search.html?q=' + encodeURIComponent('"' + kw + '"');

  /* ============================ State & UI ============================ */
  const S = store.get('ps.current', null) || { debitur: '', orang: '', nik: '', nib: '', courts: DEFAULT_COURTS.slice(), log: [], checked: false };
  const save = () => store.set('ps.current', S);
  const now = () => new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

  function names() {
    const list = [];
    if (S.debitur.trim()) list.push({ nama: S.debitur.trim(), peran: 'Debitur' });
    linesOf(S.orang).forEach((n) => list.push({ nama: n, peran: 'Pengurus/pemilik/penjamin' }));
    return list;
  }

  function renderDttotInfo() {
    const L = dttotList();
    const custom = !!store.get('dttot.custom', null);
    const age = L.tanggal ? App.daysBetween(L.tanggal, todayISO()) : null;
    $('#ps-dttot-info').innerHTML = '';
    $('#ps-dttot-info').appendChild(el('div', {}, el('strong', { text: `${L.jumlah || 0} entri` }), ` · versi file ${L.tanggal ? fmtDateLong(L.tanggal) : '-'} · ${custom ? 'diimpor ' + fmtDateLong(L.diimpor) : 'bawaan aplikasi'}`));
    if (age != null && age > 60) $('#ps-dttot-info').appendChild(el('div', { class: 'small', style: { color: 'var(--warn)' }, text: `⚠ Daftar berumur ${age} hari. Unduh file EXCEL terbaru dari PPATK lalu impor.` }));
  }

  function renderCourts() {
    const wrap = $('#ps-courts');
    wrap.innerHTML = '';
    COURTS.forEach((c) => {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = S.courts.includes(c.id);
      cb.addEventListener('change', () => { S.courts = COURTS.filter((x) => (x.id === c.id ? cb.checked : S.courts.includes(x.id))).map((x) => x.id); save(); renderSipp(); });
      const short = c.id === 'makassar' ? 'termasuk Niaga/Tipikor/PHI' : c.ket;
      wrap.appendChild(el('label', { class: 'check', title: c.ket, style: { minWidth: '190px' } }, cb, c.nama, short ? el('span', { class: 'small muted', text: ' ' + short }) : null));
    });
  }

  function logRow(sumber, nama, extra) {
    let r = S.log.find((x) => x.sumber === sumber && x.nama === nama);
    if (!r) { r = { sumber, nama, hasil: 'Belum dicek', catatan: '', waktu: '', link: '' }; S.log.push(r); }
    Object.assign(r, extra || {});
    return r;
  }

  function runChecks() {
    const list = names();
    if (!list.length) { toast('Isi minimal satu nama'); return; }
    S.checked = true;
    const niks = linesOf(S.nik).map((x) => x.replace(/\D/g, '')).filter((x) => x.length === 16);
    // DTTOT
    const res = $('#ps-dttot-result');
    res.innerHTML = '';
    const L = dttotList();
    const checks = list.map((p) => ({ ...p, hits: screenName(p.nama) }))
      .concat(niks.map((n) => ({ nama: 'NIK ' + n, peran: 'Nomor induk kependudukan', hits: screenNik(n), nik: true })));
    checks.forEach((p) => {
      const hits = p.hits;
      const strong = hits.filter((h) => h.score >= STRONG);
      const status = strong.length ? 'bad' : hits.length ? 'warn' : 'ok';
      const text = strong.length ? (p.nik ? '✗ NIK tercantum di DTTOT — wajib eskalasi ke unit kepatuhan' : '✗ Ada kecocokan kuat — wajib eskalasi ke unit kepatuhan') : hits.length ? '⚠ Ada nama mirip — periksa identitas (tgl lahir/NIK)' : '✓ Tidak ditemukan di DTTOT';
      logRow(p.nik ? 'DTTOT (NIK)' : 'DTTOT', p.nama, {
        hasil: strong.length ? 'Ditemukan — perlu tindak lanjut' : hits.length ? 'Perlu verifikasi (nama mirip)' : 'Tidak ditemukan',
        catatan: hits.length ? hits.slice(0, 3).map((h) => `${h.matched} (${Math.round(h.score * 100)}%${h.nikHit ? ', NIK sama' : ''}; ${h.entry.kode})`).join('; ') : `Dicocokkan terhadap ${L.jumlah} entri DTTOT versi ${L.tanggal || '-'}`,
        waktu: now(), link: PPATK_PAGE,
      });
      const box = el('div', { style: { padding: '10px 0', borderTop: '1px solid var(--border)' } },
        el('div', { class: 'row' }, el('strong', { text: p.nama }), el('span', { class: 'small muted', text: p.peran }), el('span', { class: 'pill ' + status, text: text })));
      if (hits.length) {
        const tb = el('table', { class: 't', style: { marginTop: '6px' } });
        tb.appendChild(el('thead', {}, el('tr', {}, ['Skor', 'Nama di DTTOT', 'Jenis', 'Kode', 'Tempat/Tgl lahir', 'WN', 'Keterangan'].map((h) => el('th', { text: h })))));
        tb.appendChild(el('tbody', {}, hits.map((h) => el('tr', {},
          el('td', { class: 'num', text: Math.round(h.score * 100) + '%' + (h.nikHit ? ' · NIK' : '') }),
          el('td', {}, el('div', { style: { fontWeight: 600 }, text: h.matched }), el('div', { class: 'small muted', text: h.entry.nama.length > 160 ? h.entry.nama.slice(0, 160) + '…' : h.entry.nama })),
          el('td', { text: h.entry.jenis }), el('td', { class: 'nowrap', text: h.entry.kode }),
          el('td', { class: 'small', text: [h.entry.tempat, h.entry.tgl].filter(Boolean).join(' / ') }), el('td', { class: 'small', text: h.entry.wn }),
          el('td', { class: 'small', text: (h.entry.deskripsi || '').slice(0, 220) })))));
        box.appendChild(el('div', { class: 'table-wrap', style: { maxHeight: 'none' } }, tb));
      }
      res.appendChild(box);
    });
    // Baris log untuk sumber online (diisi saat dibuka)
    list.forEach((p) => {
      const kw = keyword(p.nama);
      S.courts.forEach((id) => { const c = COURTS.find((x) => x.id === id); logRow('SIPP ' + c.nama, p.nama, { link: c.sipp, catatan: logRow('SIPP ' + c.nama, p.nama).catatan || 'kata kunci: ' + kw }); });
      logRow('Direktori Putusan MA', p.nama, { link: maUrl(kw) });
    });
    if (S.nib.trim()) logRow('OSS (NIB)', S.nib.trim(), { link: 'https://oss.go.id/id' });
    // buang baris yang namanya sudah tidak ada
    const valid = new Set(list.map((p) => p.nama).concat(S.nib.trim() ? [S.nib.trim()] : [], niks.map((n) => 'NIK ' + n)));
    S.log = S.log.filter((r) => valid.has(r.nama) && (!r.sumber.startsWith('SIPP ') || S.courts.some((id) => r.sumber === 'SIPP ' + COURTS.find((c) => c.id === id).nama)));
    save();
    renderSipp();
    renderOss();
    renderLog();
  }

  function renderSipp() {
    const wrap = $('#ps-sipp');
    wrap.innerHTML = '';
    const list = names();
    if (!list.length) { wrap.appendChild(el('p', { class: 'muted', text: 'Isi nama lalu klik "Periksa".' })); return; }
    const courts = COURTS.filter((c) => S.courts.includes(c.id));
    const tb = el('table', { class: 't' });
    tb.appendChild(el('thead', {}, el('tr', {}, el('th', { text: 'Nama' }), el('th', { text: 'Kata kunci' }), el('th', { text: 'Cari di SIPP (tab baru)' }), el('th', { text: 'Nasional' }))));
    const body = el('tbody');
    list.forEach((p) => {
      const kwInput = el('input', { class: 'in-cell', value: keyword(p.nama), style: { minWidth: '160px' } });
      const btns = courts.map((c) => (App.HOSTED ? el('a', {
        class: 'btn secondary sm', style: { margin: '2px' }, href: c.sipp, target: '_blank', rel: 'noopener', title: 'Menyalin kata kunci lalu membuka halaman pencarian SIPP',
        onclick: () => {
          copyText(kwInput.value.trim());
          const r = logRow('SIPP ' + c.nama, p.nama);
          r.waktu = now(); r.catatan = 'kata kunci: ' + kwInput.value.trim();
          if (r.hasil === 'Belum dicek') r.hasil = 'Dibuka — isi hasil';
          save(); renderLog();
        },
      }, c.nama.replace('PN ', '') + ' ↗') : el('button', {
        class: 'btn secondary sm', style: { margin: '2px' }, title: c.ket || c.nama,
        onclick: () => {
          openSipp(c, kwInput.value.trim());
          const r = logRow('SIPP ' + c.nama, p.nama);
          r.waktu = now(); r.catatan = 'kata kunci: ' + kwInput.value.trim();
          if (r.hasil === 'Belum dicek') r.hasil = 'Dibuka — isi hasil';
          save(); renderLog();
        },
      }, c.nama.replace('PN ', ''))));
      const all = courts.length > 1 && !App.HOSTED ? el('button', {
        class: 'btn sm', style: { margin: '2px' },
        onclick: () => {
          courts.forEach((c, i) => setTimeout(() => {
            openSipp(c, kwInput.value.trim());
            const r = logRow('SIPP ' + c.nama, p.nama); r.waktu = now(); r.catatan = 'kata kunci: ' + kwInput.value.trim();
            if (r.hasil === 'Belum dicek') r.hasil = 'Dibuka — isi hasil';
            save(); renderLog();
          }, i * 400));
        },
      }, 'Buka semua') : null;
      const ma = el('a', { href: maUrl(kwInput.value), target: '_blank', rel: 'noopener', class: 'btn ghost sm' }, 'Putusan MA ↗');
      ma.addEventListener('click', () => { ma.href = maUrl(kwInput.value.trim()); const r = logRow('Direktori Putusan MA', p.nama); r.waktu = now(); if (r.hasil === 'Belum dicek') r.hasil = 'Dibuka — isi hasil'; save(); renderLog(); });
      body.appendChild(el('tr', {}, el('td', {}, el('div', { style: { fontWeight: 600 }, text: p.nama }), el('div', { class: 'small muted', text: p.peran })), el('td', {}, kwInput), el('td', {}, btns, all), el('td', {}, ma)));
    });
    tb.appendChild(body);
    wrap.appendChild(el('div', { class: 'table-wrap', style: { maxHeight: 'none' } }, tb));
    if (App.HOSTED) wrap.appendChild(el('p', { class: 'small', style: { color: 'var(--warn)', marginTop: '6px' }, text: 'Versi online: tombol menyalin kata kunci lalu membuka halaman pencarian SIPP. Tempel (Ctrl+V) di kotak pencarian lalu klik Cari. Di versi offline, hasil pencarian langsung terbuka.' }));
  }

  function renderOss() {
    const wrap = $('#ps-oss');
    wrap.innerHTML = '';
    const nib = S.nib.replace(/\D/g, '');
    if (!S.nib.trim()) { wrap.appendChild(el('p', { class: 'muted', text: 'Isi NIB (13 digit) bila ada. OSS hanya menyediakan pencarian berdasarkan nomor NIB, bukan nama.' })); return; }
    const ok = nib.length === 13;
    wrap.append(
      el('div', { class: 'row' }, el('span', { class: 'pill ' + (ok ? 'ok' : 'bad'), text: ok ? '✓ Format NIB valid (13 digit)' : `✗ Format NIB tidak valid (${nib.length} digit, seharusnya 13)` }),
        el('a', {
          class: 'btn sm', href: 'https://oss.go.id/id', target: '_blank', rel: 'noopener', onclick: () => {
            copyText(nib);
            const r = logRow('OSS (NIB)', S.nib.trim()); r.waktu = now(); if (r.hasil === 'Belum dicek') r.hasil = 'Dibuka — isi hasil'; save(); renderLog();
          },
        }, 'Salin NIB & buka OSS ↗')),
      el('p', { class: 'small muted', style: { marginTop: '8px' }, text: 'Di situs OSS: gulir ke bagian bawah halaman → kotak "Pencarian NIB" → tempel (Ctrl+V) → selesaikan verifikasi (captcha) → cocokkan nama pelaku usaha, status, dan KBLI dengan dokumen debitur.' }));
  }

  const HASIL = ['Belum dicek', 'Dibuka — isi hasil', 'Tidak ditemukan', 'Ditemukan — tidak terkait debitur', 'Perlu verifikasi (nama mirip)', 'Ditemukan — perlu tindak lanjut'];
  function renderLog() {
    const wrap = $('#ps-log');
    wrap.innerHTML = '';
    if (!S.log.length) { wrap.appendChild(el('p', { class: 'muted', text: 'Belum ada pengecekan.' })); return; }
    const tb = el('table', { class: 't' });
    tb.appendChild(el('thead', {}, el('tr', {}, ['Sumber', 'Nama / NIB', 'Hasil', 'Catatan', 'Waktu cek', 'Link'].map((h) => el('th', { text: h })))));
    tb.appendChild(el('tbody', {}, S.log.map((r) => {
      const sel = el('select', { class: 'in-cell' }, HASIL.map((h) => el('option', { value: h, text: h })));
      sel.value = HASIL.includes(r.hasil) ? r.hasil : HASIL[0];
      sel.addEventListener('change', () => { r.hasil = sel.value; if (!r.waktu) r.waktu = now(); save(); });
      const cat = el('input', { class: 'in-cell', value: r.catatan || '', placeholder: 'mis. nomor perkara / alasan tidak terkait' });
      cat.addEventListener('change', () => { r.catatan = cat.value; save(); });
      return el('tr', {}, el('td', { class: 'nowrap', text: r.sumber }), el('td', { text: r.nama }), el('td', {}, sel), el('td', { style: { minWidth: '260px' } }, cat),
        el('td', { class: 'small nowrap', text: r.waktu || '-' }), el('td', {}, r.link ? el('a', { href: r.link, target: '_blank', rel: 'noopener', class: 'small' }, 'buka ↗') : ''));
    })));
    wrap.appendChild(el('div', { class: 'table-wrap', style: { maxHeight: 'none' } }, tb));
  }

  function exportBukti() {
    const d = App.modules.docgen ? App.modules.docgen.getData() : {};
    const L = dttotList();
    const rows = [
      ['BUKTI PENGECEKAN PRE-SCREENING'], ['Debitur', S.debitur], ['Tanggal ekspor', new Date().toLocaleString('id-ID')], ['Pemeriksa', d.nama_rm || ''],
      ['Versi daftar DTTOT', `${L.jumlah} entri, file ${L.tanggal || '-'} (${L.file || 'bawaan'})`], ['Wilayah SIPP', COURTS.filter((c) => S.courts.includes(c.id)).map((c) => c.nama).join(', ')], [],
      ['Sumber', 'Nama / NIB', 'Hasil', 'Catatan', 'Waktu cek', 'Link'], ...S.log.map((r) => [r.sumber, r.nama, r.hasil, r.catatan, r.waktu, r.link]),
    ];
    exportXlsx('Bukti Pre-screening - ' + safeFileName(S.debitur || 'debitur') + ' - ' + todayISO() + '.xlsx', [{ name: 'Pre-screening', rows, cols: [26, 34, 30, 60, 20, 60] }]);
  }

  function init() {
    $('#ps-debitur').value = S.debitur; $('#ps-orang').value = S.orang; $('#ps-nik').value = S.nik; $('#ps-nib').value = S.nib;
    [['#ps-debitur', 'debitur'], ['#ps-orang', 'orang'], ['#ps-nik', 'nik'], ['#ps-nib', 'nib']].forEach(([sel, k]) => $(sel).addEventListener('input', () => { S[k] = $(sel).value; save(); }));
    $('#ps-run').addEventListener('click', runChecks);
    $('#ps-from-profile').addEventListener('click', () => {
      const d = App.modules.docgen.getData();
      if (d.nama_perusahaan) S.debitur = d.nama_perusahaan;
      const people = (d.pengurus || []).map((p) => p.nama).filter(Boolean);
      if (people.length) S.orang = people.join('\n');
      if (d.nib) S.nib = d.nib;
      $('#ps-debitur').value = S.debitur; $('#ps-orang').value = S.orang; $('#ps-nib').value = S.nib;
      save();
      toast(d.nama_perusahaan || people.length ? 'Data diambil dari profil debitur' : 'Profil debitur (tab 3) masih kosong');
    });
    $('#ps-clear').addEventListener('click', () => {
      Object.assign(S, { debitur: '', orang: '', nik: '', nib: '', log: [], checked: false });
      ['#ps-debitur', '#ps-orang', '#ps-nik', '#ps-nib'].forEach((s) => { $(s).value = ''; });
      $('#ps-dttot-result').innerHTML = '';
      save(); renderSipp(); renderOss(); renderLog();
    });
    $('#ps-dttot-import').addEventListener('click', () => $('#ps-dttot-file').click());
    $('#ps-dttot-file').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) { try { await importDttot(f); } catch (err) { toast('Gagal impor: ' + err.message, 5000); } } });
    $('#ps-dttot-reset').addEventListener('click', () => { store.remove('dttot.custom'); renderDttotInfo(); toast('Kembali ke daftar DTTOT bawaan'); });
    $('#ps-court-default').addEventListener('click', () => { S.courts = DEFAULT_COURTS.slice(); save(); renderCourts(); renderSipp(); });
    $('#ps-court-all').addEventListener('click', () => { S.courts = COURTS.map((c) => c.id); save(); renderCourts(); renderSipp(); });
    $('#ps-export').addEventListener('click', exportBukti);
    $('#ps-copy').addEventListener('click', () => copyText([`Pre-screening ${S.debitur} (${new Date().toLocaleString('id-ID')})`, ...S.log.map((r) => `- ${r.sumber} | ${r.nama} | ${r.hasil}${r.catatan ? ' | ' + r.catatan : ''}`)].join('\n')));
    renderDttotInfo();
    renderCourts();
    renderSipp();
    renderOss();
    renderLog();
    if (S.checked && names().length) runChecks();
  }

  App.dttot = { norm, tokens, nameScore, jaroWinkler, screenName, dttotList, parseDttotSheet };
  App.modules.screening = { init, S, COURTS, keyword };
})();
