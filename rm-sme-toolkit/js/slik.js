/*
 * Modul 8 — Rekap SLIK (iDeb OJK) → Excel. Offline; data TIDAK disimpan (hanya di memori selama tab terbuka).
 * Pembacaan berbasis label kolom iDeb (format "Informasi Debitur" SLIK OJK).
 */
'use strict';
(function () {
  const { $, el, toast, fmt, fmtRp, parseAmount, parseDate, fmtDate, todayISO, readFileAs, setupDrop, setProgress, exportXlsx, safeFileName, MONTHS, daysBetween } = App;

  /* ---------------------------- Label ---------------------------- */
  const KV = [
    'No Rekening', 'Sifat Kredit/Pembiayaan', 'Jenis Kredit/Pembiayaan', 'Akad Kredit/Pembiayaan', 'Frekuensi Perpanjangan Kredit/Pembiayaan',
    'No Akad Awal', 'Tanggal Akad Awal', 'No Akad Akhir', 'Tanggal Akad Akhir', 'Tanggal Awal Kredit', 'Tanggal Mulai', 'Tanggal Jatuh Tempo',
    'Kategori Debitur', 'Jenis Penggunaan', 'Sektor Ekonomi', 'Kredit Program Pemerintah', 'Kab/Kota Lokasi Proyek', 'Valuta', 'Suku Bunga/Imbalan',
    'Jenis Suku Bunga/Imbalan', 'Keterangan', 'Kualitas', 'Jumlah Hari Tunggakan', 'Nilai Proyek', 'Plafon Awal', 'Plafon',
    'Realisasi/Pencairan Bulan Berjalan', 'Nilai dalam Mata Uang Asal', 'Sebab Macet', 'Tanggal Macet', 'Tunggakan Pokok', 'Tunggakan Bunga',
    'Frekuensi Tunggakan', 'Denda', 'Frekuensi Restrukturisasi', 'Tanggal Restrukturisasi Awal', 'Tanggal Restrukturisasi Akhir', 'Cara Restrukturisasi',
    'Kondisi', 'Tanggal Kondisi', 'Nominal', 'Tanggal Terbit', 'Tanggal Wan Prestasi', 'Tujuan',
    // agunan
    'Nomor Agunan', 'Peringkat Agunan', 'Jenis Pengikatan', 'Lembaga Pemeringkat', 'Tanggal Pengikatan', 'Bukti Kepemilikan', 'Nama Pemilik Agunan',
    'Nilai Agunan (NJOP) / Nilai Wajar', 'Nilai Agunan (NJOP)', 'Alamat Agunan', 'Nilai Agunan Penilai Independen', 'Kab/Kota Lokasi Agunan', 'Nama Penilai Independen',
    'Tanggal Penilaian Pelapor', 'Asuransi', 'Tgl Penilaian Penilai Independen', 'Tanggal Penilaian Penilai Independen',
    // penjamin
    'Golongan', 'Alamat',
  ];
  const HEADERS = {
    fasilitas: ['Pelapor', 'Cabang', 'Baki Debet', 'Tanggal Update'],
    agunan: ['Jenis Agunan', 'Nilai Agunan', 'Paripasu', 'Tanggal Update'],
    penjamin: ['Nama Penjamin', 'Nomor Identitas Penjamin', 'Tanggal Update'],
    pokok1: ['Nama Sesuai Identitas', 'Nama Badan Usaha', 'Nama Debitur', 'Identitas', 'Jenis Kelamin / NPWP', 'NPWP', 'Tempat / Tgl Lahir', 'Bentuk Badan Usaha', 'Tempat Pendirian', 'No / Tgl Akta Pendirian', 'Pelapor / Tgl Update'],
    pokok2: ['Alamat', 'Kelurahan', 'Kecamatan', 'Kabupaten / Kota', 'Kode Pos', 'Negara'],
    pokok3: ['Pekerjaan', 'Tempat Bekerja', 'Bidang Usaha', 'Status Gelar Debitur'],
  };
  const SECTIONS = [
    [/^kredit\s*\/\s*pembiayaan$/i, 'Kredit/Pembiayaan'], [/^surat\s+berharga$/i, 'Surat Berharga'], [/^irrevocable\s+l\s*\/\s*c$/i, 'Irrevocable L/C'],
    [/^garansi\s+yang\s+diberikan$/i, 'Garansi yang Diberikan'], [/^fasilitas\s+lain(nya)?$/i, 'Fasilitas Lain'],
  ];
  const MONTH_ABBR = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MEI: 5, JUN: 6, JUL: 7, AGU: 8, AGT: 8, SEP: 9, OKT: 10, NOV: 11, DES: 12 };

  const reCache = {};
  function labelRe(label) {
    if (reCache[label]) return reCache[label];
    const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const body = label.trim().split(/\s*\/\s*/).map((part) => part.split(/\s+/).map(esc).join('\\s+')).join('\\s*/\\s*');
    reCache[label] = new RegExp('(?:^|\\s)(' + body + ')(?=\\s|$|:)', 'gi');
    return reCache[label];
  }
  /** Cari label dalam satu baris → [{label, start, end}] tanpa tumpang tindih (yang terpanjang menang). */
  function findLabels(text, labels) {
    const found = [];
    for (const l of labels) {
      const re = labelRe(l);
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        const start = m.index + m[0].length - m[1].length;
        found.push({ label: l, start, end: start + m[1].length });
      }
    }
    found.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
    const out = [];
    for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
    return out;
  }
  function kvFromLine(text) {
    const ls = findLabels(text, KV);
    const out = {};
    ls.forEach((l, i) => {
      const v = text.slice(l.end, i + 1 < ls.length ? ls[i + 1].start : text.length).replace(/^\s*:\s*/, '').trim();
      if (out[l.label] == null || (!out[l.label] && v)) out[l.label] = v;
    });
    return { labels: ls, kv: out };
  }

  /* Posisi x tiap karakter → token, untuk memetakan baris nilai ke kolom header. */
  function charX(line) {
    const xs = [];
    line.tokens.forEach((t, i) => {
      if (i) xs.push(null);
      for (let k = 0; k < t.t.length; k++) xs.push(t.x0 != null ? t.x0 + (k / Math.max(1, t.t.length)) * ((t.x1 || t.x0) - t.x0) : null);
    });
    return xs;
  }
  function headerCols(line, labels) {
    const text = line.text;
    const ls = findLabels(text, labels);
    if (ls.length < 2) return null;
    // baris header: hampir tidak ada teks selain label
    const rest = ls.reduce((s, l, i) => s + text.slice(l.end, i + 1 < ls.length ? ls[i + 1].start : text.length).replace(/[\s:|/]+/g, '').replace(/^\d{1,2}$/, '').length, 0);
    if (rest > 6) return null;
    const xs = charX(line);
    return ls.map((l) => ({ label: l.label, x: xs[l.start] }));
  }
  function valuesByCols(cols, lines) {
    const out = {};
    cols.forEach((c) => { out[c.label] = ''; });
    const haveX = cols.every((c) => c.x != null);
    for (const ln of lines) {
      if (haveX && ln.tokens.every((t) => t.x0 != null)) {
        ln.tokens.forEach((t) => {
          let best = cols[0];
          for (const c of cols) if (c.x <= t.x0 + 4) best = c;
          out[best.label] = (out[best.label] + ' ' + t.t).trim();
        });
      } else {
        // tanpa posisi: bagi rata berurutan
        const parts = ln.text.split(/\s{2,}|\s\|\s/);
        parts.forEach((p, i) => { const c = cols[Math.min(i, cols.length - 1)]; out[c.label] = (out[c.label] + ' ' + p).trim(); });
      }
    }
    return out;
  }

  const money = (s) => { if (!s) return null; const m = String(s).match(/-?\(?[\d.,]*\d\)?/); if (!m) return null; const p = parseAmount(m[0].replace(/[()]/g, '')); return p ? p.value : null; };
  const kolOf = (s) => { const m = String(s || '').match(/\b([1-5])\b/); return m ? +m[1] : null; };
  const intOf = (s) => { const m = String(s || '').match(/-?\d+/); return m ? +m[0] : null; };
  const pct = (s) => { const m = String(s || '').replace(',', '.').match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
  const dateOf = (s) => (s ? parseDate(String(s).trim()) : null);

  /* ---------------------------- Riwayat kualitas 24 bulan ---------------------------- */
  const RE_MONTH = /^(Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Agt|Sep|Okt|Nov|Des)$/i;
  function monthRow(line) {
    const cells = [];
    line.tokens.forEach((t, i) => {
      if (RE_MONTH.test(t.t)) {
        const yTok = line.tokens[i + 1];
        const y = yTok && /^\d{2,4}$/.test(yTok.t) ? yTok.t : '';
        cells.push({ m: MONTH_ABBR[t.t.toUpperCase()], yRaw: y, x: t.x0 });
      }
    });
    return cells.length >= 6 ? cells : null;
  }
  function fillYears(cells) {
    let base = cells.find((c) => c.yRaw.length === 4);
    if (!base) return;
    const bi = cells.indexOf(base);
    cells.forEach((c, i) => {
      const off = i - bi;
      const total = base.m - 1 + off;
      c.y = +base.yRaw + Math.floor(total / 12);
      c.m = ((total % 12) + 12) % 12 + 1;
    });
  }

  /* ---------------------------- Parser utama ---------------------------- */
  function parseIdeb(lines) {
    lines = lines.filter((l) => l.text && l.text.trim());
    const full = lines.map((l) => l.text).join('\n');
    const info = {};
    let m;
    if ((m = full.match(/(\d+\s*\/\s*IDEB\s*\/\s*[A-Z]+\s*\/\s*\d{4})/i))) info.nomorLaporan = m[1].replace(/\s+/g, '');
    const idxPos = full.search(/Posisi\s+Data\s+Terakhir/i);
    if (idxPos >= 0) { const d = full.slice(idxPos, idxPos + 260).match(/(\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{4}|\d{2}\/\d{4})/); if (d) info.posisiData = d[1]; }
    const idxReq = full.search(/Tanggal\s+Permintaan/i);
    if (idxReq >= 0) { const d = full.slice(idxReq, idxReq + 200).match(/(\d{1,2}\s+[A-Za-z]+\s+\d{4}(?:\s+\d{2}:\d{2}(?::\d{2})?)?)/); if (d) info.tanggalPermintaan = d[1]; }

    const pokok = [];
    const facilities = [];
    const ringkasan = {};
    let section = 'Kredit/Pembiayaan', cur = null, sub = null, curAg = null, curPj = null;
    const warnings = [];

    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const t = ln.text.trim();
      const sec = SECTIONS.find(([re]) => re.test(t));
      if (sec) { section = sec[1]; sub = null; continue; }
      if (/^agunan$/i.test(t) || /^agunan\s+agunan$/i.test(t)) { sub = 'agunan'; continue; }
      if (/^penjamin$/i.test(t) || /^penjamin\s+penjamin$/i.test(t)) { sub = 'penjamin'; continue; }

      // Ringkasan fasilitas
      if (/^Plafon\s+Efektif\b/i.test(t) || /^Baki\s+Debet\b/i.test(t)) {
        const nums = (t.match(/-?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})|\b0\b/g) || []).map((x) => money(x));
        const key = /^Plafon/i.test(t) ? 'plafonEfektif' : 'bakiDebet';
        if (nums.length >= 2 && !cur) { ringkasan[key] = { kredit: nums[0], total: nums[Math.min(4, nums.length - 1)], semua: nums }; }
        const kt = t.match(/\b([1-5])\s*\/\s*([A-Za-z]+\s+\d{4})/);
        if (kt) ringkasan.kualitasTerburuk = kt[1] + ' / ' + kt[2];
        if (!cur) continue;
      }
      if (/Jumlah\s+Kreditur/i.test(t)) {
        const g = (re) => { const x = t.match(re); return x ? +x[1] : 0; };
        ringkasan.kreditur = { bankUmum: g(/Bank\s+Umum\s+(\d+)/i), bpr: g(/BPR\s*\/?\s*BPRS\s+(\d+)/i), lembagaPembiayaan: g(/Lembaga\s+Pembiayaan\s+(\d+)/i), lainnya: g(/Lainnya\s+(\d+)/i) };
        continue;
      }

      // Header baris: data pokok
      let pokokDone = false;
      for (const key of ['pokok1', 'pokok2', 'pokok3']) {
        const cols = !cur ? headerCols(ln, HEADERS[key]) : null;
        if (!cols) continue;
        pokokDone = true;
        const vals = [];
        for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
          if (Object.values(HEADERS).some((hs) => headerCols(lines[j], hs)) || findLabels(lines[j].text, KV).length) break;
          vals.push(lines[j]);
        }
        const v = valuesByCols(cols, vals);
        if (key === 'pokok1') pokok.push(v); else if (pokok.length) Object.assign(pokok[pokok.length - 1], v);
        i += vals.length;
        break;
      }
      if (pokokDone) continue;

      // Header fasilitas
      const fcols = headerCols(ln, HEADERS.fasilitas);
      if (fcols && fcols.some((c) => c.label === 'Pelapor')) {
        const vals = [];
        for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
          if (monthRow(lines[j]) || findLabels(lines[j].text, KV).length || headerCols(lines[j], HEADERS.fasilitas)) break;
          vals.push(lines[j]);
          if (/Rp|\d{1,3}(\.\d{3})+/.test(lines[j].text)) break;
        }
        const v = valuesByCols(fcols, vals);
        cur = { jenisFasilitas: section, pelapor: v['Pelapor'] || '', cabang: v['Cabang'] || '', bakiDebet: money(v['Baki Debet']), tglUpdate: v['Tanggal Update'] || '', kv: {}, riwayat: [], agunan: [], penjamin: [] };
        facilities.push(cur);
        sub = null; curAg = null; curPj = null;
        i += vals.length;
        continue;
      }
      if (!cur) continue;

      // Header agunan / penjamin
      const acols = headerCols(ln, HEADERS.agunan);
      if (acols && acols.some((c) => c.label === 'Jenis Agunan')) {
        const vals = [];
        for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
          if (findLabels(lines[j].text, KV).length || headerCols(lines[j], HEADERS.agunan)) break;
          vals.push(lines[j]);
          if (/Rp|\d{1,3}(\.\d{3})+/.test(lines[j].text)) break;
        }
        const v = valuesByCols(acols, vals);
        curAg = { jenis: v['Jenis Agunan'] || '', nilai: money(v['Nilai Agunan']), paripasu: v['Paripasu'] || '', tglUpdate: v['Tanggal Update'] || '', kv: {} };
        cur.agunan.push(curAg);
        sub = 'agunan';
        i += vals.length;
        continue;
      }
      const pcols = headerCols(ln, HEADERS.penjamin);
      if (pcols && pcols.some((c) => c.label === 'Nama Penjamin')) {
        const vals = [];
        for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
          if (findLabels(lines[j].text, KV).length || headerCols(lines[j], HEADERS.penjamin)) break;
          vals.push(lines[j]);
        }
        const v = valuesByCols(pcols, vals);
        curPj = { nama: v['Nama Penjamin'] || '', identitas: v['Nomor Identitas Penjamin'] || '', tglUpdate: v['Tanggal Update'] || '', kv: {} };
        cur.penjamin.push(curPj);
        sub = 'penjamin';
        i += vals.length;
        continue;
      }

      // Riwayat kualitas
      const mr = monthRow(ln);
      if (mr) {
        fillYears(mr);
        const cells = mr.map((c) => ({ ...c, nums: [] }));
        for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
          const L2 = lines[j];
          if (monthRow(L2) || findLabels(L2.text, KV).length) break;
          const numToks = L2.tokens.filter((tk) => /^\d{1,4}$/.test(tk.t));
          if (!numToks.length || numToks.length < L2.tokens.length * 0.5) continue;
          numToks.forEach((tk) => {
            let best = null;
            for (const c of cells) if (c.x != null && tk.x0 != null && c.x <= tk.x0 + 4) best = c;
            if (best) best.nums.push(+tk.t);
          });
          i = j;
          break;
        }
        cells.forEach((c) => { if (c.y) cur.riwayat.push({ y: c.y, m: c.m, kol: c.nums.length ? c.nums[0] : null, hari: c.nums.length > 1 ? c.nums[1] : null }); });
        continue;
      }

      // Pasangan label–nilai (judul grid riwayat kualitas dilewati)
      if (/^Kualitas\s*\/\s*Jumlah\s+Hari/i.test(t)) continue;
      const { labels, kv } = kvFromLine(t);
      if (!labels.length) continue;
      const target = sub === 'agunan' && curAg ? curAg.kv : sub === 'penjamin' && curPj ? curPj.kv : cur.kv;
      Object.entries(kv).forEach(([k, v]) => {
        // label agunan/penjamin yang muncul di bagian fasilitas tetap masuk ke objek yang benar
        if (target[k] == null || (!target[k] && v)) target[k] = v;
      });
    }

    // Normalisasi fasilitas
    const posisi = info.posisiData ? parseDate('01 ' + info.posisiData.replace(/^\d{1,2}\s+/, '')) || dateOf(info.posisiData) : null;
    facilities.forEach((f, idx) => {
      const k = f.kv;
      f.no = idx + 1;
      f.noRekening = k['No Rekening'] || '';
      f.sifat = k['Sifat Kredit/Pembiayaan'] || '';
      f.jenisKredit = k['Jenis Kredit/Pembiayaan'] || '';
      f.akad = k['Akad Kredit/Pembiayaan'] || '';
      f.jenisPenggunaan = k['Jenis Penggunaan'] || '';
      f.sektor = k['Sektor Ekonomi'] || '';
      f.kategori = k['Kategori Debitur'] || '';
      f.plafonAwal = money(k['Plafon Awal']);
      f.plafon = money(k['Plafon']) != null ? money(k['Plafon']) : money(k['Nominal']);
      f.sukuBunga = pct(k['Suku Bunga/Imbalan']);
      f.jenisBunga = k['Jenis Suku Bunga/Imbalan'] || '';
      f.tglAkadAwal = dateOf(k['Tanggal Akad Awal']);
      f.tglMulai = dateOf(k['Tanggal Mulai']) || dateOf(k['Tanggal Awal Kredit']) || dateOf(k['Tanggal Terbit']);
      f.tglJatuhTempo = dateOf(k['Tanggal Jatuh Tempo']);
      f.kualitasText = k['Kualitas'] || '';
      f.kol = kolOf(k['Kualitas']);
      f.hariTunggakan = intOf(k['Jumlah Hari Tunggakan']);
      f.tunggakanPokok = money(k['Tunggakan Pokok']);
      f.tunggakanBunga = money(k['Tunggakan Bunga']);
      f.denda = money(k['Denda']);
      f.frekTunggakan = intOf(k['Frekuensi Tunggakan']);
      f.frekRestruk = intOf(k['Frekuensi Restrukturisasi']);
      f.tglRestrukAkhir = dateOf(k['Tanggal Restrukturisasi Akhir']);
      f.caraRestruk = k['Cara Restrukturisasi'] || '';
      f.kondisi = k['Kondisi'] || '';
      f.tglKondisi = dateOf(k['Tanggal Kondisi']);
      f.tglMacet = dateOf(k['Tanggal Macet']);
      f.sebabMacet = k['Sebab Macet'] || '';
      f.riwayat.sort((a, b) => (a.y - b.y) || (a.m - b.m));
      const withKol = f.riwayat.filter((r) => r.kol != null);
      const last12 = withKol.slice(-12);
      f.kolMax12 = last12.length ? Math.max(...last12.map((r) => r.kol)) : null;
      f.kolMax24 = withKol.length ? Math.max(...withKol.map((r) => r.kol)) : null;
      f.bulanKol2 = withKol.filter((r) => r.kol >= 2).length;
      f.hariMax24 = withKol.length ? Math.max(...withKol.map((r) => r.hari || 0)) : null;
      f.aktif = !/lunas|tutup|hapus\s*buku|dihapusbukukan|write/i.test(f.kondisi);
      const ref = posisi || todayISO();
      f.sisaBulan = f.tglJatuhTempo ? Math.max(0, Math.round(daysBetween(ref, f.tglJatuhTempo) / 30.4)) : null;
      if (f.bakiDebet && f.sukuBunga != null) {
        const r = f.sukuBunga / 100 / 12;
        f.estBunga = f.bakiDebet * r;
        // KMK (modal kerja) umumnya revolving: kewajiban bulanan = bunga. Lainnya: anuitas sisa tenor.
        f.estMetode = /modal\s*kerja/i.test(f.jenisPenggunaan + ' ' + f.jenisKredit) ? 'bunga (KMK)' : 'anuitas';
        if (f.estMetode === 'anuitas') f.estAngsuran = f.sisaBulan > 0 ? (r > 0 ? (f.bakiDebet * r) / (1 - Math.pow(1 + r, -f.sisaBulan)) : f.bakiDebet / f.sisaBulan) : null;
        else f.estAngsuran = f.estBunga;
      }
      f.agunan.forEach((a) => {
        const q = a.kv;
        Object.assign(a, {
          nomor: q['Nomor Agunan'] || '', jenisPengikatan: q['Jenis Pengikatan'] || '', tglPengikatan: dateOf(q['Tanggal Pengikatan']), bukti: q['Bukti Kepemilikan'] || '',
          pemilik: q['Nama Pemilik Agunan'] || '', alamat: q['Alamat Agunan'] || '', kota: q['Kab/Kota Lokasi Agunan'] || '',
          nilaiNjop: money(q['Nilai Agunan (NJOP) / Nilai Wajar'] || q['Nilai Agunan (NJOP)']), nilaiIndependen: money(q['Nilai Agunan Penilai Independen']),
          penilai: q['Nama Penilai Independen'] || '', tglPenilaian: dateOf(q['Tanggal Penilaian Pelapor']), asuransi: q['Asuransi'] || '',
        });
      });
      f.penjamin.forEach((p) => Object.assign(p, { golongan: p.kv['Golongan'] || '', alamat: p.kv['Alamat'] || '', keterangan: p.kv['Keterangan'] || '' }));
      if (f.bakiDebet == null) warnings.push(`Fasilitas ${f.no} (${f.pelapor}): baki debet tidak terbaca`);
      if (f.kol == null) warnings.push(`Fasilitas ${f.no} (${f.pelapor}): kualitas tidak terbaca`);
    });
    if (!facilities.length) warnings.push('Tidak ada fasilitas yang dikenali. Bila iDeb menyatakan "tidak ada fasilitas", abaikan pesan ini.');
    const p0 = pokok[0] || {};
    info.nama = (p0['Nama Sesuai Identitas'] || p0['Nama Badan Usaha'] || p0['Nama Debitur'] || '').trim();
    info.identitas = (p0['Identitas'] || p0['NPWP'] || '').trim();
    return { info, pokok, ringkasan, facilities, warnings };
  }

  function summarize(r) {
    const F = r.facilities;
    const aktif = F.filter((f) => f.aktif);
    const sum = (arr, k) => arr.reduce((s, f) => s + (f[k] || 0), 0);
    const maxOf = (arr, k) => { const v = arr.map((f) => f[k]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
    const flags = [];
    const kolNow = maxOf(aktif, 'kol');
    if (kolNow >= 2) flags.push(`Kolektibilitas saat ini terburuk ${kolNow}`);
    if (maxOf(F, 'kolMax12') >= 2) flags.push(`Pernah kol ${maxOf(F, 'kolMax12')} dalam 12 bulan terakhir`);
    if (sum(aktif, 'tunggakanPokok') + sum(aktif, 'tunggakanBunga') > 0) flags.push('Ada tunggakan pokok/bunga');
    if (F.some((f) => f.frekRestruk > 0 || (/direstrukturisasi/i.test(f.sifat) && !/selain/i.test(f.sifat)))) flags.push('Ada fasilitas restrukturisasi');
    const jt = aktif.filter((f) => f.sisaBulan != null && f.sisaBulan <= 6);
    if (jt.length) flags.push(`${jt.length} fasilitas jatuh tempo ≤ 6 bulan`);
    return {
      jumlah: F.length, aktif: aktif.length, kreditur: new Set(aktif.map((f) => f.pelapor)).size,
      plafon: sum(aktif, 'plafon'), baki: sum(aktif, 'bakiDebet'), tunggakan: sum(aktif, 'tunggakanPokok') + sum(aktif, 'tunggakanBunga'),
      kolNow, kol12: maxOf(F, 'kolMax12'), kol24: maxOf(F, 'kolMax24'), estAngsuran: sum(aktif, 'estAngsuran'), estBunga: sum(aktif, 'estBunga'), flags,
    };
  }

  /* ---------------------------- UI ---------------------------- */
  const S = { reports: [] };

  async function handleFiles(files) {
    const prog = $('#sl-progress');
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi];
      const tag = `(${fi + 1}/${files.length}) ${f.name}`;
      try {
        if (!/\.pdf$/i.test(f.name)) { toast('Rekap SLIK membutuhkan file iDeb PDF: ' + f.name); continue; }
        const { pages, pdf } = await App.text.pdfToLines(await readFileAs(f, 'array'), (p, t) => setProgress(prog, p * 0.5, tag + ' — ' + t));
        let lines = [];
        for (let i = 0; i < pages.length; i++) {
          if (pages[i].charCount >= 60) { lines = lines.concat(pages[i].lines); continue; }
          setProgress(prog, 0.5 + (i / pages.length) * 0.5, `${tag} — OCR halaman ${i + 1}/${pages.length}`);
          const r = await App.text.ocrImage(await App.text.renderPdfPage(pdf, i + 1, 2.5), (m) => setProgress(prog, 0.5 + ((i + (m.progress || 0)) / pages.length) * 0.5, `${tag} — OCR ${i + 1}/${pages.length}`));
          lines = lines.concat(r.lines.map((l) => ({ ...l, page: i + 1 })));
        }
        const rep = parseIdeb(lines);
        rep.file = f.name;
        rep.sum = summarize(rep);
        S.reports.push(rep);
      } catch (e) {
        console.error(e);
        toast('Gagal membaca ' + f.name + ': ' + (e.message || e), 5000);
      }
    }
    setProgress(prog, null);
    render();
  }

  const kolPill = (k) => (k == null ? el('span', { class: 'muted', text: '-' }) : el('span', { class: 'pill ' + (k >= 3 ? 'bad' : k === 2 ? 'warn' : 'ok'), text: `${k >= 2 ? '⚠' : '✓'} Kol ${k}` }));

  function render() {
    const wrap = $('#sl-result');
    wrap.innerHTML = '';
    if (!S.reports.length) { wrap.appendChild(el('p', { class: 'muted', text: 'Belum ada iDeb yang dibaca.' })); return; }
    const tb = el('table', { class: 't' });
    tb.appendChild(el('thead', {}, el('tr', {}, ['File / debitur', 'Posisi data', 'Fasilitas aktif', 'Kreditur', 'Total plafon', 'Total baki debet', 'Tunggakan', 'Kol saat ini', 'Kol terburuk 12/24 bln', 'Est. kewajiban/bln', 'Catatan', ''].map((h) => el('th', { text: h })))));
    tb.appendChild(el('tbody', {}, S.reports.map((r, i) => el('tr', {},
      el('td', {}, el('div', { style: { fontWeight: 600 }, text: r.info.nama || '(nama tidak terbaca)' }), el('div', { class: 'small muted', text: r.file + (r.info.nomorLaporan ? ' · ' + r.info.nomorLaporan : '') })),
      el('td', { class: 'small', text: r.info.posisiData || '-' }),
      el('td', { class: 'num', text: `${r.sum.aktif}/${r.sum.jumlah}` }), el('td', { class: 'num', text: r.sum.kreditur }),
      el('td', { class: 'num', text: fmt(r.sum.plafon) }), el('td', { class: 'num', text: fmt(r.sum.baki) }), el('td', { class: 'num', text: fmt(r.sum.tunggakan) }),
      el('td', {}, kolPill(r.sum.kolNow)), el('td', { class: 'nowrap' }, kolPill(r.sum.kol12), ' ', kolPill(r.sum.kol24)),
      el('td', { class: 'num', text: r.sum.estAngsuran ? fmt(r.sum.estAngsuran) : '-' }),
      el('td', { class: 'small' }, (r.sum.flags.length ? r.sum.flags.join('; ') : 'Tidak ada catatan') + (r.warnings.length ? ' · ⚠ ' + r.warnings.join('; ') : '')),
      el('td', {}, el('button', { class: 'btn ghost sm', onclick: () => { S.reports.splice(i, 1); render(); } }, '✕'))))));
    wrap.appendChild(el('h4', { text: 'Ringkasan per iDeb' }));
    wrap.appendChild(el('div', { class: 'table-wrap', style: { maxHeight: 'none' } }, tb));

    const ft = el('table', { class: 't' });
    ft.appendChild(el('thead', {}, el('tr', {}, ['Debitur', 'Pelapor', 'Jenis', 'Penggunaan', 'Plafon', 'Baki debet', 'Bunga', 'Jatuh tempo', 'Kualitas', 'Hari tgk', 'Riwayat 24 bln', 'Kondisi'].map((h) => el('th', { text: h })))));
    const body = el('tbody');
    S.reports.forEach((r) => r.facilities.forEach((f) => {
      body.appendChild(el('tr', {},
        el('td', { class: 'small', text: r.info.nama || r.file }), el('td', {}, el('div', { text: f.pelapor }), el('div', { class: 'small muted', text: f.noRekening })),
        el('td', { class: 'small', text: [f.jenisFasilitas, f.jenisKredit].filter(Boolean).join(' · ') }), el('td', { class: 'small', text: f.jenisPenggunaan }),
        el('td', { class: 'num', text: fmt(f.plafon) }), el('td', { class: 'num', text: fmt(f.bakiDebet) }),
        el('td', { class: 'num', text: f.sukuBunga != null ? fmt(f.sukuBunga, 2) + '%' : '-' }), el('td', { class: 'nowrap', text: fmtDate(f.tglJatuhTempo) }),
        el('td', {}, kolPill(f.kol)), el('td', { class: 'num', text: f.hariTunggakan != null ? f.hariTunggakan : '-' }),
        el('td', { class: 'small nowrap', style: { fontFamily: 'Consolas, monospace' }, text: f.riwayat.length ? f.riwayat.map((x) => (x.kol == null ? '·' : x.kol)).join('') : '-' }),
        el('td', { class: 'small', text: f.kondisi })));
    }));
    ft.appendChild(body);
    wrap.appendChild(el('h4', { style: { marginTop: '14px' }, text: 'Rincian fasilitas' }));
    wrap.appendChild(el('div', { class: 'table-wrap' }, ft));
    wrap.appendChild(el('p', { class: 'small muted', style: { marginTop: '6px' }, text: 'Riwayat 24 bulan: satu angka = kolektibilitas per bulan (terlama → terbaru), "·" = tidak ada data. Estimasi kewajiban/bulan: fasilitas modal kerja dihitung bunganya saja (umumnya revolving), fasilitas lain memakai anuitas dari baki debet, suku bunga, dan sisa tenor. Hanya perkiraan; cek jadwal angsuran sebenarnya.' }));
  }

  function exportExcel() {
    if (!S.reports.length) { toast('Belum ada iDeb'); return; }
    const R = S.reports;
    const ringkas = [['File', 'Nama debitur', 'Identitas', 'Nomor laporan', 'Posisi data', 'Tanggal permintaan', 'Fasilitas (aktif/total)', 'Jumlah kreditur', 'Total plafon (aktif)', 'Total baki debet (aktif)',
      'Total tunggakan pokok+bunga', 'Kol saat ini (terburuk)', 'Kol terburuk 12 bln', 'Kol terburuk 24 bln', 'Estimasi kewajiban/bln', 'Estimasi bunga/bln', 'Kualitas terburuk (ringkasan iDeb)', 'Catatan']];
    R.forEach((r) => ringkas.push([r.file, r.info.nama, r.info.identitas, r.info.nomorLaporan || '', r.info.posisiData || '', r.info.tanggalPermintaan || '', `${r.sum.aktif}/${r.sum.jumlah}`, r.sum.kreditur,
      r.sum.plafon, r.sum.baki, r.sum.tunggakan, r.sum.kolNow, r.sum.kol12, r.sum.kol24, Math.round(r.sum.estAngsuran || 0), Math.round(r.sum.estBunga || 0), r.ringkasan.kualitasTerburuk || '',
      r.sum.flags.concat(r.warnings).join('; ')]));
    const fas = [['Nama debitur', 'No', 'Jenis fasilitas', 'Pelapor', 'Cabang', 'No rekening', 'Sifat', 'Jenis kredit/pembiayaan', 'Akad', 'Jenis penggunaan', 'Sektor ekonomi', 'Kategori debitur',
      'Plafon awal', 'Plafon', 'Baki debet', 'Suku bunga (%)', 'Jenis suku bunga', 'Tgl akad awal', 'Tgl mulai', 'Tgl jatuh tempo', 'Sisa tenor (bln)', 'Kualitas', 'Hari tunggakan',
      'Tunggakan pokok', 'Tunggakan bunga', 'Denda', 'Frek. tunggakan', 'Frek. restrukturisasi', 'Tgl restrukturisasi akhir', 'Cara restrukturisasi', 'Kondisi', 'Tgl kondisi',
      'Tgl macet', 'Sebab macet', 'Kol terburuk 12 bln', 'Kol terburuk 24 bln', 'Bulan kol ≥2 (24 bln)', 'Hari tunggakan maks 24 bln', 'Est. kewajiban/bln', 'Metode estimasi', 'Est. bunga/bln', 'Tgl update', 'File']];
    R.forEach((r) => r.facilities.forEach((f) => fas.push([r.info.nama, f.no, f.jenisFasilitas, f.pelapor, f.cabang, f.noRekening, f.sifat, f.jenisKredit, f.akad, f.jenisPenggunaan, f.sektor, f.kategori,
      f.plafonAwal, f.plafon, f.bakiDebet, f.sukuBunga, f.jenisBunga, fmtDate(f.tglAkadAwal), fmtDate(f.tglMulai), fmtDate(f.tglJatuhTempo), f.sisaBulan, f.kualitasText, f.hariTunggakan,
      f.tunggakanPokok, f.tunggakanBunga, f.denda, f.frekTunggakan, f.frekRestruk, fmtDate(f.tglRestrukAkhir), f.caraRestruk, f.kondisi, fmtDate(f.tglKondisi), fmtDate(f.tglMacet), f.sebabMacet,
      f.kolMax12, f.kolMax24, f.bulanKol2, f.hariMax24, f.estAngsuran ? Math.round(f.estAngsuran) : '', f.estMetode || '', f.estBunga ? Math.round(f.estBunga) : '', f.tglUpdate, r.file])));
    // Riwayat kolektibilitas: kolom bulan gabungan
    const months = new Set();
    R.forEach((r) => r.facilities.forEach((f) => f.riwayat.forEach((x) => months.add(`${x.y}-${String(x.m).padStart(2, '0')}`))));
    const ms = Array.from(months).sort();
    const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const riw = [['Nama debitur', 'Pelapor', 'No rekening', ...ms.map((k) => MN[+k.slice(5) - 1] + ' ' + k.slice(0, 4))]];
    R.forEach((r) => r.facilities.forEach((f) => {
      const map = new Map(f.riwayat.map((x) => [`${x.y}-${String(x.m).padStart(2, '0')}`, x]));
      riw.push([r.info.nama, f.pelapor, f.noRekening, ...ms.map((k) => { const x = map.get(k); return x && x.kol != null ? (x.hari ? `${x.kol} (${x.hari} hr)` : String(x.kol)) : ''; })]);
    }));
    const ag = [['Nama debitur', 'Pelapor', 'No rekening', 'Jenis agunan', 'Nilai agunan (pelapor)', 'Paripasu', 'Nomor agunan', 'Jenis pengikatan', 'Tgl pengikatan', 'Bukti kepemilikan',
      'Pemilik agunan', 'Alamat agunan', 'Kab/kota', 'Nilai NJOP/wajar', 'Nilai penilai independen', 'Nama penilai independen', 'Tgl penilaian pelapor', 'Asuransi', 'Tgl update']];
    R.forEach((r) => r.facilities.forEach((f) => f.agunan.forEach((a) => ag.push([r.info.nama, f.pelapor, f.noRekening, a.jenis, a.nilai, a.paripasu, a.nomor, a.jenisPengikatan, fmtDate(a.tglPengikatan),
      a.bukti, a.pemilik, a.alamat, a.kota, a.nilaiNjop, a.nilaiIndependen, a.penilai, fmtDate(a.tglPenilaian), a.asuransi, a.tglUpdate]))));
    const pj = [['Nama debitur', 'Pelapor', 'No rekening', 'Nama penjamin', 'Nomor identitas', 'Golongan', 'Alamat', 'Keterangan', 'Tgl update']];
    R.forEach((r) => r.facilities.forEach((f) => f.penjamin.forEach((p) => pj.push([r.info.nama, f.pelapor, f.noRekening, p.nama, p.identitas, p.golongan, p.alamat, p.keterangan, p.tglUpdate]))));
    const nama = R.length === 1 ? (R[0].info.nama || R[0].file) : R.length + ' debitur';
    exportXlsx('Rekap SLIK - ' + safeFileName(nama) + ' - ' + todayISO() + '.xlsx', [
      { name: 'Ringkasan', rows: ringkas, cols: [26, 30, 22, 22, 14, 20, 12, 10, 18, 18, 18, 10, 10, 10, 16, 16, 18, 60] },
      { name: 'Fasilitas', rows: fas, cols: [26, 5, 18, 30, 22, 18, 22, 26, 14, 16, 22, 22, 16, 16, 16, 8, 16, 12, 12, 12, 8, 18, 8, 14, 14, 12, 8, 8, 12, 16, 16, 12, 12, 16, 8, 8, 8, 8, 14, 14, 14, 24] },
      { name: 'Riwayat Kolektibilitas', rows: riw, cols: [26, 30, 18, ...ms.map(() => 9)] },
      { name: 'Agunan', rows: ag, cols: [26, 30, 18, 26, 16, 8, 16, 16, 12, 18, 24, 30, 16, 16, 16, 24, 12, 8, 14] },
      { name: 'Penjamin', rows: pj, cols: [26, 30, 18, 28, 20, 20, 30, 24, 14] },
    ]);
  }

  function sendToAnalysis() {
    if (!S.reports.length) { toast('Belum ada iDeb'); return; }
    const tot = S.reports.reduce((s, r) => s + (r.sum.estAngsuran || 0), 0);
    if (!tot) { toast('Estimasi angsuran tidak dapat dihitung (suku bunga/jatuh tempo tidak terbaca)'); return; }
    const d = App.modules.docgen.getData();
    d.keu = d.keu || { periode: ['', '', ''], bulan: [12, 12, 12] };
    d.keu.kewajiban_bank_tahunan = d.keu.kewajiban_bank_tahunan || ['', '', ''];
    d.keu.kewajiban_bank_tahunan[2] = Math.round(tot * 12);
    App.modules.docgen.save();
    toast(`Estimasi kewajiban bank existing ${fmtRp(tot * 12)}/tahun dikirim ke tab 6 (kolom periode terbaru)`, 4500);
  }

  function init() {
    setupDrop($('#sl-drop'), $('#sl-file'), handleFiles);
    $('#sl-export').addEventListener('click', exportExcel);
    $('#sl-to-analysis').addEventListener('click', sendToAnalysis);
    $('#sl-clear').addEventListener('click', () => { S.reports = []; render(); });
    render();
  }

  App.slik = { parseIdeb, summarize, findLabels, kvFromLine };
  App.modules.slik = { init, S };
})();
