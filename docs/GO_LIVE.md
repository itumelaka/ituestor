# Prosedur Go-Live ITU eSTOR

Senarai semak untuk menjadikan ITU eSTOR sistem stor tunggal. Tandakan setiap langkah.

## A. Persediaan teknikal (sekali sahaja)

- [x] Worker dideploy automatik setiap kali `main` berubah (sejak 23 Dis 2026). Tidak perlu `wrangler deploy` manual.
- [x] Header tab **AUDIT_LOG** dibetulkan supaya sepadan dengan `DATA_MODEL.md` (23 Dis 2026).
- [ ] Hard refresh aplikasi (Ctrl+Shift+R), log masuk, pastikan butang Google dan dashboard muncul.
- [x] Tab **USERS**: header `SESI_SAH_SELEPAS` (lajur K) telah ditambah pada 9 Dis 2026.
- [x] Tab **REQUESTS** sedia ada digunakan untuk Permohonan (tiada tab baharu diperlukan).
- [x] Kongsi spreadsheet hanya kepada service account Worker dan pentadbir (disemak 23 Dis 2026). Pengguna biasa guna aplikasi sahaja.
- [ ] Lindungi tab `AUDIT_LOG` (Data → Protect sheets and ranges) supaya hanya service account boleh edit.

## B. Ujian penerimaan (guna 1 item ujian, kemudian batalkan)

- [ ] Daftar item, Barang Masuk, Barang Keluar, batalkan transaksi ujian.
- [ ] Permohonan: staf mohon → ADMIN_STOR lulus → serah. Semak Barang Keluar muncul di Transaksi.
- [ ] Laporan bulan semasa dan CSV dibuka betul dalam Excel.
- [ ] Pengguna: gantung akaun ujian, pastikan dia tidak boleh akses, aktifkan semula.
- [ ] Log Audit memaparkan semua tindakan di atas.

## C. Rekonsiliasi akhir

1. Umumkan tarikh beku (contoh: Jumaat petang). Selepas itu tiada kemas kini pada tab legasi `BAHAN KIMIA`, `ALAT TULIS`, `HOUSE HOLD`, `LAIN-LAIN`.
2. Kira stok fizikal untuk setiap item (atau sekurang-kurangnya item bernilai tinggi).
3. Bandingkan dengan **Stok Semasa** dalam eSTOR (Muat turun CSV).
4. Item baharu dalam legasi tetapi tiada di eSTOR → Daftar Item.
5. Beza baki → rekod Barang Masuk / Barang Keluar dengan catatan `Pelarasan rekonsiliasi <tarikh>`.
6. Sahkan jumlah item, jumlah nilai stok dan senarai item rendah/habis. Simpan CSV Stok Semasa sebagai rekod baki pembukaan.

## D. Hari go-live

- [ ] Tab legasi ditukar kepada baca sahaja (Protect sheet) dan dinamakan `ARKIB - ...`.
- [ ] Maklumkan semua pegawai: semua pergerakan stok melalui ITU eSTOR sahaja; permohonan barang melalui menu **Permohonan**.
- [ ] Tambah pegawai dan staf melalui menu **Pengguna** → **Tambah pengguna**.

## E. Selepas go-live (mingguan)

- Semak **Log Audit** untuk pembatalan dan perubahan peranan.
- Jana **Laporan** bulanan (CSV + Cetak) untuk rekod.
- Kecemasan keselamatan (akaun bocor): gantung pengguna di **Pengguna**, atau log keluar semua orang dengan var Worker `SESSION_NOT_BEFORE` = masa sekarang (ISO) dan `npx wrangler deploy`.
