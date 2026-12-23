# ITU eSTOR

ITU eSTOR ialah sistem pengurusan stok dan bekalan Institut Teknologi Unggas. Frontend PWA diterbitkan melalui GitHub Pages, identiti Google disahkan terus oleh Worker melalui Google Identity Services, Cloudflare Worker menguatkuasakan kebenaran aplikasi, dan Google Sheets Native menyimpan data operasi.

## Pautan produksi

- Frontend: <https://itumelaka.github.io/ituestor/>
- API Worker: <https://ituestor-api.itumelaka.workers.dev>
- Repositori: <https://github.com/itumelaka/ituestor>
- Worker dideploy automatik daripada `main` melalui Cloudflare Workers Builds sejak 23 Disember 2026. Rujuk Cloudflare untuk versi aktif.

> **Status disahkan — 3 Ogos 2026:** Daftar Item Baharu, Barang Masuk, pengiraan stok semasa, pintasan Tambah Stok, sejarah transaksi dan pembatalan transaksi telah aktif di produksi. Jumlah item produksi ialah 130.

> **Diterbitkan — 7 September 2026:** Barang Keluar, sunting/status item, serta permohonan akses automatik dan kelulusan pengguna oleh `SUPER_ADMIN` telah siap dan lulus ujian. Cloudflare Worker production telah dideploy, relay Google Apps Script menghantar e-mel kelulusan melalui `itumelaka@gmail.com`, dan Google OAuth kini `In production` untuk pengguna External.

> **Status kod — Disember 2026:** Barang Keluar, sunting/nyahaktif item, Permohonan barang (tab `REQUESTS`), Log Audit, Tetapan, Stok Semasa, Carian dan Laporan (CSV + cetak) telah ada dalam `main`. Ujian Worker: **170/170 lulus** (mock). Deployment production disahkan pada 12 Disember 2026 (lihat [PROJECT_STATUS.md](docs/PROJECT_STATUS.md)). Go-live rasmi belum dibuat; ikut [GO_LIVE.md](docs/GO_LIVE.md).

> **eSTOR Ringkas, 23 Disember 2026:** staf lihat Stok Semasa sahaja, pegawai stor merekod Barang Masuk/Keluar dan item, `SUPER_ADMIN` nampak semua serta boleh tambah/buang pengguna. Status terkini dan keselamatan: [PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Seni bina semasa

```text
GitHub Pages + PWA
        |
        | Google ID token -> POST /auth/google -> token sesi eSTOR (12 jam)
        v
Cloudflare Worker
        |-- sahkan Google ID token (JWKS Google) dan token sesi HS256
        |-- semak EMAIL, STATUS dan ROLE dalam USERS
        |-- validasi, pengiraan, idempotensi dan audit
        |-- panggil relay Google Apps Script bertandatangan untuk e-mel kelulusan
        v
Google Sheets API
        |-- MASTER_ITEM
        |-- TRANSACTIONS
        |-- USERS
        `-- AUDIT_LOG
```

Frontend tidak mengakses Google Sheets secara terus. `MASTER_ITEM.STOK_AWAL` kekal sebagai garis dasar migrasi; semua pergerakan stok direkodkan dalam `TRANSACTIONS`.

## Milestone produksi 3 Ogos 2026

| Commit | Milestone |
|---|---|
| `54640a7` | `feat: add Barang Masuk transaction flow` |
| `51debd2` | `feat: add new inventory item registration` |
| `6385007` | `feat: add current stock calculation and quick stock entry` |
| `d8b0d1d` | `refactor: simplify Barang Masuk form` |
| `4c74431` | `feat: add transaction history and cancellation` |

Fungsi produksi yang lengkap:

- Daftar Item Baharu dengan ID kategori yang dijana Worker, semakan pendua dan audit.
- Barang Masuk dengan medan Item, Kuantiti, Kos seunit dan Catatan pilihan.
- Pengiraan `stokSemasa`, nilai semasa dan status stok daripada transaksi `SAH`.
- Pintasan Tambah Stok daripada daftar serta modal item.
- Register dan butiran transaksi sebenar.
- Pembatalan tanpa pemadaman fizikal; hanya `STATUS` ditukar kepada `DIBATALKAN` dan audit `CANCEL` ditambah.
- Dashboard dan daftar item dimuat semula selepas transaksi atau pembatalan disahkan oleh Worker.

Ujian Worker semasa: **176/176 lulus** (mock Google; tiada penulisan produksi).

## Endpoint aktif

| Kaedah | Laluan | Akses |
|---|---|---|
| `GET` | `/health` | Awam |
| `POST` | `/auth/google` | Awam (Google ID token) |
| `GET` | `/api/me` | Semua peranan sah |
| `POST` | `/api/sessions/revoke` | Semua peranan sah |
| `GET` | `/api/items` | Semua peranan sah (`VIEWER` tanpa kos dan nilai) |
| `POST` | `/api/items` | `SUPER_ADMIN`, `ADMIN_STOR` |
| `PATCH` | `/api/items/:itemId` | `SUPER_ADMIN`, `ADMIN_STOR` |
| `POST` | `/api/items/:itemId/status` | `SUPER_ADMIN`, `ADMIN_STOR` |
| `POST` | `/api/transactions/in` | `SUPER_ADMIN`, `ADMIN_STOR`, `PEMBANTU_STOR` |
| `POST` | `/api/transactions/out` | `SUPER_ADMIN`, `ADMIN_STOR`, `PEMBANTU_STOR` |
| `GET` | `/api/transactions` | `SUPER_ADMIN`, `ADMIN_STOR`, `PEMBANTU_STOR` |
| `POST` | `/api/transactions/:transactionId/cancel` | `SUPER_ADMIN`, `ADMIN_STOR` |
| `GET` / `POST` | `/api/requests` | Semua peranan sah (`VIEWER` lihat permohonan sendiri) |
| `POST` | `/api/requests/:id/approve` / `reject` | `SUPER_ADMIN`, `ADMIN_STOR` (bukan permohonan sendiri) |
| `POST` | `/api/requests/:id/issue` | `SUPER_ADMIN`, `ADMIN_STOR`, `PEMBANTU_STOR` |
| `POST` | `/api/requests/:id/cancel` | Pemohon sahaja |
| `GET` | `/api/audit` | `SUPER_ADMIN`, `ADMIN_STOR` |
| `GET` | `/api/users` | `SUPER_ADMIN` |
| `POST` | `/api/users/:userId/approve` / `reject` | `SUPER_ADMIN` |
| `PATCH` | `/api/users/:userId` | `SUPER_ADMIN` |
| `POST` | `/api/users` (tambah) | `SUPER_ADMIN` |
| `POST` | `/api/users/:userId/remove` (buang) | `SUPER_ADMIN` |

Kontrak lengkap: [Dokumentasi API](docs/API.md).

## Pengiraan stok semasa

```text
STOK_SEMASA = STOK_AWAL + JUMLAH_MASUK - JUMLAH_KELUAR
```

Hanya transaksi `STATUS = SAH` dikira. `MASUK`, `PELARASAN_TAMBAH` dan `PULANGAN` menambah stok; `KELUAR`, `PELARASAN_TOLAK` dan `ROSAK_LUPUS` menolak stok. Transaksi `DIBATALKAN` kekal dalam sejarah tetapi tidak memberi kesan kepada stok.

## Peralihan operasi

ITU eSTOR belum dilepaskan secara rasmi kepada pegawai stor. Sehingga tarikh go-live ditetapkan, operasi kekal pada empat tab legasi: `BAHAN KIMIA`, `ALAT TULIS`, `HOUSE HOLD` dan `LAIN-LAIN`.

Sebelum go-live, kemas kini legasi perlu dihentikan sementara untuk rekonsiliasi akhir, penyegerakan item serta baki terkini, dan pengesahan jumlah serta nilai stok. Selepas go-live, ITU eSTOR menjadi sistem operasi tunggal dan tab legasi menjadi rujukan baca sahaja/arkib. Elakkan kemasukan berganda antara kedua-dua sistem.

## Batasan dan kerja seterusnya

- Deployment disahkan 12 Disember 2026: Worker aktif `cdeeb92f-…` (deploy selepas commit kod terakhir, PR #8) dan GitHub Pages sepadan dengan `main`. Pengesahan ini berdasarkan masa deploy dan semakan antara muka, bukan perbandingan kandungan kod.
- Ujian smoke produksi dan rekonsiliasi akhir ikut [GO_LIVE.md](docs/GO_LIVE.md).
- Penulisan status transaksi dan append audit di Google Sheets tidak atomik. Pemulihan retry telah dilaksanakan, tetapi penulisan pertama yang benar-benar serentak masih mempunyai tetingkap perlumbaan kecil; penguncian kuat pada masa hadapan mungkin memerlukan Durable Objects atau D1.

## Pembangunan setempat

```powershell
cd worker
npm ci
npm run cf-typegen
npm run dev
```

`worker/.dev.vars` diperlukan secara setempat dan tidak boleh dimasukkan ke Git. Jangan rekod token, kunci peribadi atau rahsia perkhidmatan dalam kod atau dokumentasi.

## Dokumentasi

- [Status projek](docs/PROJECT_STATUS.md)
- [Dokumentasi API](docs/API.md)
- [Model data](docs/DATA_MODEL.md)
- [Pemetaan spreadsheet dan migrasi](docs/SPREADSHEET_MAPPING.md)
- [Prosedur go-live](docs/GO_LIVE.md)
