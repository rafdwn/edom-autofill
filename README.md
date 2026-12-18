# EDOM Autofill

Ekstensi Chrome (Manifest V3) untuk mengisi dan men-submit kuisioner EDOM (Evaluasi Dosen Mengajar) di SPIRIT Academia PNJ secara otomatis untuk semua dosen sekaligus.

## Fitur

- **Isi otomatis semua dosen**: membuka tiap kuisioner, mengisi semua soal, submit, lalu lanjut ke dosen berikutnya.
- **Nilai default** untuk semua dosen: Sangat Kurang, Kurang, Cukup, Baik, atau Sangat Baik.
- **Override per dosen**: atur nilai berbeda untuk dosen tertentu dari popup.
- **Acak Baik/Sangat Baik**: opsi nilai yang memilih acak antara Baik (4) dan Sangat Baik (5) per soal.
- **Jeda bisa diatur**: Cepat, Normal, atau Lambat, untuk mengatur tempo pengisian yang wajar.
- **Deteksi dosen yang sudah terisi**: dosen berstatus "Sudah Terisi" dilewati, baik dari halaman daftar maupun dari halaman form.
- **Tahun akademik otomatis dipilih ulang**: setelah submit dan halaman kembali ke daftar, tahun terakhir yang dipakai dipilih lagi sendiri.
- **Log proses satu baris** di popup dan **notifikasi Chrome** saat selesai.
- **Stop kapan saja** lewat tombol yang sama.

## Instalasi

Belum ada di Chrome Web Store. Pasang manual:

1. Buka `chrome://extensions`.
2. Aktifkan **Developer mode** (kanan atas).
3. Klik **Load unpacked** lalu pilih folder ini (`edom-autofill`).
4. Buka `https://academia.pnj.ac.id/dashboard/perkuliahan/isian-kuisioner-edom` dalam keadaan login.

Setiap kali file diubah, klik **Reload** di kartu ekstensi, lalu refresh tab EDOM yang sudah terbuka.

## Cara Pakai

1. Buka halaman **Isian Kuisioner EDOM** di SPIRIT Academia.
2. Klik ikon ekstensi.
3. Pilih **Nilai default** dan **Jeda**. Atur nilai per dosen kalau perlu (opsional).
4. Klik **Mulai**. Biarkan tab tetap terbuka, jangan pindah halaman, karena proses berjalan di tab itu.
5. Klik **Stop** untuk menghentikan di tengah jalan.

Daftar dosen di popup otomatis menandai yang sudah terisi, dan run akan langsung mengerjakan yang belum.

## Cara Kerja

- `content.js` disuntikkan ke halaman EDOM. Karena situsnya Vue SPA (navigasi tanpa reload), ia memantau perubahan URL tiap 500 ms dan menjalankan logika daftar atau form sesuai halaman.
- Radio soal memakai `name` berisi UUID soal. Satu soal terbuka pada satu waktu dengan timer sisi klien, jadi skrip mengisi soal yang aktif, menunggu jeda acak, lalu mengulang.
- Submit: klik **Simpan**, tunggu dialog konfirmasi muncul, jeda 1 sampai 2 detik, klik **Konfirmasi** sekali, lalu tunggu toast "Berhasil" sebelum lanjut ke dosen berikutnya.
- Dropdown tahun akademik dikendalikan lewat DOM (buka `.ts-control`, klik opsinya), bukan API JavaScript TomSelect, karena content script berjalan di isolated world dan tidak bisa melihat instance TomSelect milik halaman.
- Pengaturan, tahun terakhir, dan log disimpan di `chrome.storage.local`.

## Struktur File

| File | Isi |
|---|---|
| `manifest.json` | Konfigurasi ekstensi MV3 |
| `content.js` | Otomasi halaman: pilih tahun, isi form, submit, loop antardosen |
| `popup.html` / `popup.js` | Panel kontrol dan log proses |
| `background.js` | Notifikasi Chrome saat proses selesai |
| `icon128.png` | Ikon ekstensi |

Tidak ada build step. Semua JavaScript murni.

## Izin Ekstensi

| Izin | Dipakai untuk |
|---|---|
| `storage` | Menyimpan pengaturan, nilai per dosen, tahun akademik, dan log |
| `notifications` | Notifikasi saat proses selesai |
| `tabs` | Membuka atau memuat ulang tab EDOM dan membaca tab aktif |
| `scripting` | Menyuntikkan `content.js` ke tab EDOM yang sudah terbuka sebelum ekstensi dimuat |
| host `https://academia.pnj.ac.id/*` | Berjalan di halaman EDOM |

## Catatan

- Gunakan dengan bijak. Nilai yang diisi adalah tanggung jawab Anda sebagai pengguna.
- Saya tidak menemukan CAPTCHA atau pemeriksaan waktu di sisi server pada alur ini, tetapi situs bisa berubah kapan saja. Kalau alur EDOM berubah, ekstensi mungkin perlu diperbarui.
- Dibuat untuk halaman EDOM SPIRIT Academia PNJ. Situs lain dengan struktur berbeda tidak didukung.
