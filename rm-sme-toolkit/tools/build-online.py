"""
Menyiapkan salinan aplikasi untuk versi online (halaman artifact claude.ai).

Bedanya dengan versi offline hanya di index.html: meta Content-Security-Policy dilepas karena
halaman online sudah dijalankan di bingkai ber-CSP milik host (koneksi ke situs lain diblokir host),
dan meta CSP aplikasi akan memblokir skrip runtime host yang dibutuhkan untuk fitur unduh.

Jalankan: python3 tools/build-online.py <folder-keluaran>
"""
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1]
if os.path.exists(out):
    shutil.rmtree(out)
os.makedirs(out)

html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
html, n = re.subn(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n?', "", html)
assert n == 1, "meta CSP tidak ditemukan"
open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(html)

files = ["index.html"]
for sub in ("assets", "js", "vendor"):
    os.makedirs(os.path.join(out, sub))
    for f in sorted(os.listdir(os.path.join(ROOT, sub))):
        if f.endswith((".js", ".css")):
            data = open(os.path.join(ROOT, sub, f), "rb").read()
            # Host menolak file teks berisi karakter kontrol mentah. Di pustaka pihak ketiga
            # karakter itu hanya ada di dalam string literal, jadi aman ditulis ulang sebagai \xHH.
            data = re.sub(rb"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", lambda m: b"\\x%02x" % m.group(0)[0], data)
            open(os.path.join(out, sub, f), "wb").write(data)
            files.append(f"{sub}/{f}")
print("\n".join(files))
