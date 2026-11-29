"""
Membuat js/dttot-data.js dari file Excel DTTOT resmi PPATK (daftar bawaan aplikasi).

Sumber: https://www.ppatk.go.id/dalam_negeri/read/1400/daftar-terduga-teroris-dan-organisasi-teroris-dttot.html
(klik "EXCEL"). Daftar ini publik dan diperbarui berkala; pengguna juga bisa mengimpor file terbaru
langsung dari tab Pre-screening tanpa menjalankan skrip ini.

Jalankan: python3 tools/build-dttot.py <file.xlsx> <tanggal-file, mis. 2026-11-25> [url-file]
"""
import datetime
import json
import os
import sys

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src, tanggal = sys.argv[1], sys.argv[2]
url = sys.argv[3] if len(sys.argv) > 3 else ""

wb = openpyxl.load_workbook(src, read_only=True)
ws = wb.worksheets[0]
rows = list(ws.iter_rows(values_only=True))
head = [str(h or "").strip().lower() for h in rows[0]]


def col(*names):
    for n in names:
        for i, h in enumerate(head):
            if h.startswith(n):
                return i
    return None


C = {"nama": col("nama"), "deskripsi": col("deskripsi"), "jenis": col("terduga"), "kode": col("kode"),
     "tempat": col("tempat"), "tgl": col("tanggal"), "wn": col("wn", "kewarganegaraan"), "alamat": col("alamat")}


def cell(r, k):
    i = C[k]
    if i is None or i >= len(r) or r[i] is None:
        return ""
    v = r[i]
    if isinstance(v, (datetime.date, datetime.datetime)):
        return v.strftime("%d/%m/%Y")
    return str(v).strip()


out = [{k: cell(r, k) for k in C} for r in rows[1:] if r and cell(r, "nama")]
data = {"sumber": "PPATK — Daftar Terduga Teroris dan Organisasi Teroris (DTTOT)",
        "halaman": "https://www.ppatk.go.id/dalam_negeri/read/1400/daftar-terduga-teroris-dan-organisasi-teroris-dttot.html",
        "file": url or os.path.basename(src), "tanggal": tanggal, "jumlah": len(out), "rows": out}
with open(os.path.join(ROOT, "js", "dttot-data.js"), "w", encoding="utf-8") as f:
    f.write("/* Dibuat otomatis oleh tools/build-dttot.py dari file resmi PPATK. Data publik. */\n")
    f.write("window.DTTOT_BUILTIN = " + json.dumps(data, ensure_ascii=False) + ";\n")
print("OK", len(out), "entri")
