# Status Projek ITU eSTOR

**Tarikh status disahkan:** 23 Disember 2026

> Checkpoint produksi 7 September 2026: Barang Keluar, pengurusan metadata/status item, serta aliran permohonan dan kelulusan akses pengguna telah dilaksanakan. Suite mengandungi 126 ujian lulus. Cloudflare Worker production versi `a104cb10-6599-4d89-9a64-4fd5b9cba394` telah dideploy dengan relay Google Apps Script bagi notifikasi kelulusan melalui `itumelaka@gmail.com`. Google OAuth berstatus `In production` dengan pengguna External.

## Ringkasan

ITU eSTOR kini mempunyai aliran produksi terlindung untuk pendaftaran item, Barang Masuk, pengiraan stok semasa, sejarah transaksi dan pembatalan transaksi. Frontend GitHub Pages menggunakan Google Sign-In dan token sesi eSTOR; Worker mengesahkan identiti serta peranan melalui `USERS` sebelum membaca atau menulis Google Sheets.

Sistem belum dilepaskan secara rasmi kepada pegawai stor. Empat tab kategori legasi kekal sebagai sistem operasi sehingga rekonsiliasi akhir dan tarikh go-live dipersetujui.

## Infrastruktur produksi

| Komponen | Nilai / status |
|---|---|
| Repositori | <https://github.com/itumelaka/ituestor> |
| Frontend | <https://itumelaka.github.io/ituestor/> |
| Worker API | <https://ituestor-api.itumelaka.workers.dev> |
| Version ID Worker | Deploy automatik daripada `main`; rujuk Cloudflare |
| Log masuk | Google Identity Services terus ke Worker (Supabase tidak lagi digunakan) |
| Persekitaran Worker | `production` |
| Jumlah item produksi | 130 |

## Milestone produksi 3 Ogos 2026

| Commit | Perubahan |
|---|---|
| `54640a7` | `feat: add Barang Masuk transaction flow` |
| `51debd2` | `feat: add new inventory item registration` |
| `6385007` | `feat: add current stock calculation and quick stock entry` |
| `d8b0d1d` | `refactor: simplify Barang Masuk form` |
| `4c74431` | `feat: add transaction history and cancellation` |

### Modul produksi lengkap

- [x] Daftar Item Baharu dengan ID kategori, semakan pendua, idempotensi dan audit.
- [x] Barang Masuk dengan Item, Kuantiti, Kos seunit dan Catatan pilihan.
- [x] Pengiraan stok semasa daripada `STOK_AWAL` dan transaksi `SAH`.
- [x] Nilai stok semasa serta status `HABIS`, `RENDAH` dan `TERSEDIA`.
- [x] Pintasan Tambah Stok daripada baris dan modal item.
- [x] Register transaksi, carian, penapis dan modal butiran.
- [x] Pembatalan transaksi tanpa pemadaman fizikal.
- [x] Dashboard, daftar item dan butiran item disegarkan selepas perubahan yang disahkan.

### Polisi peranan produksi

| Tindakan | SUPER_ADMIN | ADMIN_STOR | PEMBANTU_STOR | VIEWER |
|---|:---:|:---:|:---:|:---:|
| Lihat profil, item dan transaksi | Ya | Ya | Ya | Ya |
| Daftar item baharu | Ya | Ya | Tidak | Tidak |
| Rekod Barang Masuk | Ya | Ya | Ya | Tidak |
| Tambah Stok melalui pintasan | Ya | Ya | Ya | Tidak |
| Batalkan transaksi `SAH` | Ya | Ya | Tidak | Tidak |

Semua akses memerlukan token sesi eSTOR sah, e-mel sepadan dalam `USERS`, `STATUS = AKTIF` dan peranan yang dibenarkan.

## Tingkah laku data produksi

### Item baharu

Worker menjana awalan `AT-`, `BK-`, `HH-` atau `LL-` berdasarkan kategori. Rekod baharu menggunakan `STOK_AWAL = 0`, `STATUS = AKTIF`, `SUMBER_TAB = NEW_ITEM` dan `SUMBER_BARIS = 0`. Pendua dinilai menggunakan kategori, nama dan unit yang telah dinormalisasi.

### Barang Masuk dan stok semasa

Worker menetapkan `JENIS = MASUK`, `STATUS = SAH`, cap masa, identiti pencipta dan `JUMLAH_NILAI`. Apabila medan legasi tidak dihantar, `PIHAK_TERLIBAT`, `BAHAGIAN` dan `TUJUAN` disimpan sebagai rentetan kosong tanpa mengubah skema `TRANSACTIONS`.

```text
STOK_SEMASA = STOK_AWAL + JUMLAH_MASUK - JUMLAH_KELUAR
```

Hanya transaksi `SAH` dikira. `MASTER_ITEM.STOK_AWAL` tidak dikemas kini oleh pergerakan stok.

### Pembatalan

Pembatalan tidak memadam transaksi. Worker mengubah sel `STATUS` sahaja daripada `SAH` kepada `DIBATALKAN` dan menambah audit `CANCEL / TRANSACTION`. ID audit deterministik membolehkan retry memulihkan keadaan status sudah berubah tetapi audit belum berjaya ditambah. Transaksi yang dibatalkan tidak lagi mempengaruhi stok.

## Rekod ujian produksi terkawal

Transaksi berikut ialah **rekod ujian pengesahan produksi**, bukan stok operasi biasa:

| Medan | Nilai |
|---|---|
| Transaction ID | `TXN-2B7808B76CBEA4CA9FEF3E1A` |
| Item | `LL-0006` — Bateri D |
| Jenis | `MASUK` |
| Kuantiti | 10 |
| Kos seunit | RM3.00 |
| Jumlah nilai | RM30.00 |
| Status asal | `SAH` |
| Status akhir | `DIBATALKAN` |

Selepas pembatalan, stok Bateri D kembali kepada 0, nilai kembali kepada RM0.00, status stok kembali kepada `HABIS`, dan audit pembatalan telah disahkan.

## Ujian disahkan

- Suite Barang Masuk ringkas: **68/68 lulus**.
- Suite akhir sejarah/pembatalan transaksi: **82/82 lulus**.
- Semakan TypeScript, sintaks JavaScript, Wrangler dry-run dan `git diff --check` lulus.
- Ujian automatik menggunakan mock Google dan Google Sheets; tiada penulisan produksi dilakukan oleh suite.

## Peralihan go-live

### Sebelum go-live

1. Pegawai stor terus menggunakan `BAHAN KIMIA`, `ALAT TULIS`, `HOUSE HOLD` dan `LAIN-LAIN`.
2. Hentikan kemas kini legasi buat sementara pada masa rekonsiliasi akhir.
3. Selaras item baharu serta baki terkini ke eSTOR.
4. Sahkan jumlah item, baki dan nilai stok.
5. Tetapkan dan maklumkan tarikh go-live rasmi.

### Selepas go-live

1. ITU eSTOR menjadi sistem operasi tunggal.
2. Tab legasi menjadi rujukan baca sahaja/arkib.
3. Kemasukan berganda antara tab legasi dan eSTOR tidak dibenarkan.

## Semakan 12 Disember 2026

Semakan baca sahaja; tiada data ditulis, tiada deploy dan tiada perubahan pada Sheet atau GAS rasmi.

| Perkara | Keputusan |
|---|---|
| Worker `ituestor-api` aktif | `cdeeb92f-…`, deploy 9 Dis 2026 04:58 UTC, trafik 100%. Deploy dibuat selepas merge PR #8 (04:53 UTC), commit kod terakhir. |
| GitHub Pages | Termuat dan berfungsi; sepadan dengan `main` menurut semakan berasingan (`service-worker.js` `ituestor-shell-v12`). |
| Log masuk Google | Berjaya (`SUPER_ADMIN`); status API "Berjalan (production)". |
| Halaman dibuka | Dashboard, Stok Semasa, Laporan, Tetapan, Log Audit. |
| Data dashboard | 130 item, nilai stok RM 2,334.40, 80 item `HABIS`, 0 permohonan menunggu, 0 transaksi sah. |
| Spreadsheet `STOK BARANG ITU` | `STOK_AWAL` dalam `MASTER_ITEM` sepadan dengan `BAKI` tab legasi pada sampel yang disemak. `TRANSACTIONS` hanya ada satu baris ujian 3 Ogos berstatus `DIBATALKAN`. |

Tidak disahkan: ujian smoke yang menulis data (Barang Masuk/Keluar, Permohonan, gantung pengguna), perbandingan kandungan kod yang dideploy dengan `main`, dan ralat konsol "gagal ambil skrip" pada muat laman (tiada kesan fungsi dilihat).

Nota: repo tempatan di komputer pembangun ketinggalan 12 commit di belakang `origin/main` pada tarikh ini. Jalankan `git pull` sebelum sebarang deploy daripada folder tersebut.

## eSTOR Ringkas (23 Disember 2026)

Menu ikut peranan, ditetapkan dalam `ROLE_VIEWS` (`assets/js/app.js`). Tiada modul dibuang.

| Peranan | Menu |
|---|---|
| VIEWER (staf) | Stok Semasa sahaja; tanpa kos dan nilai |
| ADMIN_STOR, PEMBANTU_STOR (pegawai stor) | Stok Semasa, Barang Masuk, Barang Keluar, Daftar Item |
| SUPER_ADMIN | Semua |

Had staf turut dikuatkuasakan oleh Worker: `VIEWER` tidak menerima kos/nilai dan tidak boleh membaca transaksi. Menu pegawai stor ialah penyusunan paparan; kebenaran API pegawai stor kekal seperti jadual dalam `API.md`.

Header `AUDIT_LOG` live dibetulkan pada tarikh yang sama supaya sepadan dengan `DATA_MODEL.md`.

## Deploy Worker automatik (23 Disember 2026)

Worker `ituestor-api` disambungkan kepada repo ini melalui Cloudflare Workers Builds. Setiap push ke `main` menjalankan `npx vitest run` dalam folder `worker`, kemudian `npx wrangler deploy` jika semua ujian lulus. Preview builds dimatikan. Versi sebelum sambungan ini: `cdeeb92f` (titik undur).

## Semakan keselamatan (23 Disember 2026)

**PASS, disemak pada sistem live**

- Semua endpoint data menolak permintaan tanpa login (`401`).
- Token diubah suai dan token `alg: none` ditolak; kelayakan Google palsu ditolak.
- Sesi tamat selepas 12 jam; akaun sendiri tidak boleh dibuang.
- Spreadsheet tidak dikongsi secara umum: akses hanya `itumelaka`, `burn.kajang` dan service account Worker.

**PASS, disemak dengan ujian mock atau semakan kod**

- 176/176 ujian Worker; `npm audit` tiada kelemahan.
- Peranan dikuatkuasakan di Worker; staf tidak menerima harga atau transaksi.
- Input dipaparkan melalui `escapeHtml`; CSV dilindungi daripada formula; Sheets ditulis dengan `RAW`.
- CORS, CSP, had kadar dan pembatalan sesi aktif dalam kod; tiada rahsia ditemui dalam repo.

**NOT VERIFIED**

- Barang Masuk/Keluar, permohonan serta tambah/buang pengguna yang benar-benar menulis ke Sheet selepas perubahan ini.
- Log masuk pegawai stor sebenar.

**Risiko diterima buat masa ini**

- Dua Barang Keluar serentak bagi item sama masih mempunyai tetingkap perlumbaan kecil (had Google Sheets).
- GitHub App Cloudflare diberi akses kepada semua repo `itumelaka`.

## Kerja seterusnya

- [ ] Digitalkan borang permohonan barang pejabat; kekalkan bentuk templat asal. Menunggu imbasan borang. Modul Permohonan sedia ada boleh dijadikan asas.
- [ ] Tetapkan stok minimum: semua 130 item masih 0, jadi amaran stok rendah tidak akan muncul.
- [ ] Rekonsiliasi akhir dan tarikh go-live: [GO_LIVE.md](GO_LIVE.md).

## Status modul (Disember 2026)

- [x] Barang Keluar.
- [x] Permohonan, kelulusan dan penyerahan (tab `REQUESTS`).
- [x] Sunting metadata item; nyahaktif/aktif semula item.
- [x] Permohonan akses automatik, kelulusan, tukar peranan dan gantung pengguna.
- [x] Relay Google Apps Script untuk e-mel kelulusan.
- [x] Paparan Log Audit (ADMIN_STOR, SUPER_ADMIN).
- [x] Tetapan (profil, log keluar semua peranti).
- [x] Stok Semasa, Carian dan Laporan (CSV + cetak).
- [x] Security hardening: CORS ketat, had kadar, header keselamatan + CSP, pembatalan sesi, `npm audit` bersih, CI ujian Worker.
- [ ] Rekonsiliasi akhir dan go-live: ikut [GO_LIVE.md](GO_LIVE.md).

## Batasan teknikal

Google Sheets tidak menyediakan transaksi atomik merentas kemas kini `TRANSACTIONS` dan append `AUDIT_LOG`. Strategi semasa tidak melaporkan kejayaan apabila audit gagal dan membenarkan pemulihan melalui retry. Walau bagaimanapun, dua penulisan pertama yang benar-benar serentak masih mempunyai tetingkap perlumbaan kecil. Penguncian kuat pada masa hadapan mungkin memerlukan Cloudflare Durable Objects atau D1.

Kontrak endpoint: [API.md](API.md). Peraturan data: [DATA_MODEL.md](DATA_MODEL.md).
