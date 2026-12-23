// Halaman tambahan ITU eSTOR. Bergantung pada global dalam app.js
// (currentSession, currentApplicationUser, API_BASE_URL, escapeHtml, signOut, registerExtraView, showView).

const ROLE_DESCRIPTIONS = [
  ["SUPER_ADMIN", "Semua tindakan, termasuk urus pengguna dan peranan."],
  ["ADMIN_STOR", "Pegawai stor: Stok Semasa, Barang Masuk, Barang Keluar, daftar/sunting item."],
  ["PEMBANTU_STOR", "Stok Semasa, Barang Masuk dan Barang Keluar. Tidak boleh daftar item baharu."],
  ["VIEWER", "Staf: lihat Stok Semasa sahaja."]
];

function pageElement(id) {
  return document.getElementById(id);
}

function setPageState(prefix, state, message) {
  const box = pageElement(`${prefix}State`);
  const text = pageElement(`${prefix}StateMessage`);
  if (!box || !text) return;
  box.className = `data-state is-${state}`;
  text.textContent = message;
}

async function apiRequest(path, options = {}) {
  if (!currentSession?.access_token) throw new Error("AUTH_REQUIRED");
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${currentSession.access_token}`,
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
  }
  return { response, data };
}

/* ---------- Tetapan ---------- */

function renderSettings() {
  const user = currentApplicationUser || {};
  pageElement("settingsProfile").innerHTML = [
    ["Nama", user.nama], ["E-mel", user.email], ["Peranan", user.role], ["Status", user.status], ["ID pengguna", user.userId]
  ].map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "—")}</dd></div>`).join("");
  pageElement("settingsRoles").innerHTML = ROLE_DESCRIPTIONS.map(([role, text]) =>
    `<tr${role === user.role ? ' class="is-current"' : ""}><td><b>${escapeHtml(role)}</b></td><td>${escapeHtml(text)}</td></tr>`
  ).join("");
  checkApiHealth();
}

async function checkApiHealth() {
  const target = pageElement("settingsApiStatus");
  target.textContent = "Menyemak…";
  try {
    const response = await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
    const data = await response.json();
    target.textContent = response.ok && data.status === "running"
      ? `Berjalan (${data.environment || "—"})`
      : "Tidak tersedia";
  } catch {
    target.textContent = "Tidak dapat dihubungi";
  }
}

async function revokeAllSessions() {
  const button = pageElement("revokeSessions");
  const confirmBox = pageElement("revokeSessionsConfirm");
  if (!confirmBox.checked) {
    setPageState("settings", "error", "Tandakan pengesahan dahulu.");
    return;
  }
  button.disabled = true;
  setPageState("settings", "loading", "Membatalkan semua sesi…");
  try {
    const { response, data } = await apiRequest("/api/sessions/revoke", { method: "POST" });
    if (response.ok && data.success) {
      setPageState("settings", "success", "Semua sesi dibatalkan. Anda akan dilog keluar.");
      setTimeout(() => signOut(), 1200);
      return;
    }
    const messages = {
      SESSION_REVOCATION_UNAVAILABLE: "Ciri ini belum diaktifkan. Pentadbir perlu tambah lajur SESI_SAH_SELEPAS dalam tab USERS.",
      RATE_LIMITED: "Terlalu banyak cubaan. Cuba lagi sebentar."
    };
    setPageState("settings", "error", messages[data.error] || "Sesi tidak dapat dibatalkan.");
  } catch {
    setPageState("settings", "error", "Sesi tidak dapat dibatalkan. Cuba lagi.");
  } finally {
    button.disabled = false;
    confirmBox.checked = false;
  }
}

registerExtraView("#tetapan", { title: "Tetapan", onShow: () => { pageElement("auditNav").hidden = !canViewAudit() || !canOpenView("#audit"); renderSettings(); } });
registerExtraView("#audit", { title: "Log Audit", canShow: canViewAudit, onShow: loadAudit });
pageElement("auditForm").addEventListener("submit", (event) => { event.preventDefault(); loadAudit(); });
pageElement("revokeSessions").addEventListener("click", revokeAllSessions);
pageElement("settingsLogout").addEventListener("click", () => signOut());

/* ---------- Utiliti bersama ---------- */

const INCREASE_TYPES = new Set(["MASUK", "PELARASAN_TAMBAH", "PULANGAN"]);
const DECREASE_TYPES = new Set(["KELUAR", "PELARASAN_TOLAK", "ROSAK_LUPUS"]);

function currentHash() {
  return window.location.hash;
}

function lowerText(value) {
  return String(value ?? "").toLocaleLowerCase("ms");
}

function numberText(value) {
  return Number(value || 0).toLocaleString("ms-MY", { maximumFractionDigits: 2 });
}

function moneyText(value) {
  return currencyFormatter.format(Number(value || 0));
}

/** Sel CSV selamat: elak suntikan formula Excel/Sheets. */
function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename, header, rows) {
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function fillCategoryOptions(select) {
  const selected = select.value;
  const categories = [...new Set(loadedItems.map((item) => item.kategori).filter(Boolean))].sort(textCollator.compare);
  select.innerHTML = '<option value="">Semua kategori</option>' +
    categories.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  select.value = categories.includes(selected) ? selected : "";
}

function ensureLoaded(needTransactions = false) {
  const token = currentSession?.access_token;
  if (!token) return;
  ensureInventoryData(token);
  if (needTransactions) ensureTransactionsData(token);
}

/* ---------- Stok Semasa ---------- */

function stockRows() {
  const query = lowerText(pageElement("stockSearch").value.trim());
  const category = pageElement("stockCategory").value;
  const status = pageElement("stockStatus").value;
  const includeInactive = pageElement("stockIncludeInactive").checked;
  return loadedItems.map(itemView).filter((view) => {
    const item = view.item;
    if (!includeInactive && String(item.status || "").toUpperCase() !== "AKTIF") return false;
    if (category && item.kategori !== category) return false;
    if (status && view.operationalStatus !== status) return false;
    return !query || [item.itemId, item.namaItem, item.namaItemAsal, item.kategori, item.unit]
      .some((value) => lowerText(value).includes(query));
  }).sort((left, right) => {
    const rank = { HABIS: 0, RENDAH: 1, TERSEDIA: 2 };
    return (rank[left.operationalStatus] ?? 3) - (rank[right.operationalStatus] ?? 3) ||
      textCollator.compare(left.item.namaItem || "", right.item.namaItem || "");
  });
}

function renderStock() {
  if (currentHash() !== "#stok-semasa") return;
  if (!inventoryLoaded) {
    setPageState("stock", "loading", "Memuatkan inventori…");
    ensureLoaded();
    return;
  }
  fillCategoryOptions(pageElement("stockCategory"));
  const rows = stockRows();
  const totalValue = rows.reduce((sum, view) => sum + (view.value.valid ? view.value.value : 0), 0);
  const low = rows.filter((view) => view.operationalStatus === "RENDAH").length;
  const out = rows.filter((view) => view.operationalStatus === "HABIS").length;
  pageElement("stockSummary").innerHTML = [
    ["Item dipaparkan", numberText(rows.length)],
    isStaffView() ? ["Ada stok", numberText(rows.length - out)] : ["Nilai stok", moneyText(totalValue)],
    ["Stok rendah", numberText(low)], ["Habis", numberText(out)]
  ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");
  pageElement("stockRows").innerHTML = rows.length ? rows.map((view) => {
    const item = view.item;
    return `<tr data-item-id="${escapeHtml(item.itemId)}" tabindex="0">
      <td>${escapeHtml(item.itemId)}</td><td><b>${escapeHtml(item.namaItem || item.namaItemAsal || "—")}</b></td>
      <td>${escapeHtml(item.kategori || "—")}</td><td>${escapeHtml(item.unit || "—")}</td>
      <td class="num">${formatNumber(view.stock)}</td><td class="num">${formatNumber(view.minimum)}</td>
      <td><b class="${statusClass(view.operationalStatus)}">${escapeHtml(view.operationalStatus)}</b></td>
      <td class="num">${formatCurrency(view.value)}</td></tr>`;
  }).join("") : '<tr><td colspan="8" class="empty-state">Tiada item sepadan.</td></tr>';
  setPageState("stock", "ready", "");
}

function exportStock() {
  const rows = stockRows().map((view) => [
    view.item.itemId, view.item.namaItem || view.item.namaItemAsal, view.item.kategori, view.item.unit,
    view.stock.valid ? view.stock.value : "", view.minimum.valid ? view.minimum.value : "",
    view.operationalStatus, view.value.valid ? view.value.value : ""
  ]);
  downloadCsv(`stok-semasa-${malaysiaToday()}.csv`,
    ["ITEM_ID", "NAMA_ITEM", "KATEGORI", "UNIT", "STOK_SEMASA", "STOK_MINIMUM", "STATUS_STOK", "NILAI_RM"], rows);
}

/* ---------- Carian ---------- */

function renderSearch() {
  if (currentHash() !== "#carian") return;
  ensureLoaded(true);
  const query = lowerText(pageElement("globalSearch").value.trim());
  const scope = pageElement("globalSearchScope").value;
  const itemsBox = pageElement("searchItemResults");
  const txBox = pageElement("searchTransactionResults");
  if (query.length < 2) {
    pageElement("searchSummary").textContent = "Taip sekurang-kurangnya 2 aksara.";
    itemsBox.innerHTML = "";
    txBox.innerHTML = "";
    return;
  }
  const items = scope === "transaksi" ? [] : loadedItems.filter((item) =>
    [item.itemId, item.namaItem, item.namaItemAsal, item.kategori, item.unit].some((value) => lowerText(value).includes(query)));
  const transactions = scope === "item" ? [] : loadedTransactions.filter((tx) =>
    [tx.transactionId, tx.itemId, tx.itemName, tx.jenis, tx.bahagian, tx.pihakTerlibat, tx.tujuan, tx.catatan, tx.createdByName, tx.createdByEmail]
      .some((value) => lowerText(value).includes(query)));
  pageElement("searchSummary").textContent =
    `${numberText(items.length)} item · ${numberText(transactions.length)} transaksi` +
    (transactionsLoaded ? "" : " (transaksi masih dimuatkan)");
  itemsBox.innerHTML = items.slice(0, 50).map((item) => {
    const view = itemView(item);
    return `<tr data-item-id="${escapeHtml(item.itemId)}" tabindex="0"><td>${escapeHtml(item.itemId)}</td>
      <td><b>${escapeHtml(item.namaItem || item.namaItemAsal || "—")}</b></td><td>${escapeHtml(item.kategori || "—")}</td>
      <td class="num">${formatNumber(view.stock)} ${escapeHtml(item.unit || "")}</td>
      <td><b class="${statusClass(view.operationalStatus)}">${escapeHtml(view.operationalStatus)}</b></td></tr>`;
  }).join("") || '<tr><td colspan="5" class="empty-state">Tiada item.</td></tr>';
  txBox.innerHTML = transactions.slice(0, 50).map((tx) => `<tr data-transaction-id="${escapeHtml(tx.transactionId)}" tabindex="0">
      <td>${escapeHtml(formatTransactionDate(tx.timestamp))}</td><td>${escapeHtml(tx.jenis)}</td>
      <td>${escapeHtml(tx.itemName || tx.itemId)}</td><td class="num">${numberText(tx.kuantiti)}</td>
      <td>${escapeHtml(tx.bahagian || tx.pihakTerlibat || "—")}</td><td>${escapeHtml(tx.status)}</td></tr>`).join("") ||
    '<tr><td colspan="6" class="empty-state">Tiada transaksi.</td></tr>';
}

/* ---------- Laporan ---------- */

let reportTransactions = [];
let reportLoading = false;

function malaysiaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
}

function initReportDates() {
  const from = pageElement("reportFrom");
  const to = pageElement("reportTo");
  if (!to.value) to.value = malaysiaToday();
  if (!from.value) from.value = `${to.value.slice(0, 8)}01`;
}

async function loadReport() {
  if (reportLoading) return;
  initReportDates();
  const from = pageElement("reportFrom").value;
  const to = pageElement("reportTo").value;
  if (!from || !to || from > to) {
    setPageState("report", "error", "Pilih julat tarikh yang sah (tarikh mula sebelum tarikh akhir).");
    return;
  }
  reportLoading = true;
  setPageState("report", "loading", "Menjana laporan…");
  try {
    const params = new URLSearchParams({ from, to, status: "SAH", limit: "5000" });
    const { response, data } = await apiRequest(`/api/transactions?${params}`);
    if (!response.ok || data.success !== true) throw new Error(data.error || "REPORT_FAILED");
    reportTransactions = data.transactions;
    ensureLoaded();
    renderReport();
    setPageState("report", data.matched > data.count ? "error" : "ready",
      data.matched > data.count ? `Hanya ${numberText(data.count)} daripada ${numberText(data.matched)} transaksi dimuatkan. Kecilkan julat tarikh.` : "");
  } catch {
    setPageState("report", "error", "Laporan tidak dapat dijana. Cuba lagi.");
  } finally {
    reportLoading = false;
  }
}

function reportData() {
  const category = pageElement("reportCategory").value;
  const transactions = reportTransactions.filter((tx) => !category || tx.kategori === category);
  const perItem = new Map();
  const perUnit = new Map();
  const totals = { count: transactions.length, inQty: 0, inValue: 0, outQty: 0, outValue: 0 };
  for (const tx of transactions) {
    const jenis = String(tx.jenis || "").toUpperCase();
    const sign = INCREASE_TYPES.has(jenis) ? 1 : DECREASE_TYPES.has(jenis) ? -1 : 0;
    if (!sign) continue;
    const quantity = Number(tx.kuantiti || 0);
    const value = Number(tx.jumlahNilai || 0);
    const row = perItem.get(tx.itemId) || { itemId: tx.itemId, name: tx.itemName, kategori: tx.kategori, unit: tx.unit, inQty: 0, inValue: 0, outQty: 0, outValue: 0 };
    if (sign > 0) { row.inQty += quantity; row.inValue += value; totals.inQty += quantity; totals.inValue += value; }
    else {
      row.outQty += quantity; row.outValue += value; totals.outQty += quantity; totals.outValue += value;
      const unit = tx.bahagian || tx.pihakTerlibat || "Tidak dinyatakan";
      const unitRow = perUnit.get(unit) || { unit, count: 0, qty: 0 };
      unitRow.count += 1; unitRow.qty += quantity;
      perUnit.set(unit, unitRow);
    }
    perItem.set(tx.itemId, row);
  }
  const items = [...perItem.values()].sort((a, b) => (b.inQty + b.outQty) - (a.inQty + a.outQty));
  const units = [...perUnit.values()].sort((a, b) => b.qty - a.qty);
  const perCategory = new Map();
  for (const item of loadedItems) {
    if (category && item.kategori !== category) continue;
    if (String(item.status || "").toUpperCase() !== "AKTIF") continue;
    const view = itemView(item);
    const row = perCategory.get(item.kategori || "—") || { kategori: item.kategori || "—", count: 0, value: 0, low: 0, out: 0 };
    row.count += 1;
    row.value += view.value.valid ? view.value.value : 0;
    if (view.operationalStatus === "RENDAH") row.low += 1;
    if (view.operationalStatus === "HABIS") row.out += 1;
    perCategory.set(row.kategori, row);
  }
  return { totals, items, units, categories: [...perCategory.values()].sort((a, b) => textCollator.compare(a.kategori, b.kategori)) };
}

function renderReport() {
  if (currentHash() !== "#laporan") return;
  fillCategoryOptions(pageElement("reportCategory"));
  const { totals, items, units, categories } = reportData();
  pageElement("reportPeriod").textContent = `${pageElement("reportFrom").value} hingga ${pageElement("reportTo").value}`;
  pageElement("reportSummary").innerHTML = [
    ["Transaksi SAH", numberText(totals.count)],
    ["Kuantiti masuk", numberText(totals.inQty)], ["Nilai masuk", moneyText(totals.inValue)],
    ["Kuantiti keluar", numberText(totals.outQty)]
  ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");
  pageElement("reportItemRows").innerHTML = items.map((row) => `<tr><td>${escapeHtml(row.itemId)}</td><td>${escapeHtml(row.name || "—")}</td>
    <td>${escapeHtml(row.kategori || "—")}</td><td class="num">${numberText(row.inQty)}</td><td class="num">${moneyText(row.inValue)}</td>
    <td class="num">${numberText(row.outQty)}</td><td>${escapeHtml(row.unit || "")}</td></tr>`).join("") ||
    '<tr><td colspan="7" class="empty-state">Tiada pergerakan dalam julat ini.</td></tr>';
  pageElement("reportUnitRows").innerHTML = units.map((row) => `<tr><td>${escapeHtml(row.unit)}</td>
    <td class="num">${numberText(row.count)}</td><td class="num">${numberText(row.qty)}</td></tr>`).join("") ||
    '<tr><td colspan="3" class="empty-state">Tiada Barang Keluar.</td></tr>';
  pageElement("reportCategoryRows").innerHTML = categories.map((row) => `<tr><td>${escapeHtml(row.kategori)}</td>
    <td class="num">${numberText(row.count)}</td><td class="num">${moneyText(row.value)}</td>
    <td class="num">${numberText(row.low)}</td><td class="num">${numberText(row.out)}</td></tr>`).join("") ||
    '<tr><td colspan="5" class="empty-state">Inventori belum dimuatkan.</td></tr>';
}

function exportReport() {
  const { items } = reportData();
  downloadCsv(`laporan-pergerakan-${pageElement("reportFrom").value}-${pageElement("reportTo").value}.csv`,
    ["ITEM_ID", "NAMA_ITEM", "KATEGORI", "UNIT", "KUANTITI_MASUK", "NILAI_MASUK_RM", "KUANTITI_KELUAR"],
    items.map((row) => [row.itemId, row.name, row.kategori, row.unit, row.inQty, row.inValue.toFixed(2), row.outQty]));
}

/* ---------- Permohonan ---------- */

let loadedRequests = [];
let requestsLoadedOnce = false;
let requestSubmitting = false;
let requestAttemptKey = "";

const REQUEST_ERRORS = {
  REQUESTS_SHEET_MISSING: "Modul Permohonan belum diaktifkan: tab REQUESTS tiada atau header tidak lengkap. Hubungi pentadbir.",
  INSUFFICIENT_STOCK: "Stok semasa tidak mencukupi untuk diserahkan.",
  REQUEST_STATUS_CONFLICT: "Status permohonan telah berubah. Senarai dimuat semula.",
  SELF_APPROVAL_NOT_ALLOWED: "Anda tidak boleh meluluskan permohonan sendiri.",
  ROLE_NOT_ALLOWED: "Peranan anda tidak dibenarkan membuat tindakan ini.",
  ITEM_INACTIVE: "Item ini tidak aktif.",
  VALIDATION_ERROR: "Maklumat tidak lengkap atau tidak sah.",
  RATE_LIMITED: "Terlalu banyak permintaan. Cuba lagi sebentar."
};

function canApproveRequests() {
  return ["SUPER_ADMIN", "ADMIN_STOR"].includes(currentApplicationUser?.role);
}

function canIssueRequests() {
  return ["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"].includes(currentApplicationUser?.role);
}

function requestStatusClass(status) {
  return { MENUNGGU: "stock-low", DILULUSKAN: "api-active", DISERAHKAN: "api-active", DITOLAK: "api-inactive", DIBATALKAN: "api-inactive" }[status] || "";
}

function populateRequestItems() {
  const select = pageElement("requestItem");
  const query = lowerText(pageElement("requestItemSearch").value.trim());
  const selected = select.value;
  const items = loadedItems.filter((item) => String(item.status || "").toUpperCase() === "AKTIF" &&
    (!query || [item.itemId, item.namaItem, item.kategori].some((value) => lowerText(value).includes(query))))
    .sort((a, b) => textCollator.compare(a.namaItem || "", b.namaItem || ""));
  select.innerHTML = '<option value="">Pilih item</option>' + items.slice(0, 300).map((item) => {
    const view = itemView(item);
    return `<option value="${escapeHtml(item.itemId)}">${escapeHtml(item.itemId)} — ${escapeHtml(item.namaItem || item.namaItemAsal || "")} (baki ${formatNumber(view.stock)} ${escapeHtml(item.unit || "")})</option>`;
  }).join("");
  if (items.some((item) => item.itemId === selected)) select.value = selected;
}

function requestActions(request) {
  const mine = normalizeEmailText(request.pemohonEmail) === normalizeEmailText(currentApplicationUser?.email);
  const id = escapeHtml(request.requestId);
  const parts = [];
  if (request.status === "MENUNGGU" && canApproveRequests() && (!mine || currentApplicationUser?.role === "SUPER_ADMIN")) {
    parts.push(`<input type="text" maxlength="300" placeholder="Catatan / sebab" data-request-note aria-label="Catatan">`,
      `<button type="button" class="approve-user" data-request-action="approve" data-request-id="${id}">Lulus</button>`,
      `<button type="button" class="reject-user" data-request-action="reject" data-request-id="${id}">Tolak</button>`);
  }
  if ((request.status === "MENUNGGU" && mine) || (request.status === "DILULUSKAN" && (mine || canApproveRequests()))) {
    parts.push(`<button type="button" class="reject-user" data-request-action="cancel" data-request-id="${id}">Batal</button>`);
  }
  if (request.status === "DILULUSKAN" && canIssueRequests()) {
    parts.push(`<input type="text" maxlength="300" placeholder="Catatan penyerahan" data-request-note aria-label="Catatan penyerahan">`, `<button type="button" class="approve-user" data-request-action="issue" data-request-id="${id}">Serah barang</button>`);
  }
  if (request.transactionId) parts.push(`<small>${escapeHtml(request.transactionId)}</small>`);
  return parts.length ? `<div class="user-decision-controls request-controls">${parts.join("")}</div>` : "—";
}

function renderRequests() {
  if (currentHash() !== "#permohonan") return;
  populateRequestItems();
  const filter = pageElement("requestStatusFilter").value;
  const rows = loadedRequests.filter((request) => !filter || request.status === filter);
  const pending = loadedRequests.filter((request) => request.status === "MENUNGGU").length;
  pageElement("requestListTitle").textContent = canIssueRequests() ? "Semua permohonan" : "Permohonan saya";
  pageElement("requestSummary").textContent = `${numberText(rows.length)} permohonan · ${numberText(pending)} menunggu`;
  pageElement("requestRows").innerHTML = rows.map((request) => `<tr>
    <td>${escapeHtml(formatTransactionDate(request.timestamp))}<small>${escapeHtml(request.requestId)}</small></td>
    <td>${escapeHtml(request.pemohonNama || request.pemohonEmail)}<small>${escapeHtml(request.bahagian)}</small></td>
    <td><b>${escapeHtml(request.itemName)}</b><small>${escapeHtml(request.itemId)} · ${escapeHtml(request.tujuan)}</small></td>
    <td class="num">${numberText(request.kuantiti)} ${escapeHtml(request.unit)}</td>
    <td><b class="status-badge ${requestStatusClass(request.status)}">${escapeHtml(request.status)}</b>${request.diluluskanOleh ? `<small>oleh ${escapeHtml(request.diluluskanOleh)}</small>` : ""}${request.catatan ? `<small>${escapeHtml(request.catatan)}</small>` : ""}</td>
    <td>${requestActions(request)}</td></tr>`).join("") ||
    '<tr><td colspan="6" class="empty-state">Tiada permohonan.</td></tr>';
}

function updatePendingStat(pending) {
  const target = pageElement("requestPendingCount");
  if (target) target.textContent = pending === null ? "—" : numberText(pending);
}

async function loadPendingCount() {
  if (!canIssueRequests()) return;
  try {
    const { response, data } = await apiRequest("/api/requests?status=MENUNGGU");
    if (response.ok && data.success) updatePendingStat(data.pending);
  } catch { /* Stat dashboard sahaja. */ }
}

async function loadRequests() {
  setPageState("request", "loading", "Memuatkan permohonan…");
  try {
    const { response, data } = await apiRequest("/api/requests");
    if (!response.ok || data.success !== true) {
      setPageState("request", "error", REQUEST_ERRORS[data.error] || "Permohonan tidak dapat dimuatkan.");
      return;
    }
    loadedRequests = data.requests;
    requestsLoadedOnce = true;
    updatePendingStat(data.scope === "all" ? data.pending : null);
    renderRequests();
    setPageState("request", "ready", "");
  } catch {
    setPageState("request", "error", "Permohonan tidak dapat dimuatkan. Cuba lagi.");
  }
}

async function submitRequest(event) {
  event.preventDefault();
  if (requestSubmitting) return;
  const payload = {
    itemId: pageElement("requestItem").value,
    kuantiti: Number(pageElement("requestQuantity").value),
    bahagian: pageElement("requestUnit").value.trim(),
    tujuan: pageElement("requestPurpose").value.trim(),
    catatan: pageElement("requestNote").value.trim()
  };
  if (!payload.itemId || !(payload.kuantiti > 0) || !payload.bahagian || !payload.tujuan) {
    setPageState("request", "error", "Lengkapkan item, kuantiti, bahagian dan tujuan.");
    return;
  }
  requestSubmitting = true;
  requestAttemptKey ||= crypto.randomUUID();
  pageElement("requestSubmit").disabled = true;
  setPageState("request", "loading", "Menghantar permohonan…");
  try {
    const { response, data } = await apiRequest("/api/requests", {
      method: "POST", headers: { "Idempotency-Key": requestAttemptKey }, body: JSON.stringify(payload)
    });
    if (!response.ok || data.success !== true) {
      setPageState("request", "error", REQUEST_ERRORS[data.error] || "Permohonan tidak dapat dihantar.");
      return;
    }
    requestAttemptKey = "";
    pageElement("requestForm").reset();
    setPageState("request", "success", "Permohonan dihantar. Pentadbir stor akan menyemak.");
    await loadRequests();
    setPageState("request", "success", "Permohonan dihantar. Pentadbir stor akan menyemak.");
  } catch {
    setPageState("request", "error", "Permohonan tidak dapat dihantar. Cuba lagi.");
  } finally {
    requestSubmitting = false;
    pageElement("requestSubmit").disabled = false;
  }
}

async function handleRequestAction(event) {
  const button = event.target.closest("[data-request-action]");
  if (!button || requestSubmitting) return;
  const action = button.dataset.requestAction;
  const row = button.closest("tr");
  const body = { catatan: row.querySelector("[data-request-note]")?.value.trim() || "" };
  if (action === "reject" && body.catatan.length < 3) {
    setPageState("request", "error", "Isi sebab penolakan dalam ruangan catatan.");
    row.querySelector("[data-request-note]")?.focus();
    return;
  }
  requestSubmitting = true;
  document.querySelectorAll("[data-request-action]").forEach((control) => { control.disabled = true; });
  const labels = { approve: "Meluluskan…", reject: "Menolak…", issue: "Merekod penyerahan barang…", cancel: "Membatalkan…" };
  setPageState("request", "loading", labels[action] || "Memproses…");
  try {
    const { response, data } = await apiRequest(`/api/requests/${encodeURIComponent(button.dataset.requestId)}/${action}`, {
      method: "POST", body: JSON.stringify(body)
    });
    const ok = response.ok && data.success === true;
    await loadRequests();
    if (ok && action === "issue") {
      transactionsLoaded = false;
      inventoryLoaded = false;
      ensureLoaded(true);
    }
    const done = { approve: "Permohonan diluluskan.", reject: "Permohonan ditolak.", issue: "Barang diserahkan dan Barang Keluar direkod.", cancel: "Permohonan dibatalkan." };
    setPageState("request", ok ? "success" : "error", ok ? done[action] : (REQUEST_ERRORS[data.error] || "Tindakan tidak dapat disimpan."));
  } catch {
    setPageState("request", "error", "Tindakan tidak dapat disimpan. Cuba lagi.");
  } finally {
    requestSubmitting = false;
    document.querySelectorAll("[data-request-action]").forEach((control) => { control.disabled = false; });
  }
}

/* ---------- Log Audit ---------- */

function canViewAudit() {
  return ["SUPER_ADMIN", "ADMIN_STOR"].includes(currentApplicationUser?.role);
}

function prettyJson(text) {
  if (!text) return "";
  try { return JSON.stringify(JSON.parse(text), null, 1); } catch { return text; }
}

async function loadAudit() {
  setPageState("audit", "loading", "Memuatkan log audit…");
  const params = new URLSearchParams({ limit: "500" });
  const search = pageElement("auditSearch").value.trim();
  const module = pageElement("auditModule").value;
  const from = pageElement("auditFrom").value;
  const to = pageElement("auditTo").value;
  if (search) params.set("search", search);
  if (module) params.set("module", module);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  try {
    const { response, data } = await apiRequest(`/api/audit?${params}`);
    if (!response.ok || data.success !== true) {
      setPageState("audit", "error", data.error === "ROLE_NOT_ALLOWED" ? "Peranan anda tidak dibenarkan melihat log audit." : "Log audit tidak dapat dimuatkan.");
      return;
    }
    const select = pageElement("auditModule");
    select.innerHTML = '<option value="">Semua modul</option>' + data.modules.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
    select.value = data.modules.includes(module) ? module : "";
    pageElement("auditSummary").textContent = `${numberText(data.count)} daripada ${numberText(data.total)} rekod`;
    pageElement("auditRows").innerHTML = data.audits.map((audit) => `<tr>
      <td>${escapeHtml(formatTransactionDate(audit.timestamp))}</td>
      <td>${escapeHtml(audit.userName || "—")}<small>${escapeHtml(audit.userEmail)}</small></td>
      <td><b>${escapeHtml(audit.action)}</b><small>${escapeHtml(audit.module)}</small></td>
      <td>${escapeHtml(audit.recordId)}</td>
      <td>${escapeHtml(audit.catatan || "—")}</td>
      <td>${audit.before || audit.after ? `<details><summary>Lihat</summary>${audit.before ? `<p>Sebelum</p><pre>${escapeHtml(prettyJson(audit.before))}</pre>` : ""}${audit.after ? `<p>Selepas</p><pre>${escapeHtml(prettyJson(audit.after))}</pre>` : ""}</details>` : "—"}</td>
    </tr>`).join("") || '<tr><td colspan="6" class="empty-state">Tiada rekod sepadan.</td></tr>';
    setPageState("audit", "ready", "");
  } catch {
    setPageState("audit", "error", "Log audit tidak dapat dimuatkan. Cuba lagi.");
  }
}

/* ---------- Pendaftaran & acara ---------- */

registerExtraView("#stok-semasa", { title: "Stok Semasa", onShow: renderStock });
registerExtraView("#permohonan", {
  title: "Permohonan",
  onShow: () => { ensureLoaded(); renderRequests(); loadRequests(); }
});
registerExtraView("#carian", { title: "Carian", onShow: renderSearch });
registerExtraView("#laporan", {
  title: "Laporan",
  onShow: () => { initReportDates(); ensureLoaded(); if (!reportTransactions.length) loadReport(); else renderReport(); }
});

["stockSearch", "stockCategory", "stockStatus", "stockIncludeInactive"].forEach((id) =>
  pageElement(id).addEventListener("input", renderStock));
pageElement("stockExport").addEventListener("click", exportStock);
pageElement("requestForm").addEventListener("submit", submitRequest);
pageElement("requestItemSearch").addEventListener("input", populateRequestItems);
pageElement("requestStatusFilter").addEventListener("input", renderRequests);
pageElement("requestRows").addEventListener("click", handleRequestAction);
pageElement("requestForm").addEventListener("input", (event) => { if (event.target.id !== "requestItemSearch") requestAttemptKey = ""; });
["globalSearch", "globalSearchScope"].forEach((id) => pageElement(id).addEventListener("input", renderSearch));
pageElement("reportForm").addEventListener("submit", (event) => { event.preventDefault(); loadReport(); });
pageElement("reportCategory").addEventListener("input", renderReport);
pageElement("reportExport").addEventListener("click", exportReport);
pageElement("reportPrint").addEventListener("click", () => window.print());

function openFromRow(event) {
  if (event.type === "keydown" && event.key !== "Enter") return;
  const itemRow = event.target.closest("[data-item-id]");
  const txRow = event.target.closest("[data-transaction-id]");
  if (itemRow && isStaffView()) return;
  if (itemRow) openItemDetails(itemRow.dataset.itemId, itemRow);
  else if (txRow) openTransactionDetails(txRow.dataset.transactionId, txRow);
}
["stockRows", "searchItemResults", "searchTransactionResults"].forEach((id) => {
  pageElement(id).addEventListener("click", openFromRow);
  pageElement(id).addEventListener("keydown", openFromRow);
});

let pendingCountRequested = false;
document.addEventListener("estor:data", () => {
  if (!pendingCountRequested) { pendingCountRequested = true; loadPendingCount(); }
  pageElement("auditNav").hidden = !canViewAudit() || !canOpenView("#audit");
  const hash = currentHash();
  if (hash === "#stok-semasa") renderStock();
  if (hash === "#carian") renderSearch();
  if (hash === "#laporan") renderReport();
  if (hash === "#permohonan") renderRequests();
});

// Carian di bar atas: Enter membawa ke halaman Carian.
searchInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || !searchInput.value.trim()) return;
  pageElement("globalSearch").value = searchInput.value.trim();
  window.location.hash = "#carian";
});

document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => {
  window.location.hash = button.dataset.go;
  if (button.dataset.go === "#carian") setTimeout(() => pageElement("globalSearch").focus(), 50);
}));

showView(window.location.hash);
