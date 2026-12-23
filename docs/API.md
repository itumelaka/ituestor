# API ITU eSTOR

## Status produksi

**Base URL:** <https://ituestor-api.itumelaka.workers.dev>

**Version ID Worker — 3 Ogos 2026:**

```text
4465e0f1-4687-4e48-82a2-2e710e5b6dfc
```

Semua endpoint `/api/*` memerlukan token sesi eSTOR yang dikeluarkan oleh `POST /auth/google`. `GET /api/me` mencipta permohonan `MENUNGGU` bagi identiti Google baharu; endpoint data lain tetap memerlukan pengguna `USERS` yang aktif. `GET /health` sahaja bersifat awam.

## Pengesahan

Log masuk menggunakan Google Identity Services (GIS) terus, tanpa Supabase.

1. Frontend memaparkan butang Google rasmi dan menerima Google ID token (JWT `RS256`).
2. Frontend menghantar token itu ke `POST /auth/google`:

```http
POST /auth/google
Content-Type: application/json

{ "credential": "<Google ID token>" }
```

3. Worker mengesahkan tandatangan dengan kunci awam Google (`https://www.googleapis.com/oauth2/v3/certs`, dicache mengikut `Cache-Control`), serta `iss`, `aud = GOOGLE_CLIENT_ID`, `exp` dan `email_verified = true`.
4. Worker memulangkan token sesi eSTOR (JWT `HS256`, ditandatangani dengan secret `SESSION_SECRET`, sah 12 jam):

```json
{ "success": true, "token": "<token sesi>", "expiresAt": "2026-12-09T02:00:00.000Z",
  "user": { "email": "pegawai@example.com", "nama": "Pegawai Stor", "picture": "https://lh3.googleusercontent.com/..." } }
```

Panggilan `/api/*` seterusnya:

```http
Authorization: Bearer <token sesi eSTOR>
```

Worker mengesahkan token sesi secara setempat (tiada panggilan rangkaian), menormalkan e-mel, kemudian memadankannya dengan `EMAIL`, `STATUS = AKTIF` dan `ROLE` dalam `USERS!A:Z` pada setiap permintaan. Pengguna yang dinyahaktifkan disekat serta-merta walaupun token sesinya belum tamat. Metadata Google tidak digunakan sebagai bukti peranan.

Ralat `POST /auth/google`: `VALIDATION_ERROR` (400), `INVALID_TOKEN` (401), `EMAIL_REQUIRED` (403), `AUTH_CONFIG_ERROR` / `AUTH_SERVICE_ERROR` (500).

### Pembatalan sesi

- Token sesi mesti ada `iat`, tidak boleh bertarikh masa depan, dan hayat (`exp - iat`) tidak melebihi 12 jam.
- **Semua pengguna:** tetapkan var Worker `SESSION_NOT_BEFORE` (ISO, contoh `2026-12-09T12:00:00Z`) dan deploy. Token yang dikeluarkan sebelum masa itu ditolak.
- **Seorang pengguna:** lajur pilihan `USERS.SESI_SAH_SELEPAS`. Token yang `iat` lebih awal daripada nilai lajur ditolak.
- `POST /api/sessions/revoke` (semua peranan aktif): log keluar semua peranti untuk pengguna semasa dengan menulis masa sekarang ke `SESI_SAH_SELEPAS`. Pulang `409 SESSION_REVOCATION_UNAVAILABLE` jika lajur belum wujud.

## Kawalan keselamatan Worker

- **CORS:** hanya `https://itumelaka.github.io` dan origin `APP_URL`. Origin localhost hanya dibenarkan bila `APP_ENV` bukan `production`.
- **Had kadar** (binding `ratelimits`, per IP `CF-Connecting-IP`): `/auth/*` 10 permintaan/60s (`RATE_LIMIT_AUTH`), `/api/*` 300 permintaan/60s (`RATE_LIMIT_API`). Lebihan → `429 RATE_LIMITED` dengan `Retry-After: 60`.
- **Header keselamatan** pada setiap respons: `Content-Security-Policy: default-src 'none'`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security`.
- **Frontend:** CSP `<meta>` dalam `index.html`, `privacy.html` dan `terms.html` (GitHub Pages tidak boleh set header).

## Matriks endpoint dan peranan

| Endpoint | SUPER_ADMIN | ADMIN_STOR | PEMBANTU_STOR | VIEWER |
|---|:---:|:---:|:---:|:---:|
| `GET /api/me` | Ya | Ya | Ya | Ya |
| `POST /api/sessions/revoke` | Ya | Ya | Ya | Ya |
| `GET /api/users` | Ya | Tidak | Tidak | Tidak |
| `POST /api/users/:userId/approve` | Ya | Tidak | Tidak | Tidak |
| `POST /api/users/:userId/reject` | Ya | Tidak | Tidak | Tidak |
| `PATCH /api/users/:userId` | Ya | Tidak | Tidak | Tidak |
| `POST /api/users` | Ya | Tidak | Tidak | Tidak |
| `POST /api/users/:userId/remove` | Ya | Tidak | Tidak | Tidak |
| `GET /api/items` | Ya | Ya | Ya | Tanpa kos/nilai |
| `GET /api/audit` | Ya | Ya | Tidak | Tidak |
| `GET /api/requests` | Semua | Semua | Semua | Sendiri |
| `POST /api/requests` | Ya | Ya | Ya | Ya |
| `POST /api/requests/:id/approve` / `reject` | Ya | Ya (bukan sendiri) | Tidak | Tidak |
| `POST /api/requests/:id/issue` | Ya | Ya | Ya | Tidak |
| `POST /api/requests/:id/cancel` | Pemohon | Pemohon | Pemohon | Pemohon |
| `POST /api/items` | Ya | Ya | Tidak | Tidak |
| `POST /api/transactions/in` | Ya | Ya | Ya | Tidak |
| `GET /api/transactions` | Ya | Ya | Ya | Tidak |
| `POST /api/transactions/:transactionId/cancel` | Ya | Ya | Tidak | Tidak |

## `GET /health`

Endpoint awam untuk kesihatan Worker.

```json
{
  "service": "ITU eSTOR API",
  "status": "running",
  "environment": "production",
  "timestamp": "<ISO 8601 UTC>"
}
```

## `GET /api/me`

Mengembalikan identiti dan peranan aplikasi yang telah disahkan.

```json
{
  "success": true,
  "user": {
    "userId": "<USER_ID>",
    "nama": "<NAMA>",
    "email": "<EMAIL>",
    "role": "SUPER_ADMIN",
    "status": "AKTIF"
  }
}
```

Bagi akaun Google baharu, endpoint menambah rekod `USERS` berstatus `MENUNGGU`, merekod audit `REQUEST_ACCESS`, dan mengembalikan HTTP `202` dengan `access: "pending"`. Pengguna belum boleh membaca inventori.

## Pengurusan permohonan akses

- `GET /api/users` menyenaraikan pengguna kepada `SUPER_ADMIN`, dengan permohonan `MENUNGGU` didahulukan.
- `POST /api/users/:userId/approve` menerima `{ "role": "VIEWER" }`, menetapkan `STATUS = AKTIF`, merekod audit `APPROVE_ACCESS`, dan cuba menghantar e-mel kelulusan.
- `POST /api/users/:userId/reject` menetapkan `STATUS = DITOLAK` dan merekod audit `REJECT_ACCESS`.
- Penghantaran e-mel menggunakan relay Google Apps Script yang berjalan sebagai `itumelaka@gmail.com`. Worker menandatangani setiap permintaan menggunakan HMAC SHA-256 melalui rahsia `EMAIL_WEBHOOK_SECRET`; URL `/exec` disimpan sebagai `EMAIL_WEBHOOK_URL`. Kedua-dua nilai mesti dikonfigurasi sebagai Worker secrets dan rahsia yang sama mesti berada dalam Apps Script Property `ESTOR_EMAIL_WEBHOOK_SECRET`.
- Permintaan e-mel hanya sah selama lima minit dan menggunakan nonce untuk mengurangkan risiko ulangan. Kejayaan direkod sebagai audit `SEND_ACCESS_APPROVED_EMAIL`; tindakan lulus yang dimainkan semula tidak menghantar e-mel kedua jika audit tersebut sudah wujud.

## `PATCH /api/users/:userId`

SUPER_ADMIN menukar peranan atau menggantung/mengaktifkan semula pengguna sedia ada.

```json
{ "role": "ADMIN_STOR", "status": "AKTIF", "sebab": "Naik pangkat" }
```

- `role`: `SUPER_ADMIN`, `ADMIN_STOR`, `PEMBANTU_STOR`, `VIEWER`. `status`: `AKTIF` atau `DIGANTUNG`. `sebab`: 3 hingga 300 aksara.
- Hanya pengguna berstatus `AKTIF`/`DIGANTUNG` (bukan `MENUNGGU`/`DITOLAK`). Tidak boleh mengubah akaun sendiri (`409 SELF_UPDATE_NOT_ALLOWED`).
- Tiada perubahan → `200 { changed: false }` tanpa tulis. Perubahan → audit `UPDATE_USER`.
- Digantung + lajur `SESI_SAH_SELEPAS` wujud → semua sesi pengguna itu dibatalkan serta-merta (akses juga disekat melalui semakan `STATUS`).

## `POST /api/users` dan `POST /api/users/:userId/remove`

- Tambah: `{ "nama", "email", "role" }`. Pengguna terus `AKTIF`, audit `CREATE_USER`, e-mel makluman dicuba. E-mel yang masih `AKTIF` atau `DIGANTUNG`: `409 USER_ALREADY_EXISTS`. Rekod `MENUNGGU`, `DITOLAK`, `TIDAK_AKTIF` atau `DIBUANG` diaktifkan semula dengan ID sama.
- Buang: `STATUS = DIBUANG`, `ROLE` dikosongkan, sesi dibatalkan, audit `REMOVE_USER`. Baris tidak dipadam. Akaun sendiri: `409 SELF_UPDATE_NOT_ALLOWED`.

## `GET /api/items`

Bagi `VIEWER`, `kosSeunit` dan `nilaiStokSemasa` dipulangkan sebagai `null`.

Membaca `MASTER_ITEM` dan `TRANSACTIONS`. Hanya transaksi `STATUS = SAH` dikira.

Medan stok terhitung yang ditambah pada setiap item:

| Medan | Maksud |
|---|---|
| `jumlahMasuk` | Jumlah transaksi tambah yang sah |
| `jumlahKeluar` | Jumlah transaksi tolak yang sah |
| `stokSemasa` | `stokAwal + jumlahMasuk - jumlahKeluar` |
| `nilaiStokSemasa` | `stokSemasa × kosSeunit` |
| `statusStok` | `HABIS`, `RENDAH` atau `TERSEDIA` |

Status stok:

- `HABIS` apabila `stokSemasa <= 0`;
- `RENDAH` apabila `stokSemasa > 0` dan `stokSemasa <= stokMinimum`;
- `TERSEDIA` bagi keadaan lain.

Respons produksi semasa mempunyai `count: 130`. `MASTER_ITEM.STOK_AWAL` tidak diubah oleh transaksi.

## `POST /api/items`

Mendaftar item baharu. Hanya `SUPER_ADMIN` dan `ADMIN_STOR` dibenarkan.

Header tambahan:

```http
Idempotency-Key: <UUID>
Content-Type: application/json
```

Permintaan:

```json
{
  "kategori": "ALAT TULIS",
  "namaItem": "<nama item>",
  "unit": "UNIT",
  "kosSeunit": 0,
  "stokMinimum": 0
}
```

Worker:

- menjana `ITEM_ID` menggunakan `AT-`, `BK-`, `HH-` atau `LL-`;
- menetapkan `STOK_AWAL = 0`, `STATUS = AKTIF`, `SUMBER_TAB = NEW_ITEM` dan `SUMBER_BARIS = 0`;
- mengesan pendua berdasarkan kategori, nama dan unit yang dinormalisasi;
- menambah audit penciptaan;
- menggunakan kunci idempotensi untuk retry selamat.

Respons berjaya menggunakan status `201`, atau `200` bagi replay yang disahkan:

```json
{
  "success": true,
  "replayed": false,
  "item": {
    "itemId": "<ITEM_ID>",
    "kategori": "ALAT TULIS",
    "namaItem": "<nama item>",
    "unit": "UNIT",
    "kosSeunit": 0,
    "stokAwal": 0,
    "stokMinimum": 0,
    "status": "AKTIF"
  }
}
```

## `POST /api/transactions/in`

Merekod Barang Masuk. `SUPER_ADMIN`, `ADMIN_STOR` dan `PEMBANTU_STOR` dibenarkan; `VIEWER` ditolak.

Header `Idempotency-Key` UUID diperlukan. Permintaan frontend semasa:

```json
{
  "itemId": "<ITEM_ID>",
  "kuantiti": 1,
  "kosSeunit": 0,
  "catatan": ""
}
```

`catatan` ialah pilihan. Medan lama `pihakTerlibat`, `bahagian` dan `tujuan` masih diterima untuk keserasian klien lama tetapi tidak diwajibkan. Jika diabaikan, `PIHAK_TERLIBAT`, `BAHAGIAN` dan `TUJUAN` disimpan sebagai rentetan kosong; skema `TRANSACTIONS` tidak berubah.

Worker menetapkan `JENIS = MASUK`, `STATUS = SAH`, cap masa dan identiti pencipta, serta mengira `JUMLAH_NILAI`. Baris `TRANSACTIONS` dan `AUDIT_LOG` ditambah tanpa mengubah `MASTER_ITEM.STOK_AWAL`.

```json
{
  "success": true,
  "replayed": false,
  "transaction": {
    "transactionId": "<TRANSACTION_ID>",
    "itemId": "<ITEM_ID>",
    "jenis": "MASUK",
    "kuantiti": 1,
    "kosSeunit": 0,
    "jumlahNilai": 0,
    "pihakTerlibat": "",
    "bahagian": "",
    "tujuan": "",
    "catatan": "",
    "status": "SAH"
  }
}
```

## `GET /api/transactions`

Semua empat peranan sah boleh membaca sejarah transaksi. Respons disusun terbaru dahulu dan diperkaya dengan nama item, kategori serta unit daripada `MASTER_ITEM`. Rujukan item yang tidak lagi diketahui kekal dipaparkan dengan fallback selamat.

Parameter pilihan:

| Parameter | Fungsi |
|---|---|
| `search` | Carian ID transaksi, item, pencipta atau catatan |
| `status` | Penapis status tepat |
| `jenis` | Penapis jenis transaksi tepat |
| `itemId` | Penapis item tepat |
| `limit` | Had hasil; maksimum selamat 500 |

```json
{
  "success": true,
  "count": 1,
  "total": 1,
  "matched": 1,
  "limit": 200,
  "summary": {
    "todaySah": 1
  },
  "transactions": [
    {
      "transactionId": "<TRANSACTION_ID>",
      "timestamp": "<ISO 8601>",
      "itemId": "<ITEM_ID>",
      "itemName": "<nama item>",
      "kategori": "<kategori>",
      "unit": "<unit>",
      "jenis": "MASUK",
      "kuantiti": 1,
      "jumlahNilai": 0,
      "createdByName": "<nama>",
      "createdByEmail": "<e-mel>",
      "status": "SAH"
    }
  ]
}
```

`summary.todaySah` menggunakan zon `Asia/Kuala_Lumpur` dan mengecualikan transaksi `DIBATALKAN`.

### Penapis tarikh (Laporan)

`GET /api/transactions?from=YYYY-MM-DD&to=YYYY-MM-DD` menapis mengikut tarikh kalendar Malaysia (inklusif). Bila `from`/`to` diberi, `limit` boleh sampai 5000 (biasa: 500). Tarikh tidak sah atau `from > to` → `400 VALIDATION_ERROR`.

## `POST /api/transactions/:transactionId/cancel`

Barang Masuk tidak boleh dibatalkan jika baki akan menjadi negatif (`409 INSUFFICIENT_STOCK`). Batalkan Barang Keluar berkaitan dahulu.

Hanya `SUPER_ADMIN` dan `ADMIN_STOR` boleh membatalkan transaksi `SAH`.

```json
{
  "sebab": "Sebab pembatalan sekurang-kurangnya 5 aksara"
}
```

Worker tidak memadam baris. Hanya sel `STATUS` ditukar kepada `DIBATALKAN`; medan transaksi lain dikekalkan. Audit `ACTION = CANCEL`, `MODULE = TRANSACTION` menyimpan ringkasan sebelum/selepas dan sebab pembatalan.

```json
{
  "success": true,
  "replayed": false,
  "transaction": {
    "transactionId": "<TRANSACTION_ID>",
    "itemId": "<ITEM_ID>",
    "jenis": "MASUK",
    "kuantiti": 1,
    "kosSeunit": 0,
    "jumlahNilai": 0,
    "status": "DIBATALKAN",
    "cancelledByEmail": "<e-mel>",
    "cancelledByName": "<nama>",
    "sebab": "<sebab>"
  }
}
```

Retry dengan sebab yang sama boleh mengembalikan `replayed: true`. Jika status telah berubah tetapi audit belum berjaya ditambah, retry memulihkan audit sebelum melaporkan kejayaan. Sebab berbeza selepas pembatalan lengkap tidak menghasilkan audit kedua.

## Respons ralat utama

| Status | Kod | Keadaan |
|---:|---|---|
| `400` | `INVALID_JSON` | Badan JSON tidak sah |
| `400` | `VALIDATION_ERROR` | Input tidak memenuhi peraturan |
| `400` | `INVALID_IDEMPOTENCY_KEY` | UUID idempotensi tiada/tidak sah |
| `401` | `AUTH_REQUIRED` | Header bearer tiada |
| `401` | `INVALID_TOKEN` | Token tidak sah atau tamat |
| `403` | `USER_NOT_REGISTERED` | E-mel tiada dalam `USERS` |
| `403` | `USER_PENDING` | Permohonan masih menunggu kelulusan |
| `403` | `USER_REJECTED` | Permohonan akses telah ditolak |
| `403` | `USER_INACTIVE` | Pengguna bukan `AKTIF` |
| `403` | `ROLE_NOT_ALLOWED` | Peranan tidak dibenarkan untuk operasi |
| `404` | `ITEM_NOT_FOUND` | Item tidak ditemui |
| `404` | `TRANSACTION_NOT_FOUND` | Transaksi tidak ditemui |
| `404` | `USER_NOT_FOUND` | Rekod pengguna tidak ditemui |
| `409` | `ITEM_ALREADY_EXISTS` | Item ternormalisasi telah wujud |
| `409` | `IDEMPOTENCY_CONFLICT` | Kunci digunakan bagi payload berbeza |
| `409` | `TRANSACTION_ALREADY_CANCELLED` | Transaksi telah dibatalkan |
| `409` | `TRANSACTION_NOT_CANCELLABLE` | Status bukan `SAH` |
| `409` | `CANCELLATION_CONFLICT` | Perubahan serentak dikesan |
| `409` | `USER_STATUS_CONFLICT` | Status pengguna telah berubah |
| `500` | `WRITE_FAILED` | Penulisan atau audit tidak dapat disahkan |

Respons tidak mendedahkan token, respons mentah pembekal atau stack trace.

## Konsistensi dan idempotensi

Google Sheets tidak menyediakan transaksi atomik merentas kemas kini status dan append audit. Worker tidak melaporkan kejayaan apabila audit gagal dan menyediakan pemulihan retry dengan ID audit deterministik. Tetingkap perlumbaan kecil masih wujud bagi penulisan pertama yang benar-benar serentak; penguncian kuat pada masa hadapan mungkin menggunakan Durable Objects atau D1.

Tiada endpoint pemadaman fizikal transaksi. Kaedah atau laluan lain yang tidak disokong mengembalikan `404 NOT_FOUND`.

## Ujian

- Suite Barang Masuk ringkas: **68/68 lulus**.
- Suite akhir sejarah dan pembatalan transaksi: **82/82 lulus**.
- Kunci awam Google, Google OAuth dan Google Sheets dalam ujian menggunakan mock; tiada rangkaian atau penulisan produksi.

## Persediaan Google Sign-In (sekali sahaja)

1. Google Cloud Console → APIs & Services → Credentials → OAuth client ID jenis **Web application** (boleh guna klien sedia ada).
2. Di **Authorized JavaScript origins**, tambah `https://itumelaka.github.io` (dan `http://localhost:5173` untuk pembangunan). Redirect URI tidak diperlukan.
3. Salin Client ID ke `GOOGLE_CLIENT_ID` dalam `worker/wrangler.jsonc` dan `assets/js/app.js`.
4. Jana secret sesi sekurang-kurangnya 32 aksara, contohnya `openssl rand -base64 48`, kemudian `npx wrangler secret put SESSION_SECRET` dalam folder `worker`.
5. `npx wrangler deploy`, kemudian push frontend ke GitHub Pages.

## Permohonan barang

Menggunakan tab sedia ada `REQUESTS` (var `REQUESTS_SHEET`). Header yang diperlukan Worker:

```text
REQUEST_ID | REQUESTED_AT | REQUESTED_BY_EMAIL | REQUESTED_BY_NAME | ITEM_ID | KUANTITI | BAHAGIAN | TUJUAN | CATATAN | STATUS | APPROVED_BY_EMAIL | APPROVED_BY_NAME | APPROVED_AT | FULFILLED_BY_EMAIL | FULFILLED_BY_NAME | FULFILLED_AT | TRANSACTION_ID | UPDATED_AT
```

Lajur lain (`ASSET_APPROVAL_*`, `MANUAL_FORM_*`) dibiarkan kosong buat masa ini. Jika tab/header tiada → `503 REQUESTS_SHEET_MISSING`.

Aliran status: `MENUNGGU` → `DILULUSKAN` → `DISERAHKAN`, atau `MENUNGGU` → `DITOLAK` / `DIBATALKAN`.

- `POST /api/requests` (perlu `Idempotency-Key`): `{ itemId, kuantiti, bahagian, tujuan, catatan? }`. ID `REQ-…` deterministik daripada kunci.
- `GET /api/requests[?status=&mine=1]`: VIEWER hanya nampak permohonan sendiri.
- `approve`: `{ catatan? }`. ADMIN_STOR tidak boleh lulus permohonan sendiri. Kelulusan untuk kuantiti penuh yang dipohon.
- `reject`: `{ catatan }` wajib (≥ 3 aksara).
- `cancel`: dari `MENUNGGU` atau `DILULUSKAN`; ditolak jika barang sudah dikeluarkan.
- `issue`: rekod Barang Keluar automatik (semakan stok sama seperti `/api/transactions/out`, idempotens melalui ID permohonan), isi `FULFILLED_*` dan `TRANSACTION_ID`. Stok tak cukup → `409 INSUFFICIENT_STOCK`, status kekal `DILULUSKAN`.
- `cancel`: pemohon sahaja, semasa `MENUNGGU`.
- Catatan setiap tindakan ditambah pada `CATATAN` (contoh `Lulus: ambil di stor`). Setiap tindakan direkod dalam `AUDIT_LOG` (`MODULE = REQUEST`).

## `GET /api/audit`

ADMIN_STOR dan SUPER_ADMIN. Parameter: `search`, `module`, `from`, `to` (YYYY-MM-DD), `limit` (maks 500). Terbaru dahulu. `before`/`after` dipotong pada 4000 aksara. Respons turut mengandungi senarai `modules`.
