"""
Membuat contoh iDeb FIKTIF (contoh/contoh-ideb-fiktif.pdf) yang meniru tata letak contoh resmi
"Informasi Debitur" SLIK OJK, untuk mencoba modul Rekap SLIK. Semua nama/nomor rekaan.

Jalankan: python3 tools/make-ideb-sample.py
"""
import os

from reportlab.lib.colors import HexColor, black
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "contoh", "contoh-ideb-fiktif.pdf")
RED = HexColor("#c8102e")
W, H = A4
c = canvas.Canvas(OUT, pagesize=A4)
y = H - 40


def need(h):
    global y
    if y - h < 50:
        c.setFont("Helvetica", 6.5)
        c.drawString(40, 30, "Nomor Laporan 990001/IDEB/OJK/2026 | CONTOH FIKTIF | Halaman")
        c.showPage()
        y = H - 40


def header_row(labels, values_rows, xs):
    """Label merah kecil, nilai di baris bawahnya (bisa 2 baris)."""
    global y
    need(12 + 10 * len(values_rows))
    c.setFillColor(RED)
    c.setFont("Helvetica", 6.5)
    for lab, x in zip(labels, xs):
        c.drawString(x, y, lab)
    y -= 10
    c.setFillColor(black)
    c.setFont("Helvetica", 7.5)
    for row in values_rows:
        for v, x in zip(row, xs):
            c.drawString(x, y, v)
        y -= 10
    y -= 4


def kv(left, right=None):
    global y
    need(11)
    c.setFont("Helvetica", 7.5)
    if left:
        c.drawString(40, y, left[0])
        c.drawString(165, y, left[1])
    if right:
        c.drawString(335, y, right[0])
        c.drawString(458, y, right[1])
    y -= 11


def title(t, size=10):
    global y
    need(22)
    y -= 4
    c.setFillColor(RED)
    c.setFont("Helvetica-Bold", size)
    c.drawString(40, y, t)
    c.setFillColor(black)
    y -= 14


MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]


def history(start_y, start_m, kols):
    """24 bulan dalam 2 baris x 12 sel; kols = list (kol, hari) atau None."""
    global y
    m, yy = start_m, start_y
    for row in range(2):
        need(26)
        c.setFont("Helvetica", 6.5)
        if row == 0:
            c.drawString(40, y, "Kualitas / Jumlah Hari Tunggakan")
        xs = [150 + i * 36 for i in range(12)]
        for i, x in enumerate(xs):
            c.drawString(x, y, f"{MON[m - 1]} {yy}")
            m += 1
            if m > 12:
                m, yy = 1, yy + 1
        y -= 10
        c.setFont("Helvetica", 7)
        for i, x in enumerate(xs):
            k = kols[row * 12 + i]
            if k:
                c.drawString(x + 2, y, str(k[0]))
                c.drawString(x + 14, y, str(k[1]))
        y -= 14


c.setFont("Helvetica-Bold", 14)
c.drawString(40, y, "Informasi Debitur")
c.setFont("Helvetica", 8)
c.drawString(40, y - 12, "Sistem Layanan Informasi Keuangan — CONTOH FIKTIF untuk uji aplikasi (bukan data nyata)")
y -= 34
header_row(["Nama", "No. Identitas", "Kode Ref. Pengguna"], [["BUDI CONTOH", "7371000000000001", "DPLK/2026/11/20/000000"]], [40, 200, 360])
kv(("Nomor Laporan", "990001/IDEB/OJK/2026"), ("Posisi Data Terakhir", "Oktober 2026"))
kv(("Tanggal Permintaan", "20 November 2026 09:15:00"), None)

title("Data Pokok Debitur")
X1 = [40, 150, 230, 330, 440]
header_row(["Nama Sesuai Identitas", "Identitas", "Jenis Kelamin / NPWP", "Tempat / Tgl Lahir", "Pelapor / Tgl Update"],
           [["BUDI CONTOH", "NIK /", "LAKI-LAKI /", "MAKASSAR /", "BANK CONTOH SATU /"], ["", "7371000000000001", "00.000.000.0-000.000", "12 Januari 1980", "04 November 2026"]], X1)
header_row(["Alamat", "Kelurahan", "Kecamatan", "Kabupaten / Kota", "Kode Pos", "Negara"],
           [["Jl. Contoh No. 1", "Contoh", "Panakkukang", "Makassar", "90231", "Indonesia"]], [40, 170, 250, 330, 420, 480])
header_row(["Pekerjaan", "Tempat Bekerja", "Bidang Usaha", "Status Gelar Debitur"],
           [["Wiraswasta", "CV Contoh Sejahtera", "Perdagangan Eceran", "S-1"]], [40, 170, 330, 480])

title("Ringkasan Fasilitas")
c.setFont("Helvetica", 6.5)
c.setFillColor(RED)
for lab, x in zip(["Fasilitas", "Kredit/Pembiayaan (IDR)", "Irrevocable L/C (IDR)", "Garansi (IDR)", "Fasilitas Lain (IDR)", "Total (IDR)", "Kualitas Terburuk / Bulan Data"],
                  [40, 110, 200, 280, 350, 420, 490]):
    c.drawString(x, y, lab)
c.setFillColor(black)
y -= 11
c.setFont("Helvetica", 7.5)
for row in (["Plafon Efektif", "750.000.000,00", "0,00", "0,00", "0,00", "750.000.000,00", "2 / Maret 2026"],
            ["Baki Debet", "540.000.000,00", "0,00", "0,00", "0,00", "540.000.000,00", ""]):
    for v, x in zip(row, [40, 110, 200, 280, 350, 420, 490]):
        c.drawString(x, y, v)
    y -= 11
c.drawString(40, y, "Jumlah Kreditur  Bank Umum 2  BPR / BPRS 0  Lembaga Pembiayaan 1  Lainnya 0")
y -= 16


def facility(pelapor, cabang, baki, upd, kvs, hist, agunan=None, penjamin=None):
    title("Kredit / Pembiayaan", 9)
    header_row(["Pelapor", "Cabang", "Baki Debet", "Tanggal Update"], [[pelapor, cabang, baki, upd]], [40, 220, 360, 460])
    history(2024, 11, hist)
    for left, right in kvs:
        kv(left, right)
    if agunan:
        title("Agunan", 9)
        header_row(["Jenis Agunan", "Nilai Agunan", "Paripasu", "Tanggal Update"], [agunan[0]], [40, 220, 360, 460])
        for left, right in agunan[1]:
            kv(left, right)
    if penjamin:
        title("Penjamin", 9)
        header_row(["Nama Penjamin", "Nomor Identitas Penjamin", "Tanggal Update"], [penjamin[0]], [40, 220, 460])
        for left, right in penjamin[1]:
            kv(left, right)


h1 = [(1, 0)] * 24
h1[16] = (2, 35)  # Maret 2026
h1[17] = (1, 5)
facility("110001 - BANK CONTOH SATU", "KC MAKASSAR", "Rp 420.000.000,00", "04 November 2026", [
    (("No Rekening", "KMK-0001-2024"), ("Kualitas", "1 - Lancar")),
    (("Sifat Kredit/Pembiayaan", "Kredit/Pembiayaan Selain yang Direstrukturisasi"), ("Jumlah Hari Tunggakan", "0")),
    (("Jenis Kredit/Pembiayaan", "Kredit atau Pembiayaan untuk Modal Kerja"), ("Nilai Proyek", "")),
    (("Akad Kredit/Pembiayaan", "Konvensional"), ("Plafon Awal", "Rp 500.000.000,00")),
    (("Frekuensi Perpanjangan Kredit/Pembiayaan", "1"), ("Plafon", "Rp 500.000.000,00")),
    (("No Akad Awal", "PK-001/2024"), ("Realisasi/Pencairan Bulan Berjalan", "Rp 0,00")),
    (("Tanggal Akad Awal", "15 Maret 2024"), ("Nilai dalam Mata Uang Asal", "")),
    (("No Akad Akhir", "PK-001/2025"), ("Sebab Macet", "")),
    (("Tanggal Akad Akhir", "15 Maret 2025"), ("Tanggal Macet", "")),
    (("Tanggal Awal Kredit", "15 Maret 2024"), ("Tunggakan Pokok", "Rp 0,00")),
    (("Tanggal Mulai", "15 Maret 2025"), ("Tunggakan Bunga", "Rp 0,00")),
    (("Tanggal Jatuh Tempo", "15 Maret 2028"), ("Frekuensi Tunggakan", "1")),
    (("Kategori Debitur", "UMKM - Usaha Kecil"), ("Denda", "Rp 0,00")),
    (("Jenis Penggunaan", "Modal Kerja"), ("Frekuensi Restrukturisasi", "0")),
    (("Sektor Ekonomi", "Perdagangan Eceran"), ("Tanggal Restrukturisasi Akhir", "")),
    (("Kredit Program Pemerintah", "Kredit Bukan Program Pemerintah"), ("Cara Restrukturisasi", "")),
    (("Kab/Kota Lokasi Proyek", "Kota Makassar"), ("Kondisi", "Fasilitas Aktif")),
    (("Valuta", "IDR"), ("Tanggal Kondisi", "")),
    (("Suku Bunga/Imbalan", "10,5%"), ("Jenis Suku Bunga/Imbalan", "Suku Bunga Floating")),
    (("Keterangan", ""), None),
], h1, agunan=(["Rumah Toko/Rumah Kantor/Kios", "Rp 750.000.000,00", "Tidak", "04 November 2026"], [
    (("Nomor Agunan", "AGN-0001"), ("Peringkat Agunan", "")),
    (("Jenis Pengikatan", "Hak Tanggungan"), ("Lembaga Pemeringkat", "")),
    (("Tanggal Pengikatan", "20 Maret 2024"), ("Bukti Kepemilikan", "SHGB 123/Panakkukang")),
    (("Nama Pemilik Agunan", "BUDI CONTOH"), ("Nilai Agunan (NJOP) / Nilai Wajar", "Rp 600.000.000,00")),
    (("Alamat Agunan", "Jl. Contoh Raya No. 9"), ("Nilai Agunan Penilai Independen", "Rp 780.000.000,00")),
    (("Kab/Kota Lokasi Agunan", "Kota Makassar"), ("Nama Penilai Independen", "KJPP Contoh")),
    (("Tanggal Penilaian Pelapor", "10 Maret 2024"), ("Asuransi", "Ya")),
]), penjamin=(["SITI CONTOH", "7371000000000002", "04 November 2026"], [
    (("Golongan", "Perseorangan"), ("Alamat", "Jl. Contoh No. 1 Makassar")),
    (("Keterangan", "Istri debitur"), None),
]))

h2 = [None] * 4 + [(1, 0)] * 20
facility("220002 - PT MULTIFINANCE CONTOH", "CABANG MAKASSAR", "Rp 120.000.000,00", "05 November 2026", [
    (("No Rekening", "MF-778899"), ("Kualitas", "1 - Lancar")),
    (("Sifat Kredit/Pembiayaan", "Kredit/Pembiayaan Selain yang Direstrukturisasi"), ("Jumlah Hari Tunggakan", "0")),
    (("Jenis Kredit/Pembiayaan", "Pembiayaan Investasi"), ("Plafon Awal", "Rp 250.000.000,00")),
    (("Akad Kredit/Pembiayaan", "Konvensional"), ("Plafon", "Rp 250.000.000,00")),
    (("Tanggal Akad Awal", "10 Januari 2025"), ("Tunggakan Pokok", "Rp 0,00")),
    (("Tanggal Mulai", "10 Januari 2025"), ("Tunggakan Bunga", "Rp 0,00")),
    (("Tanggal Jatuh Tempo", "10 Januari 2028"), ("Frekuensi Restrukturisasi", "0")),
    (("Jenis Penggunaan", "Investasi"), ("Kondisi", "Fasilitas Aktif")),
    (("Suku Bunga/Imbalan", "12%"), ("Jenis Suku Bunga/Imbalan", "Suku Bunga Tetap")),
], h2)

h3 = [(1, 0)] * 10 + [None] * 14
facility("110003 - BANK CONTOH DUA", "KCP SUNGGUMINASA", "Rp 0,00", "02 Agustus 2025", [
    (("No Rekening", "KTA-5566"), ("Kualitas", "1 - Lancar")),
    (("Jenis Kredit/Pembiayaan", "Kredit Konsumsi"), ("Plafon", "Rp 50.000.000,00")),
    (("Tanggal Jatuh Tempo", "01 Agustus 2025"), ("Kondisi", "Lunas")),
    (("Suku Bunga/Imbalan", "13%"), ("Tanggal Kondisi", "01 Agustus 2025")),
], h3)
c.save()
print("OK", OUT)
