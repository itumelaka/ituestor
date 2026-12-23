"use strict";

const sidebar = document.getElementById("sidebar");
const menuToggle = document.getElementById("menuToggle");
const drawerBackdrop = document.getElementById("drawerBackdrop");
const navLinks = document.querySelectorAll(".nav-link");
const searchInput = document.getElementById("dashboardSearch");
const searchBox = searchInput.closest(".search");
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const API_BASE_URL = LOCAL_HOSTS.has(window.location.hostname)
  ? `${window.location.protocol}//${window.location.hostname}:8787`
  : "https://ituestor-api.itumelaka.workers.dev";
const API_URL = `${API_BASE_URL}/api/items`;
// Client ID OAuth jenis "Web application" daripada Google Cloud Console.
// Mesti sama dengan GOOGLE_CLIENT_ID dalam worker/wrangler.jsonc.
const GOOGLE_CLIENT_ID = "868566462884-unkskc9uis0hhs226s7qq0olu421b8ku.apps.googleusercontent.com";
const SESSION_STORAGE_KEY = "ituestor.session.v1";
const SESSION_EXPIRY_MARGIN_MS = 60 * 1000;
const chartColors = ["#2777c7", "#51a83c", "#ffc313", "#ed4938", "#8a62b8", "#40a5af"];
const itemCategoryPrefixes = {
  "ALAT TULIS": "AT-",
  "BAHAN KIMIA": "BK-",
  "HOUSE HOLD": "HH-",
  "LAIN-LAIN": "LL-"
};
const ITEMS_PER_PAGE = 20;
let loadedItems = [];
let registerPage = 1;
let lastFocusedItem = null;
let openedItemId = "";
let inventoryRequest = null;
let inventoryLoaded = false;
let authClient = null;
let googleButtonRendered = false;
let accessRequest = null;
let accessGranted = false;
let currentSession = null;
let currentApplicationUser = null;
let authRetryMode = "auth";
let incomingAttemptKey = "";
let incomingAttemptFingerprint = "";
let incomingSubmitting = false;
let outgoingAttemptKey = "";
let outgoingAttemptFingerprint = "";
let outgoingSubmitting = false;
let createItemAttemptKey = "";
let createItemAttemptFingerprint = "";
let createItemSubmitting = false;
let createdItemForIncoming = null;
let loadedTransactions = [];
let transactionsRequest = null;
let transactionsLoaded = false;
let openedTransactionId = "";
let lastFocusedTransaction = null;
let cancellationSubmitting = false;
let itemEditSubmitting = false;
let itemLifecycleSubmitting = false;
let loadedUsers = [];
let usersRequest = null;
let usersLoaded = false;
let userDecisionSubmitting = false;

const elements = {
  dataState: document.getElementById("dataState"),
  dataStateMessage: document.getElementById("dataStateMessage"),
  retryData: document.getElementById("retryData"),
  totalItems: document.getElementById("totalItems"),
  knownStockValue: document.getElementById("knownStockValue"),
  lowStockCount: document.getElementById("lowStockCount"),
  outOfStockCount: document.getElementById("outOfStockCount"),
  categoryDonut: document.getElementById("categoryDonut"),
  categoryTotal: document.getElementById("categoryTotal"),
  categoryLegend: document.getElementById("categoryLegend"),
  stockAlertRows: document.getElementById("stockAlertRows"),
  dashboardView: document.getElementById("dashboard"),
  registerView: document.getElementById("daftar-item"),
  incomingView: document.getElementById("barang-masuk"),
  outgoingView: document.getElementById("barang-keluar"),
  transactionView: document.getElementById("transaksi"),
  userManagementView: document.getElementById("pengguna"),
  registerDataState: document.getElementById("registerDataState"),
  registerStateMessage: document.getElementById("registerStateMessage"),
  registerRetry: document.getElementById("registerRetry"),
  openCreateItem: document.getElementById("openCreateItem"),
  createItemPanel: document.getElementById("createItemPanel"),
  closeCreateItem: document.getElementById("closeCreateItem"),
  createItemState: document.getElementById("createItemState"),
  createItemStateMessage: document.getElementById("createItemStateMessage"),
  retryCreateItem: document.getElementById("retryCreateItem"),
  createItemForm: document.getElementById("createItemForm"),
  createItemCategory: document.getElementById("createItemCategory"),
  createItemName: document.getElementById("createItemName"),
  createItemUnit: document.getElementById("createItemUnit"),
  createItemCost: document.getElementById("createItemCost"),
  createItemMinimum: document.getElementById("createItemMinimum"),
  createItemPrefix: document.getElementById("createItemPrefix"),
  createItemSubmit: document.getElementById("createItemSubmit"),
  createItemSuccessActions: document.getElementById("createItemSuccessActions"),
  continueToIncoming: document.getElementById("continueToIncoming"),
  itemSearch: document.getElementById("itemSearch"),
  categoryFilter: document.getElementById("categoryFilter"),
  stockFilter: document.getElementById("stockFilter"),
  apiStatusFilter: document.getElementById("apiStatusFilter"),
  apiStatusFilterLabel: document.getElementById("apiStatusFilterLabel"),
  itemSort: document.getElementById("itemSort"),
  registerSummary: document.getElementById("registerSummary"),
  activeFilters: document.getElementById("activeFilters"),
  itemRows: document.getElementById("itemRows"),
  itemCards: document.getElementById("itemCards"),
  previousPage: document.getElementById("previousPage"),
  nextPage: document.getElementById("nextPage"),
  pageSummary: document.getElementById("pageSummary"),
  itemModal: document.getElementById("itemModal"),
  itemModalTitle: document.getElementById("itemModalTitle"),
  itemDetails: document.getElementById("itemDetails"),
  closeItemModal: document.getElementById("closeItemModal"),
  detailAddStock: document.getElementById("detailAddStock"),
  detailEditItem: document.getElementById("detailEditItem"),
  detailLifecycleItem: document.getElementById("detailLifecycleItem"),
  editItemModal: document.getElementById("editItemModal"),
  closeEditItem: document.getElementById("closeEditItem"),
  editItemTitle: document.getElementById("editItemTitle"),
  editItemState: document.getElementById("editItemState"),
  editItemStateMessage: document.getElementById("editItemStateMessage"),
  editItemReadonly: document.getElementById("editItemReadonly"),
  editItemForm: document.getElementById("editItemForm"),
  editItemName: document.getElementById("editItemName"),
  editItemUnit: document.getElementById("editItemUnit"),
  editItemCost: document.getElementById("editItemCost"),
  editItemMinimum: document.getElementById("editItemMinimum"),
  editItemBack: document.getElementById("editItemBack"),
  editItemSubmit: document.getElementById("editItemSubmit"),
  itemLifecycleModal: document.getElementById("itemLifecycleModal"),
  closeItemLifecycle: document.getElementById("closeItemLifecycle"),
  itemLifecycleTitle: document.getElementById("itemLifecycleTitle"),
  itemLifecycleWarning: document.getElementById("itemLifecycleWarning"),
  itemLifecycleState: document.getElementById("itemLifecycleState"),
  itemLifecycleStateMessage: document.getElementById("itemLifecycleStateMessage"),
  itemLifecycleForm: document.getElementById("itemLifecycleForm"),
  itemLifecycleReason: document.getElementById("itemLifecycleReason"),
  itemLifecycleBack: document.getElementById("itemLifecycleBack"),
  itemLifecycleSubmit: document.getElementById("itemLifecycleSubmit"),
  authGate: document.getElementById("authGate"),
  authState: document.getElementById("authState"),
  authStateMessage: document.getElementById("authStateMessage"),
  googleLogin: document.getElementById("googleLogin"),
  authRetry: document.getElementById("authRetry"),
  authLogout: document.getElementById("authLogout"),
  userProfile: document.getElementById("userProfile"),
  userAvatarFallback: document.getElementById("userAvatarFallback"),
  userAvatarImage: document.getElementById("userAvatarImage"),
  userName: document.getElementById("userName"),
  userEmail: document.getElementById("userEmail"),
  logoutButton: document.getElementById("logoutButton"),
  userManagementNav: document.getElementById("userManagementNav"),
  userManagementState: document.getElementById("userManagementState"),
  userManagementStateMessage: document.getElementById("userManagementStateMessage"),
  retryUsers: document.getElementById("retryUsers"),
  userManagementSummary: document.getElementById("userManagementSummary"),
  userManagementRows: document.getElementById("userManagementRows"),
  userManagementCards: document.getElementById("userManagementCards"),
  quickBarangMasuk: document.getElementById("quickBarangMasuk"),
  quickBarangKeluar: document.getElementById("quickBarangKeluar"),
  incomingState: document.getElementById("incomingState"),
  incomingStateMessage: document.getElementById("incomingStateMessage"),
  retryIncoming: document.getElementById("retryIncoming"),
  incomingForm: document.getElementById("incomingForm"),
  incomingItemSearch: document.getElementById("incomingItemSearch"),
  incomingItem: document.getElementById("incomingItem"),
  incomingItemSummary: document.getElementById("incomingItemSummary"),
  registerMissingItem: document.getElementById("registerMissingItem"),
  incomingQuantity: document.getElementById("incomingQuantity"),
  incomingUnitCost: document.getElementById("incomingUnitCost"),
  incomingNotes: document.getElementById("incomingNotes"),
  incomingTotal: document.getElementById("incomingTotal"),
  incomingSubmit: document.getElementById("incomingSubmit"),
  outgoingState: document.getElementById("outgoingState"),
  outgoingStateMessage: document.getElementById("outgoingStateMessage"),
  retryOutgoing: document.getElementById("retryOutgoing"),
  outgoingForm: document.getElementById("outgoingForm"),
  outgoingItemSearch: document.getElementById("outgoingItemSearch"),
  outgoingItem: document.getElementById("outgoingItem"),
  outgoingItemSummary: document.getElementById("outgoingItemSummary"),
  outgoingQuantity: document.getElementById("outgoingQuantity"),
  outgoingRecipient: document.getElementById("outgoingRecipient"),
  outgoingDepartment: document.getElementById("outgoingDepartment"),
  outgoingPurpose: document.getElementById("outgoingPurpose"),
  outgoingNotes: document.getElementById("outgoingNotes"),
  outgoingBalance: document.getElementById("outgoingBalance"),
  outgoingSubmit: document.getElementById("outgoingSubmit"),
  todayTransactionCount: document.getElementById("todayTransactionCount"),
  recentTransactionRows: document.getElementById("recentTransactionRows"),
  transactionState: document.getElementById("transactionState"),
  transactionStateMessage: document.getElementById("transactionStateMessage"),
  retryTransactions: document.getElementById("retryTransactions"),
  transactionSearch: document.getElementById("transactionSearch"),
  transactionStatusFilter: document.getElementById("transactionStatusFilter"),
  transactionTypeFilter: document.getElementById("transactionTypeFilter"),
  transactionSummary: document.getElementById("transactionSummary"),
  transactionRows: document.getElementById("transactionRows"),
  transactionCards: document.getElementById("transactionCards"),
  transactionModal: document.getElementById("transactionModal"),
  transactionModalTitle: document.getElementById("transactionModalTitle"),
  transactionDetails: document.getElementById("transactionDetails"),
  closeTransactionModal: document.getElementById("closeTransactionModal"),
  cancelTransactionButton: document.getElementById("cancelTransactionButton"),
  cancelTransactionModal: document.getElementById("cancelTransactionModal"),
  closeCancelTransaction: document.getElementById("closeCancelTransaction"),
  cancelTransactionForm: document.getElementById("cancelTransactionForm"),
  cancelTransactionReason: document.getElementById("cancelTransactionReason"),
  cancelTransactionState: document.getElementById("cancelTransactionState"),
  cancelTransactionStateMessage: document.getElementById("cancelTransactionStateMessage"),
  cancelTransactionBack: document.getElementById("cancelTransactionBack"),
  confirmCancelTransaction: document.getElementById("confirmCancelTransaction")
};

const currencyFormatter = new Intl.NumberFormat("ms-MY", {
  style: "currency", currency: "MYR", minimumFractionDigits: 2
});
const textCollator = new Intl.Collator("ms", { sensitivity: "base", numeric: true });

function numericValue(value, fieldName, item) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    console.warn(`Nilai ${fieldName} tidak sah untuk item ${item.itemId || "(tanpa ID)"}; 0 digunakan untuk pengiraan paparan.`);
    return 0;
  }
  return number;
}

function parsedNumber(value, fieldName, item) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    console.warn(`Nilai ${fieldName} tidak sah untuk item ${item.itemId || "(tanpa ID)"}; nilai tidak dipaparkan.`);
    return { valid: false, value: 0 };
  }
  return { valid: true, value: number };
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

function setDataState(state, message) {
  elements.dataState.className = `data-state is-${state}`;
  elements.dataStateMessage.textContent = message;
  elements.retryData.hidden = state !== "error";
}

function setRegisterState(state, message) {
  elements.registerDataState.className = `data-state is-${state}`;
  elements.registerStateMessage.textContent = message;
  elements.registerRetry.hidden = state !== "error";
}

function setIncomingState(state, message, retry = false) {
  elements.incomingState.className = `data-state is-${state}`;
  elements.incomingStateMessage.textContent = message;
  elements.retryIncoming.hidden = !retry;
}

function setOutgoingState(state, message, retry = false) {
  elements.outgoingState.className = `data-state is-${state}`;
  elements.outgoingStateMessage.textContent = message;
  elements.retryOutgoing.hidden = !retry;
}

function setCreateItemState(state, message, retry = false) {
  elements.createItemState.className = `data-state is-${state}`;
  elements.createItemStateMessage.textContent = message;
  elements.retryCreateItem.hidden = !retry;
}

function setTransactionState(state, message, retry = false) {
  elements.transactionState.className = `data-state is-${state}`;
  elements.transactionStateMessage.textContent = message;
  elements.retryTransactions.hidden = !retry;
}

function setCancellationState(state, message) {
  elements.cancelTransactionState.className = `data-state is-${state}`;
  elements.cancelTransactionStateMessage.textContent = message;
}

function setUserManagementState(state, message, retry = false) {
  elements.userManagementState.className = `data-state is-${state}`;
  elements.userManagementStateMessage.textContent = message;
  elements.retryUsers.hidden = !retry;
}

// Menu ringkas ikut peranan. SUPER_ADMIN (tiada dalam senarai) nampak semua menu.
// Untuk buka menu lain kepada sesuatu peranan, tambah hash halaman di sini sahaja.
const SIMPLE_HOME = "#stok-semasa";
const ROLE_VIEWS = {
  ADMIN_STOR: [SIMPLE_HOME, "#barang-masuk", "#barang-keluar", "#daftar-item"],
  PEMBANTU_STOR: [SIMPLE_HOME, "#barang-masuk", "#barang-keluar", "#daftar-item"],
  VIEWER: [SIMPLE_HOME]
};

function canOpenView(hash) {
  const allowed = ROLE_VIEWS[currentApplicationUser?.role];
  return !allowed || allowed.includes(hash || "#dashboard");
}

function isStaffView() {
  return currentApplicationUser?.role === "VIEWER";
}

function canCreateItem() {
  return ["SUPER_ADMIN", "ADMIN_STOR"].includes(currentApplicationUser?.role);
}

function canAddStock() {
  return ["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"].includes(currentApplicationUser?.role);
}

function canManageItems() {
  return ["SUPER_ADMIN", "ADMIN_STOR"].includes(currentApplicationUser?.role);
}

function canCancelTransactions() {
  return ["SUPER_ADMIN", "ADMIN_STOR"].includes(currentApplicationUser?.role);
}

function canManageUsers() {
  return currentApplicationUser?.role === "SUPER_ADMIN";
}

function itemNumbers(item) {
  return {
    initialStock: numericValue(item.stokAwal, "stokAwal", item),
    incoming: numericValue(item.jumlahMasuk, "jumlahMasuk", item),
    outgoing: numericValue(item.jumlahKeluar, "jumlahKeluar", item),
    stock: numericValue(item.stokSemasa, "stokSemasa", item),
    minimum: numericValue(item.stokMinimum, "stokMinimum", item),
    cost: numericValue(item.kosSeunit, "kosSeunit", item),
    currentValue: numericValue(item.nilaiStokSemasa, "nilaiStokSemasa", item)
  };
}

function renderStockAlerts(items) {
  const alerts = items.map((item) => ({ item, ...itemNumbers(item) }))
    .filter(({ item }) => item.statusStok === "HABIS" || item.statusStok === "RENDAH");

  if (!alerts.length) {
    const searching = searchInput.value.trim();
    elements.stockAlertRows.innerHTML = `<tr><td colspan="4" class="empty-state">${
      searching ? "Tiada item stok rendah atau habis sepadan dengan carian." :
        "Tiada item stok rendah atau habis berdasarkan stok semasa dan stok minimum."
    }</td></tr>`;
    return;
  }

  elements.stockAlertRows.innerHTML = alerts.map(({ item, stock }) => {
    const out = stock <= 0;
    return `<tr><td>${escapeHtml(item.namaItem || item.itemId || "—")}</td><td>${escapeHtml(item.kategori || "—")}</td><td>${escapeHtml(stock)}</td><td><b class="${out ? "status-out" : "status-low"}">${out ? "HABIS" : "RENDAH"}</b></td></tr>`;
  }).join("");
}

function renderCategories(items) {
  const counts = new Map();
  items.forEach((item) => {
    const category = String(item.kategori ?? "").trim();
    if (category) counts.set(category, (counts.get(category) || 0) + 1);
  });
  const total = items.length;
  let cursor = 0;
  const stops = [];
  [...counts.entries()].forEach(([, count], index) => {
    const end = total ? cursor + (count / total * 100) : cursor;
    stops.push(`${chartColors[index % chartColors.length]} ${cursor}% ${end}%`);
    cursor = end;
  });
  elements.categoryDonut.style.background = stops.length ? `conic-gradient(${stops.join(",")})` : "#ddd5cb";
  elements.categoryDonut.setAttribute("aria-label", `Carta ${total} item mengikut kategori`);
  elements.categoryTotal.textContent = total.toLocaleString("ms-MY");
  elements.categoryLegend.innerHTML = counts.size ? [...counts.entries()].map(([category, count], index) => {
    const percentage = total ? (count / total * 100).toLocaleString("ms-MY", { maximumFractionDigits: 1 }) : "0";
    return `<li><i class="dot" style="background:${chartColors[index % chartColors.length]}"></i><span>${escapeHtml(category)}<strong>${count} (${percentage}%)</strong></span></li>`;
  }).join("") : '<li class="empty-state">Tiada kategori untuk dipaparkan.</li>';
}

function renderDashboard(items, apiCount) {
  const metrics = items.map((item) => ({ item, ...itemNumbers(item) }));
  const knownValue = metrics.reduce((sum, entry) => sum + entry.currentValue, 0);
  const low = metrics.filter(({ item }) => item.statusStok === "RENDAH").length;
  const out = metrics.filter(({ item }) => item.statusStok === "HABIS").length;

  elements.totalItems.textContent = numericValue(apiCount, "count", { itemId: "respons API" }).toLocaleString("ms-MY");
  elements.knownStockValue.textContent = new Intl.NumberFormat("ms-MY", {
    style: "currency", currency: "MYR", minimumFractionDigits: 2
  }).format(knownValue);
  elements.lowStockCount.textContent = low.toLocaleString("ms-MY");
  elements.outOfStockCount.textContent = out.toLocaleString("ms-MY");
  renderCategories(items);
  renderStockAlerts(items);
}

function transactionNumber(value, fieldName, transaction) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    console.warn(`Nilai ${fieldName} tidak sah untuk transaksi ${transaction.transactionId || "(tanpa ID)"}; nilai tidak dipaparkan.`);
    return { valid: false, value: 0 };
  }
  return { valid: true, value: number };
}

function formatTransactionDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value || "—";
  return new Intl.DateTimeFormat("ms-MY", {
    timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium", timeStyle: "short"
  }).format(date);
}

function transactionStatusClass(status) {
  if (status === "DIBATALKAN") return "transaction-status-cancelled";
  if (status === "SAH") return "transaction-status-valid";
  return "";
}

function renderRecentTransactions() {
  const recent = loadedTransactions.filter((transaction) => transaction.status === "SAH").slice(0, 5);
  if (!recent.length) {
    elements.recentTransactionRows.innerHTML = '<tr><td colspan="5" class="empty-state">Tiada transaksi SAH terkini.</td></tr>';
    return;
  }
  elements.recentTransactionRows.innerHTML = recent.map((transaction) => {
    const quantity = transactionNumber(transaction.kuantiti, "kuantiti", transaction);
    return `<tr><td>${escapeHtml(formatTransactionDate(transaction.timestamp))}</td><td>${escapeHtml(transaction.jenis || "—")}</td><td>${escapeHtml(transaction.itemName || transaction.itemId || "Item tidak tersedia")}</td><td>${formatNumber(quantity)}</td><td>${escapeHtml(transaction.createdByName || transaction.createdByEmail || "—")}</td></tr>`;
  }).join("");
}

function filteredTransactions() {
  const query = elements.transactionSearch.value.trim().toLocaleLowerCase("ms");
  const status = elements.transactionStatusFilter.value;
  const type = elements.transactionTypeFilter.value;
  return loadedTransactions.filter((transaction) => {
    const matchesSearch = !query || [
      transaction.transactionId, transaction.itemId, transaction.itemName,
      transaction.kategori, transaction.unit, transaction.createdByName,
      transaction.createdByEmail, transaction.catatan
    ].some((value) => String(value ?? "").toLocaleLowerCase("ms").includes(query));
    return matchesSearch && (!status || transaction.status === status) &&
      (!type || transaction.jenis === type);
  });
}

function renderTransactionRecord(transaction, card = false) {
  const id = escapeHtml(transaction.transactionId || "—");
  const item = escapeHtml(transaction.itemName || transaction.itemId || "Item tidak tersedia");
  const itemId = escapeHtml(transaction.itemId || "—");
  const type = escapeHtml(transaction.jenis || "—");
  const status = escapeHtml(transaction.status || "—");
  const quantity = transactionNumber(transaction.kuantiti, "kuantiti", transaction);
  const amount = transactionNumber(transaction.jumlahNilai, "jumlahNilai", transaction);
  const creator = escapeHtml(transaction.createdByName || transaction.createdByEmail || "—");
  const date = escapeHtml(formatTransactionDate(transaction.timestamp));
  const badgeClass = transactionStatusClass(transaction.status);
  if (card) {
    return `<article class="item-card"><button class="transaction-card-details" type="button" data-transaction-id="${id}" aria-label="Lihat transaksi ${id}">
      <span class="item-card-head"><span><small>${id}</small><h3>${item}</h3></span><b class="status-badge ${badgeClass}">${status}</b></span>
      <span class="item-card-grid"><span>Tarikh<strong>${date}</strong></span><span>Item ID<strong>${itemId}</strong></span><span>Jenis<strong>${type}</strong></span><span>Kuantiti<strong>${formatNumber(quantity)}</strong></span><span>Jumlah nilai<strong>${formatCurrency(amount)}</strong></span><span>Dicipta oleh<strong>${creator}</strong></span></span>
    </button></article>`;
  }
  return `<tr tabindex="0" data-transaction-id="${id}" aria-label="Lihat transaksi ${id}"><td>${id}</td><td>${date}</td><td>${item}<small class="table-subline">${itemId}</small></td><td>${type}</td><td class="number-cell">${formatNumber(quantity)}</td><td class="money">${formatCurrency(amount)}</td><td>${creator}</td><td><b class="status-badge ${badgeClass}">${status}</b></td></tr>`;
}

function populateTransactionTypes() {
  const current = elements.transactionTypeFilter.value;
  const types = [...new Set(loadedTransactions.map((transaction) => transaction.jenis).filter(Boolean))].sort(textCollator.compare);
  elements.transactionTypeFilter.innerHTML = '<option value="">Semua jenis</option>' +
    types.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  if (types.includes(current)) elements.transactionTypeFilter.value = current;
}

function renderTransactions() {
  const matches = filteredTransactions();
  elements.transactionSummary.textContent = loadedTransactions.length
    ? `${matches.length.toLocaleString("ms-MY")} daripada ${loadedTransactions.length.toLocaleString("ms-MY")} transaksi`
    : "0 transaksi";
  if (!loadedTransactions.length) {
    elements.transactionRows.innerHTML = '<tr><td colspan="8" class="empty-state">Tiada transaksi tersedia.</td></tr>';
    elements.transactionCards.innerHTML = '<p class="empty-state">Tiada transaksi tersedia.</p>';
    return;
  }
  if (!matches.length) {
    const message = "Tiada transaksi sepadan dengan carian atau penapis semasa.";
    elements.transactionRows.innerHTML = `<tr><td colspan="8" class="empty-state">${message}</td></tr>`;
    elements.transactionCards.innerHTML = `<p class="empty-state">${message}</p>`;
    return;
  }
  elements.transactionRows.innerHTML = matches.map((transaction) => renderTransactionRecord(transaction)).join("");
  elements.transactionCards.innerHTML = matches.map((transaction) => renderTransactionRecord(transaction, true)).join("");
}

function renderTransactionDetails(transaction) {
  const quantity = transactionNumber(transaction.kuantiti, "kuantiti", transaction);
  const cost = transactionNumber(transaction.kosSeunit, "kosSeunit", transaction);
  const amount = transactionNumber(transaction.jumlahNilai, "jumlahNilai", transaction);
  const fields = [
    ["ID transaksi", transaction.transactionId], ["Tarikh dan masa", formatTransactionDate(transaction.timestamp)],
    ["Item ID", transaction.itemId], ["Nama item", transaction.itemName], ["Kategori", transaction.kategori],
    ["Unit", transaction.unit], ["Jenis", transaction.jenis], ["Kuantiti", formatNumber(quantity)],
    ["Kos seunit", formatCurrency(cost)], ["Jumlah nilai", formatCurrency(amount)],
    ["Pihak terlibat", transaction.pihakTerlibat || "—"], ["Bahagian", transaction.bahagian || "—"],
    ["Tujuan", transaction.tujuan || "—"], ["Catatan", transaction.catatan || "—"],
    ["Dicipta oleh", transaction.createdByName || "—"], ["E-mel pencipta", transaction.createdByEmail || "—"],
    ["Status", transaction.status]
  ];
  elements.transactionModalTitle.textContent = transaction.transactionId || "Butiran transaksi";
  elements.transactionDetails.innerHTML = fields.map(([label, value], index) =>
    `<div class="${[3, 13].includes(index) ? "detail-wide" : ""}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value ?? "—")}</dd></div>`
  ).join("");
  elements.cancelTransactionButton.hidden = !(transaction.status === "SAH" && canCancelTransactions());
  elements.cancelTransactionButton.dataset.transactionId = transaction.transactionId || "";
}

function openTransactionDetails(transactionId, trigger) {
  const transaction = loadedTransactions.find((candidate) => candidate.transactionId === transactionId);
  if (!transaction) return;
  renderTransactionDetails(transaction);
  openedTransactionId = transactionId;
  lastFocusedTransaction = trigger;
  elements.transactionModal.hidden = false;
  document.body.style.overflow = "hidden";
  elements.closeTransactionModal.focus();
}

function closeTransactionDetails() {
  if (elements.transactionModal.hidden) return;
  elements.transactionModal.hidden = true;
  openedTransactionId = "";
  loadedUsers = [];
  usersRequest = null;
  usersLoaded = false;
  document.body.style.overflow = "";
  if (lastFocusedTransaction) lastFocusedTransaction.focus();
}

function openCancellationDialog() {
  if (!canCancelTransactions() || !openedTransactionId) return;
  elements.cancelTransactionReason.value = "";
  setCancellationState("ready", "");
  elements.cancelTransactionModal.hidden = false;
  elements.cancelTransactionReason.focus();
}

function closeCancellationDialog() {
  if (cancellationSubmitting) return;
  elements.cancelTransactionModal.hidden = true;
  setCancellationState("ready", "");
  elements.cancelTransactionButton.focus();
}

function cancellationErrorMessage(status, code) {
  if (status === 401) return "Sesi anda telah tamat. Log keluar dan masuk semula.";
  const messages = {
    ROLE_NOT_ALLOWED: "Peranan anda tidak dibenarkan membatalkan transaksi.",
    TRANSACTION_NOT_FOUND: "Transaksi tidak ditemui.",
    TRANSACTION_ALREADY_CANCELLED: "Transaksi ini telah dibatalkan oleh permintaan terdahulu.",
    INSUFFICIENT_STOCK: "Tidak boleh dibatalkan: sebahagian stok ini telah dikeluarkan. Batalkan Barang Keluar berkaitan dahulu.",
    TRANSACTION_NOT_CANCELLABLE: "Status transaksi ini tidak boleh dibatalkan.",
    CANCELLATION_CONFLICT: "Transaksi berubah ketika pembatalan diproses. Muat semula dan semak statusnya.",
    VALIDATION_ERROR: "Masukkan sebab pembatalan sekurang-kurangnya 5 aksara.",
    WRITE_FAILED: "Pembatalan belum dapat disahkan. Cuba semula dengan sebab yang sama."
  };
  return messages[code] || "Transaksi tidak dapat dibatalkan buat masa ini.";
}

async function submitCancellation(event) {
  event.preventDefault();
  if (cancellationSubmitting || !accessGranted || !openedTransactionId) return;
  if (!elements.cancelTransactionForm.reportValidity()) return;
  if (!canCancelTransactions()) {
    setCancellationState("error", "Peranan anda tidak dibenarkan membatalkan transaksi.");
    return;
  }
  const { data, error } = await authClient.auth.getSession();
  if (error || !data.session?.access_token) {
    showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
    return;
  }
  cancellationSubmitting = true;
  elements.confirmCancelTransaction.disabled = true;
  elements.confirmCancelTransaction.textContent = "Sedang membatalkan…";
  setCancellationState("loading", "Mengemas kini status dan merekod audit…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/transactions/${encodeURIComponent(openedTransactionId)}/cancel`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ sebab: elements.cancelTransactionReason.value.trim() })
    });
    let result = {};
    try { result = await response.json(); } catch { /* Gunakan mesej selamat lalai. */ }
    if (response.status === 401) {
      showAccessGate(cancellationErrorMessage(response.status, result.error), "logout");
      return;
    }
    if (!response.ok || result.success !== true) {
      setCancellationState("error", cancellationErrorMessage(response.status, result.error));
      if (response.status === 409) await refreshTransactionsData();
      return;
    }
    elements.cancelTransactionModal.hidden = true;
    await Promise.all([refreshTransactionsData(), refreshInventoryData()]);
    setTransactionState("success", `${result.replayed ? "Pembatalan disahkan semula" : "Transaksi berjaya dibatalkan"}: ${result.transaction?.transactionId || openedTransactionId}.`);
  } catch {
    setCancellationState("error", "Sambungan terputus. Cuba semula dengan sebab yang sama untuk mengesahkan pembatalan.");
  } finally {
    cancellationSubmitting = false;
    elements.confirmCancelTransaction.disabled = false;
    elements.confirmCancelTransaction.textContent = "Sahkan Pembatalan";
  }
}

function filterItems() {
  const query = searchInput.value.trim().toLocaleLowerCase("ms");
  if (!query) return loadedItems;
  return loadedItems.filter((item) => [item.itemId, item.namaItem, item.kategori, item.unit]
    .some((value) => String(value ?? "").toLocaleLowerCase("ms").includes(query)));
}

function stockStatus(stock, minimum) {
  if (!stock.valid || !minimum.valid) return "—";
  if (stock.value <= 0) return "HABIS";
  if (stock.value <= minimum.value) return "RENDAH";
  return "TERSEDIA";
}

function itemView(item) {
  const initialStock = parsedNumber(item.stokAwal, "stokAwal", item);
  const incoming = parsedNumber(item.jumlahMasuk, "jumlahMasuk", item);
  const outgoing = parsedNumber(item.jumlahKeluar, "jumlahKeluar", item);
  const stock = parsedNumber(item.stokSemasa, "stokSemasa", item);
  const minimum = parsedNumber(item.stokMinimum, "stokMinimum", item);
  const cost = parsedNumber(item.kosSeunit, "kosSeunit", item);
  const value = parsedNumber(item.nilaiStokSemasa, "nilaiStokSemasa", item);
  const apiStockStatus = ["HABIS", "RENDAH", "TERSEDIA"].includes(item.statusStok)
    ? item.statusStok
    : stockStatus(stock, minimum);
  return {
    item, initialStock, incoming, outgoing, stock, minimum, cost, value,
    operationalStatus: apiStockStatus
  };
}

function formatNumber(number) {
  return number.valid ? number.value.toLocaleString("ms-MY", { maximumFractionDigits: 2 }) : "—";
}

function formatCurrency(number) {
  return number.valid ? currencyFormatter.format(number.value) : "—";
}

function statusClass(status) {
  if (status === "TERSEDIA") return "status-in";
  if (status === "RENDAH") return "status-low";
  if (status === "HABIS") return "status-out";
  return "";
}

function populateRegisterFilters() {
  const categories = [...new Set(loadedItems.map((item) => String(item.kategori ?? "").trim()).filter(Boolean))]
    .sort(textCollator.compare);
  const statuses = [...new Set(loadedItems.map((item) => String(item.status ?? "").trim()).filter(Boolean))]
    .sort(textCollator.compare);
  elements.categoryFilter.innerHTML = '<option value="">Semua kategori</option>' +
    categories.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  elements.apiStatusFilter.innerHTML = '<option value="">Semua status</option>' +
    statuses.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  elements.apiStatusFilterLabel.hidden = statuses.length === 0;
}

function activeIncomingItems() {
  return loadedItems.filter((item) => String(item.status ?? "").trim().toUpperCase() === "AKTIF");
}

function matchingIncomingItems() {
  const query = elements.incomingItemSearch.value.trim().toLocaleLowerCase("ms");
  return activeIncomingItems().filter((item) => !query ||
    [item.itemId, item.namaItem, item.namaItemAsal, item.kategori, item.unit].some((value) =>
      String(value ?? "").toLocaleLowerCase("ms").includes(query)));
}

function populateIncomingItems() {
  const selected = elements.incomingItem.value;
  const query = elements.incomingItemSearch.value.trim().toLocaleLowerCase("ms");
  const matches = matchingIncomingItems();
  elements.incomingItem.innerHTML = '<option value="">Pilih item</option>' +
    matches.map((item) => `<option value="${escapeHtml(item.itemId)}">${escapeHtml(item.itemId)} — ${escapeHtml(item.namaItem || item.namaItemAsal || "Tanpa nama")}</option>`).join("");
  if (matches.some((item) => String(item.itemId) === selected)) {
    elements.incomingItem.value = selected;
  }
  const missing = Boolean(query) && matches.length === 0;
  elements.registerMissingItem.hidden = !missing || !canCreateItem();
  updateIncomingItemSummary();
}

function selectedIncomingItem() {
  return loadedItems.find((item) => String(item.itemId) === elements.incomingItem.value);
}

function updateIncomingItemSummary() {
  const item = selectedIncomingItem();
  if (!item) {
    const query = elements.incomingItemSearch.value.trim();
    const matches = matchingIncomingItems();
    elements.incomingItemSummary.textContent = query
      ? matches.length
        ? `${matches.length} item ditemui. Pilih item daripada senarai.`
        : `Item tidak ditemui: ${query}`
      : activeIncomingItems().length
        ? "Pilih item aktif daripada inventori."
        : "Tiada item aktif tersedia.";
    return;
  }
  elements.registerMissingItem.hidden = true;
  const view = itemView(item);
  elements.incomingItemSummary.textContent =
    `${item.itemId} · ${item.namaItem || item.namaItemAsal || "Tanpa nama"} · ${item.kategori || "Tiada kategori"} · ${item.unit || "Tiada unit"} · Stok semasa ${formatNumber(view.stock)} · Kos rujukan ${formatCurrency(view.cost)}`;
  if (!elements.incomingUnitCost.value && view.cost.valid) {
    elements.incomingUnitCost.value = view.cost.value.toFixed(2);
  }
}

function incomingPayload() {
  return {
    itemId: elements.incomingItem.value,
    kuantiti: Number(elements.incomingQuantity.value),
    kosSeunit: Number(elements.incomingUnitCost.value),
    catatan: elements.incomingNotes.value.trim()
  };
}

function incomingFingerprint() {
  const payload = incomingPayload();
  return JSON.stringify(payload);
}

function markIncomingMaterialChange() {
  const fingerprint = incomingFingerprint();
  if (incomingAttemptFingerprint && fingerprint !== incomingAttemptFingerprint) {
    incomingAttemptKey = "";
    incomingAttemptFingerprint = "";
  }
  const quantity = Number(elements.incomingQuantity.value);
  const cost = Number(elements.incomingUnitCost.value);
  const total = Number.isFinite(quantity) && Number.isFinite(cost) && quantity > 0 && cost >= 0
    ? quantity * cost
    : 0;
  elements.incomingTotal.textContent = currencyFormatter.format(total);
  if (!incomingSubmitting) setIncomingState("ready", "");
}

function incomingErrorMessage(status, code) {
  const messages = {
    VALIDATION_ERROR: "Semak semua medan wajib dan nilai nombor sebelum menghantar.",
    INVALID_JSON: "Maklumat transaksi tidak dapat dibaca.",
    INVALID_IDEMPOTENCY_KEY: "Cubaan ini tidak mempunyai pengecam selamat. Muat semula halaman dan cuba lagi.",
    IDEMPOTENCY_CONFLICT: "Cubaan yang sama telah digunakan untuk maklumat berbeza. Ubah borang dan cuba lagi.",
    ITEM_NOT_FOUND: "Item yang dipilih tidak lagi ditemui.",
    ITEM_INACTIVE: "Item yang dipilih tidak lagi aktif.",
    ROLE_NOT_ALLOWED: "Peranan anda tidak dibenarkan merekod Barang Masuk.",
    WRITE_FAILED: "Transaksi belum dapat disahkan tersimpan. Cuba hantar semula tanpa mengubah borang."
  };
  if (status === 401) return "Sesi anda telah tamat. Log keluar dan masuk semula.";
  return messages[code] || "Transaksi tidak dapat disimpan buat masa ini.";
}

async function submitIncomingTransaction(event) {
  if (event) event.preventDefault();
  if (incomingSubmitting || !accessGranted) return;
  if (!["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"].includes(currentApplicationUser?.role)) {
    setIncomingState("error", "Peranan anda tidak dibenarkan merekod Barang Masuk.");
    return;
  }
  if (!elements.incomingForm.reportValidity()) return;

  let session;
  try {
    const result = await authClient.auth.getSession();
    if (result.error || !result.data.session?.access_token) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return;
    }
    session = result.data.session;
  } catch {
    setIncomingState("error", "Sesi tidak dapat disemak. Cuba lagi.", true);
    return;
  }

  const payload = incomingPayload();
  const fingerprint = JSON.stringify(payload);
  if (!incomingAttemptKey || incomingAttemptFingerprint !== fingerprint) {
    incomingAttemptKey = crypto.randomUUID();
    incomingAttemptFingerprint = fingerprint;
  }

  incomingSubmitting = true;
  elements.incomingSubmit.disabled = true;
  elements.incomingSubmit.textContent = "Sedang menyimpan…";
  setIncomingState("loading", "Merekod transaksi dan audit…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/transactions/in`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        "Idempotency-Key": incomingAttemptKey
      },
      body: JSON.stringify(payload)
    });
    let data = {};
    try {
      data = await response.json();
    } catch {
      // Gunakan mesej selamat lalai.
    }
    if (response.status === 401) {
      showAccessGate(incomingErrorMessage(response.status, data.error), "logout");
      return;
    }
    if (!response.ok || data.success !== true) {
      const uncertain = response.status >= 500 || data.error === "WRITE_FAILED";
      setIncomingState("error", incomingErrorMessage(response.status, data.error), uncertain);
      return;
    }

    const transaction = data.transaction || {};
    setIncomingState(
      "success",
      `${data.replayed ? "Transaksi disahkan semula" : "Barang Masuk berjaya direkodkan"}: ${transaction.transactionId || "rekod baharu"}.`
    );
    incomingAttemptKey = "";
    incomingAttemptFingerprint = "";
    elements.incomingQuantity.value = "";
    elements.incomingNotes.value = "";
    markIncomingMaterialChange();
    await Promise.all([refreshInventoryData(), refreshTransactionsData()]);
  } catch {
    setIncomingState(
      "error",
      "Sambungan terputus dan status simpanan belum pasti. Cuba hantar semula tanpa mengubah borang.",
      true
    );
  } finally {
    incomingSubmitting = false;
    elements.incomingSubmit.disabled =
      !["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"].includes(currentApplicationUser?.role);
    elements.incomingSubmit.textContent = "Simpan Barang Masuk";
  }
}

function availableOutgoingItems() {
  return loadedItems.filter((item) => {
    const view = itemView(item);
    return String(item.status ?? "").trim().toUpperCase() === "AKTIF" &&
      view.stock.valid && view.stock.value > 0;
  });
}

function matchingOutgoingItems() {
  const query = elements.outgoingItemSearch.value.trim().toLocaleLowerCase("ms");
  return availableOutgoingItems().filter((item) => !query ||
    [item.itemId, item.namaItem, item.namaItemAsal, item.kategori, item.unit].some((value) =>
      String(value ?? "").toLocaleLowerCase("ms").includes(query)));
}

function populateOutgoingItems() {
  const selected = elements.outgoingItem.value;
  const matches = matchingOutgoingItems();
  elements.outgoingItem.innerHTML = '<option value="">Pilih item</option>' +
    matches.map((item) => `<option value="${escapeHtml(item.itemId)}">${escapeHtml(item.itemId)} — ${escapeHtml(item.namaItem || item.namaItemAsal || "Tanpa nama")}</option>`).join("");
  if (matches.some((item) => String(item.itemId) === selected)) elements.outgoingItem.value = selected;
  updateOutgoingItemSummary();
}

function selectedOutgoingItem() {
  return loadedItems.find((item) => String(item.itemId) === elements.outgoingItem.value);
}

function updateOutgoingItemSummary() {
  const item = selectedOutgoingItem();
  if (!item) {
    elements.outgoingQuantity.removeAttribute("max");
    const query = elements.outgoingItemSearch.value.trim();
    const matches = matchingOutgoingItems();
    elements.outgoingItemSummary.textContent = query
      ? matches.length
        ? `${matches.length} item berstok ditemui. Pilih item daripada senarai.`
        : `Tiada item aktif berstok ditemui: ${query}`
      : availableOutgoingItems().length
        ? "Pilih item aktif yang mempunyai stok."
        : "Tiada item aktif yang mempunyai stok untuk dikeluarkan.";
    updateOutgoingBalance();
    return;
  }
  const view = itemView(item);
  elements.outgoingItemSummary.textContent =
    `${item.itemId} · ${item.namaItem || item.namaItemAsal || "Tanpa nama"} · ${item.kategori || "Tiada kategori"} · ${item.unit || "Tiada unit"} · Stok semasa ${formatNumber(view.stock)} · Kos ${formatCurrency(view.cost)}`;
  elements.outgoingQuantity.max = view.stock.valid ? String(view.stock.value) : "";
  updateOutgoingBalance();
}

function outgoingPayload() {
  return {
    itemId: elements.outgoingItem.value,
    kuantiti: Number(elements.outgoingQuantity.value),
    pihakTerlibat: elements.outgoingRecipient.value.trim(),
    bahagian: elements.outgoingDepartment.value.trim(),
    tujuan: elements.outgoingPurpose.value.trim(),
    catatan: elements.outgoingNotes.value.trim()
  };
}

function updateOutgoingBalance() {
  const item = selectedOutgoingItem();
  const view = item ? itemView(item) : null;
  const quantity = Number(elements.outgoingQuantity.value);
  const valid = view?.stock.valid && Number.isFinite(quantity) && quantity > 0;
  elements.outgoingBalance.textContent = valid
    ? `${(view.stock.value - quantity).toLocaleString("ms-MY", { maximumFractionDigits: 2 })} ${item.unit || "unit"}`
    : "—";
  elements.outgoingBalance.classList.toggle("is-negative", Boolean(valid && quantity > view.stock.value));
}

function markOutgoingMaterialChange() {
  const fingerprint = JSON.stringify(outgoingPayload());
  if (outgoingAttemptFingerprint && fingerprint !== outgoingAttemptFingerprint) {
    outgoingAttemptKey = "";
    outgoingAttemptFingerprint = "";
  }
  updateOutgoingBalance();
  if (!outgoingSubmitting) setOutgoingState("ready", "");
}

function outgoingErrorMessage(status, code, data) {
  if (status === 401) return "Sesi anda telah tamat. Log keluar dan masuk semula.";
  const messages = {
    VALIDATION_ERROR: "Semak item, kuantiti, penerima, bahagian dan tujuan sebelum menghantar.",
    INVALID_JSON: "Maklumat transaksi tidak dapat dibaca.",
    INVALID_IDEMPOTENCY_KEY: "Cubaan ini tidak mempunyai pengecam selamat. Muat semula halaman dan cuba lagi.",
    IDEMPOTENCY_CONFLICT: "Cubaan yang sama telah digunakan untuk maklumat berbeza. Ubah borang dan cuba lagi.",
    ITEM_NOT_FOUND: "Item yang dipilih tidak lagi ditemui.",
    ITEM_INACTIVE: "Item yang dipilih tidak lagi aktif.",
    ROLE_NOT_ALLOWED: "Peranan anda tidak dibenarkan merekod Barang Keluar.",
    WRITE_FAILED: "Transaksi belum dapat disahkan tersimpan. Cuba hantar semula tanpa mengubah borang."
  };
  if (code === "INSUFFICIENT_STOCK") {
    const stock = Number(data?.stokSemasa);
    return Number.isFinite(stock)
      ? `Stok tidak mencukupi. Baki semasa yang disahkan ialah ${stock.toLocaleString("ms-MY", { maximumFractionDigits: 2 })}.`
      : "Stok tidak mencukupi untuk kuantiti yang diminta.";
  }
  return messages[code] || "Transaksi tidak dapat disimpan buat masa ini.";
}

async function submitOutgoingTransaction(event) {
  if (event) event.preventDefault();
  if (outgoingSubmitting || !accessGranted) return;
  if (!canAddStock()) {
    setOutgoingState("error", "Peranan anda tidak dibenarkan merekod Barang Keluar.");
    return;
  }
  if (!elements.outgoingForm.reportValidity()) return;

  let session;
  try {
    const result = await authClient.auth.getSession();
    if (result.error || !result.data.session?.access_token) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return;
    }
    session = result.data.session;
  } catch {
    setOutgoingState("error", "Sesi tidak dapat disemak. Cuba lagi.", true);
    return;
  }

  const payload = outgoingPayload();
  const fingerprint = JSON.stringify(payload);
  if (!outgoingAttemptKey || outgoingAttemptFingerprint !== fingerprint) {
    outgoingAttemptKey = crypto.randomUUID();
    outgoingAttemptFingerprint = fingerprint;
  }

  outgoingSubmitting = true;
  elements.outgoingSubmit.disabled = true;
  elements.outgoingSubmit.textContent = "Sedang menyimpan…";
  setOutgoingState("loading", "Menyemak baki, merekod transaksi dan audit…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/transactions/out`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        "Idempotency-Key": outgoingAttemptKey
      },
      body: JSON.stringify(payload)
    });
    let data = {};
    try { data = await response.json(); } catch { /* Gunakan mesej selamat lalai. */ }
    if (response.status === 401) {
      showAccessGate(outgoingErrorMessage(response.status, data.error, data), "logout");
      return;
    }
    if (!response.ok || data.success !== true) {
      const uncertain = response.status >= 500 || data.error === "WRITE_FAILED";
      setOutgoingState("error", outgoingErrorMessage(response.status, data.error, data), uncertain);
      return;
    }

    const transaction = data.transaction || {};
    setOutgoingState(
      "success",
      `${data.replayed ? "Transaksi disahkan semula" : "Barang Keluar berjaya direkodkan"}: ${transaction.transactionId || "rekod baharu"}.`
    );
    outgoingAttemptKey = "";
    outgoingAttemptFingerprint = "";
    elements.outgoingQuantity.value = "";
    elements.outgoingRecipient.value = "";
    elements.outgoingDepartment.value = "";
    elements.outgoingPurpose.value = "";
    elements.outgoingNotes.value = "";
    await Promise.all([refreshInventoryData(), refreshTransactionsData()]);
    updateOutgoingBalance();
  } catch {
    setOutgoingState("error", "Sambungan terputus dan status simpanan belum pasti. Cuba hantar semula tanpa mengubah borang.", true);
  } finally {
    outgoingSubmitting = false;
    elements.outgoingSubmit.disabled = !canAddStock();
    elements.outgoingSubmit.textContent = "Simpan Barang Keluar";
  }
}

function openCreateItemPanel(prefillName = "") {
  if (!canCreateItem()) return;
  elements.createItemPanel.hidden = false;
  if (prefillName && !elements.createItemName.value.trim()) {
    elements.createItemName.value = prefillName.trim().slice(0, 160);
  }
  markCreateItemMaterialChange();
  elements.createItemPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  elements.createItemName.focus();
}

function closeCreateItemPanel() {
  elements.createItemPanel.hidden = true;
  elements.openCreateItem.focus();
}

function createItemPayload() {
  return {
    kategori: elements.createItemCategory.value,
    namaItem: elements.createItemName.value.trim().replace(/\s+/g, " "),
    unit: elements.createItemUnit.value.trim().replace(/\s+/g, " ").toLocaleUpperCase("ms"),
    kosSeunit: Number(elements.createItemCost.value),
    stokMinimum: Number(elements.createItemMinimum.value)
  };
}

function createItemFingerprint() {
  return JSON.stringify(createItemPayload());
}

function markCreateItemMaterialChange() {
  const fingerprint = createItemFingerprint();
  if (createItemAttemptFingerprint && fingerprint !== createItemAttemptFingerprint) {
    createItemAttemptKey = "";
    createItemAttemptFingerprint = "";
  }
  elements.createItemPrefix.textContent =
    itemCategoryPrefixes[elements.createItemCategory.value] || "—";
  if (createdItemForIncoming && !createItemSubmitting) {
    createdItemForIncoming = null;
    elements.createItemSuccessActions.hidden = true;
  }
  if (!createItemSubmitting) setCreateItemState("ready", "");
}

function createItemErrorMessage(status, code, data) {
  if (status === 401) return "Sesi anda telah tamat. Log keluar dan masuk semula.";
  const messages = {
    INVALID_JSON: "Maklumat item tidak dapat dibaca.",
    INVALID_IDEMPOTENCY_KEY: "Cubaan ini tidak mempunyai pengecam selamat. Muat semula halaman dan cuba lagi.",
    VALIDATION_ERROR: "Semak kategori, nama, unit, kos dan stok minimum.",
    ROLE_NOT_ALLOWED: "Peranan anda tidak dibenarkan mendaftar item baharu.",
    IDEMPOTENCY_CONFLICT: "Cubaan yang sama telah digunakan untuk maklumat item berbeza.",
    WRITE_FAILED: "Status simpanan belum dapat dipastikan. Cuba hantar semula tanpa mengubah borang."
  };
  if (code === "ITEM_ALREADY_EXISTS") {
    const item = data?.existingItem;
    return item?.itemId
      ? `Item sepadan telah wujud: ${item.itemId} — ${item.namaItem || "tanpa nama"} (${item.unit || "tanpa unit"}).`
      : "Item dengan nama, kategori dan unit yang sama telah wujud.";
  }
  return messages[code] || "Item tidak dapat didaftarkan buat masa ini.";
}

function mergeConfirmedItem(item) {
  if (!item?.itemId || loadedItems.some((existing) => existing.itemId === item.itemId)) return;
  loadedItems = [...loadedItems, {
    ...item,
    namaItemAsal: item.namaItem,
    sumberTab: "NEW_ITEM",
    sumberBaris: 0,
    jumlahMasuk: 0,
    jumlahKeluar: 0,
    stokSemasa: 0,
    nilaiStokSemasa: 0,
    statusStok: "HABIS"
  }];
  inventoryLoaded = true;
  document.dispatchEvent(new Event("estor:data"));
  renderDashboard(loadedItems, loadedItems.length);
  populateRegisterFilters();
  populateIncomingItems();
  populateOutgoingItems();
}

async function submitCreateItem(event) {
  if (event) event.preventDefault();
  if (createItemSubmitting || !accessGranted) return;
  if (!canCreateItem()) {
    setCreateItemState("error", "Peranan anda tidak dibenarkan mendaftar item baharu.");
    return;
  }
  if (!elements.createItemForm.reportValidity()) return;

  let session;
  try {
    const result = await authClient.auth.getSession();
    if (result.error || !result.data.session?.access_token) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return;
    }
    session = result.data.session;
  } catch {
    setCreateItemState("error", "Sesi tidak dapat disemak. Cuba lagi.", true);
    return;
  }

  const payload = createItemPayload();
  const fingerprint = JSON.stringify(payload);
  if (!createItemAttemptKey || createItemAttemptFingerprint !== fingerprint) {
    createItemAttemptKey = crypto.randomUUID();
    createItemAttemptFingerprint = fingerprint;
  }

  createItemSubmitting = true;
  elements.createItemSubmit.disabled = true;
  elements.createItemSubmit.textContent = "Sedang mendaftar…";
  elements.createItemSuccessActions.hidden = true;
  setCreateItemState("loading", "Mendaftar item dan jejak audit…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/items`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        "Idempotency-Key": createItemAttemptKey
      },
      body: JSON.stringify(payload)
    });
    let data = {};
    try {
      data = await response.json();
    } catch {
      // Gunakan mesej selamat lalai.
    }
    if (response.status === 401) {
      showAccessGate(createItemErrorMessage(response.status, data.error, data), "logout");
      return;
    }
    if (!response.ok || data.success !== true || !data.item) {
      const uncertain = response.status >= 500 || data.error === "WRITE_FAILED";
      setCreateItemState(
        "error",
        createItemErrorMessage(response.status, data.error, data),
        uncertain
      );
      return;
    }

    createdItemForIncoming = data.item;
    createItemAttemptKey = "";
    createItemAttemptFingerprint = "";
    setCreateItemState(
      "success",
      `${data.replayed ? "Item disahkan semula" : "Item berjaya didaftarkan"}: ${data.item.itemId}. Stok awal ialah 0.`
    );
    elements.createItemSuccessActions.hidden = false;
    const refreshed = await refreshInventoryData();
    if (!refreshed) mergeConfirmedItem(data.item);
    elements.itemSearch.value = data.item.itemId;
    registerPage = 1;
    renderRegister();
  } catch {
    setCreateItemState(
      "error",
      "Sambungan terputus dan status simpanan belum pasti. Cuba hantar semula tanpa mengubah borang.",
      true
    );
  } finally {
    createItemSubmitting = false;
    elements.createItemSubmit.disabled = !canCreateItem();
    elements.createItemSubmit.textContent = "Daftar Item";
  }
}

function continueCreatedItemToIncoming() {
  if (!createdItemForIncoming?.itemId) return;
  goToIncomingItem(createdItemForIncoming.itemId);
}

function goToIncomingItem(itemId) {
  if (!canAddStock()) return;
  const item = loadedItems.find((candidate) => String(candidate.itemId) === String(itemId));
  if (!item || String(item.status ?? "").trim().toUpperCase() !== "AKTIF") return;
  closeItemDetails();
  window.location.hash = "#barang-masuk";
  showView("#barang-masuk");
  elements.incomingItemSearch.value = "";
  populateIncomingItems();
  elements.incomingItem.value = itemId;
  if (!selectedIncomingItem()) {
    elements.incomingItemSearch.value = itemId;
    populateIncomingItems();
    elements.incomingItem.value = itemId;
  }
  elements.incomingUnitCost.value = "";
  updateIncomingItemSummary();
  markIncomingMaterialChange();
  elements.incomingQuantity.focus();
}

function filteredRegisterItems() {
  const query = elements.itemSearch.value.trim().toLocaleLowerCase("ms");
  const category = elements.categoryFilter.value;
  const operational = elements.stockFilter.value;
  const apiStatus = elements.apiStatusFilter.value;
  const views = loadedItems.map(itemView).filter((view) => {
    const item = view.item;
    const matchesQuery = !query || [item.itemId, item.namaItem, item.namaItemAsal, item.kategori, item.unit]
      .some((value) => String(value ?? "").toLocaleLowerCase("ms").includes(query));
    return matchesQuery &&
      (!category || item.kategori === category) &&
      (!operational || view.operationalStatus === operational) &&
      (!apiStatus || item.status === apiStatus);
  });

  const text = (value) => String(value ?? "");
  const numericSort = (field, direction) => (a, b) => {
    if (a[field].valid !== b[field].valid) return a[field].valid ? -1 : 1;
    return (a[field].value - b[field].value) * direction ||
      textCollator.compare(text(a.item.itemId), text(b.item.itemId));
  };
  const sorts = {
    id: (a, b) => textCollator.compare(text(a.item.itemId), text(b.item.itemId)),
    name: (a, b) => textCollator.compare(text(a.item.namaItem), text(b.item.namaItem)),
    category: (a, b) => textCollator.compare(text(a.item.kategori), text(b.item.kategori)) ||
      textCollator.compare(text(a.item.namaItem), text(b.item.namaItem)),
    "stock-asc": numericSort("stock", 1),
    "stock-desc": numericSort("stock", -1),
    "value-asc": numericSort("value", 1),
    "value-desc": numericSort("value", -1)
  };
  return views.slice().sort(sorts[elements.itemSort.value] || sorts.id);
}

function renderRegisterItem(view, card = false) {
  const item = view.item;
  const id = escapeHtml(item.itemId || "—");
  const name = escapeHtml(item.namaItem || item.namaItemAsal || "—");
  const category = escapeHtml(item.kategori || "—");
  const unit = escapeHtml(item.unit || "—");
  const apiStatus = escapeHtml(item.status || "—");
  const operation = escapeHtml(view.operationalStatus);
  const addStockAction = canAddStock() && item.status === "AKTIF"
    ? `<button class="add-stock-action" type="button" data-add-stock-id="${id}" aria-label="Tambah stok untuk ${name}">Tambah Stok</button>`
    : "";
  if (card) {
    return `<article class="item-card">
      <button class="item-card-details" type="button" data-item-id="${id}" aria-label="Lihat butiran ${name}">
      <span class="item-card-head"><span><small>${id}</small><h3>${name}</h3></span><b class="status-badge ${statusClass(view.operationalStatus)}">${operation}</b></span>
      <span class="item-card-grid">
        <span>Kategori<strong>${category}</strong></span><span>Unit<strong>${unit}</strong></span>
        <span>Stok semasa<strong>${formatNumber(view.stock)}</strong></span><span>Stok minimum<strong>${formatNumber(view.minimum)}</strong></span>
        <span>Kos seunit<strong>${formatCurrency(view.cost)}</strong></span><span>Nilai semasa<strong>${formatCurrency(view.value)}</strong></span>
        <span>Status item<strong class="status-badge ${item.status === "AKTIF" ? "api-active" : item.status === "TIDAK_AKTIF" ? "api-inactive" : ""}">${apiStatus}</strong></span>
      </span>
      </button>${addStockAction}
    </article>`;
  }
  return `<tr tabindex="0" data-item-id="${id}" aria-label="Lihat butiran ${name}">
    <td>${id}</td><td>${name}</td><td>${category}</td><td>${unit}</td>
    <td class="money">${formatCurrency(view.cost)}</td><td class="number-cell">${formatNumber(view.stock)}</td>
    <td class="number-cell">${formatNumber(view.minimum)}</td><td class="money">${formatCurrency(view.value)}</td>
    <td><b class="status-badge ${item.status === "AKTIF" ? "api-active" : item.status === "TIDAK_AKTIF" ? "api-inactive" : ""}">${apiStatus}</b></td>
    <td><b class="status-badge ${statusClass(view.operationalStatus)}">${operation}</b></td>
    <td>${addStockAction}</td>
  </tr>`;
}

function activeFilterLabels() {
  const labels = [];
  if (elements.itemSearch.value.trim()) labels.push(`Carian: ${elements.itemSearch.value.trim()}`);
  if (elements.categoryFilter.value) labels.push(`Kategori: ${elements.categoryFilter.value}`);
  if (elements.stockFilter.value) labels.push(`Stok: ${elements.stockFilter.value}`);
  if (elements.apiStatusFilter.value) labels.push(`Status: ${elements.apiStatusFilter.value}`);
  return labels;
}

function renderRegister() {
  if (!loadedItems.length) {
    elements.itemRows.innerHTML = '<tr><td colspan="11" class="empty-state">Tiada item tersedia daripada API.</td></tr>';
    elements.itemCards.innerHTML = '<p class="empty-state">Tiada item tersedia daripada API.</p>';
    elements.registerSummary.textContent = "0 item";
    elements.pageSummary.textContent = "Halaman 0 daripada 0";
    elements.previousPage.disabled = true;
    elements.nextPage.disabled = true;
    return;
  }
  const matches = filteredRegisterItems();
  const totalPages = Math.max(1, Math.ceil(matches.length / ITEMS_PER_PAGE));
  registerPage = Math.min(registerPage, totalPages);
  const start = (registerPage - 1) * ITEMS_PER_PAGE;
  const pageItems = matches.slice(start, start + ITEMS_PER_PAGE);
  const filters = activeFilterLabels();
  elements.registerSummary.textContent = filters.length
    ? `${matches.length.toLocaleString("ms-MY")} daripada ${loadedItems.length.toLocaleString("ms-MY")} item sepadan`
    : `${loadedItems.length.toLocaleString("ms-MY")} item`;
  elements.activeFilters.innerHTML = filters.map((label) => `<span class="filter-chip">${escapeHtml(label)}</span>`).join("");
  if (!pageItems.length) {
    const message = "Tiada item sepadan dengan carian atau penapis semasa.";
    elements.itemRows.innerHTML = `<tr><td colspan="11" class="empty-state">${message}</td></tr>`;
    elements.itemCards.innerHTML = `<p class="empty-state">${message}</p>`;
  } else {
    elements.itemRows.innerHTML = pageItems.map((view) => renderRegisterItem(view)).join("");
    elements.itemCards.innerHTML = pageItems.map((view) => renderRegisterItem(view, true)).join("");
  }
  elements.pageSummary.textContent = `Halaman ${matches.length ? registerPage : 0} daripada ${matches.length ? totalPages : 0}`;
  elements.previousPage.disabled = registerPage <= 1 || !matches.length;
  elements.nextPage.disabled = registerPage >= totalPages || !matches.length;
}

function userStatusClass(status) {
  const normalized = String(status || "").toUpperCase();
  if (normalized === "AKTIF") return "api-active";
  if (normalized === "MENUNGGU") return "stock-low";
  return "api-inactive";
}

const USER_ROLES = ["VIEWER", "PEMBANTU_STOR", "ADMIN_STOR", "SUPER_ADMIN"];

function userEditControls(user) {
  if (normalizeEmailText(user.email) === normalizeEmailText(currentApplicationUser?.email)) {
    return '<span class="user-decision-complete">Akaun anda</span>';
  }
  const name = escapeHtml(user.nama || user.email);
  return `<div class="user-decision-controls user-edit-controls">
    <label><span class="sr-only">Peranan untuk ${name}</span>
      <select data-user-role>${USER_ROLES.map((role) => `<option value="${role}"${role === user.role ? " selected" : ""}>${role}</option>`).join("")}</select>
    </label>
    <label><span class="sr-only">Status untuk ${name}</span>
      <select data-user-status>${["AKTIF", "DIGANTUNG"].map((status) => `<option value="${status}"${status === user.status ? " selected" : ""}>${status}</option>`).join("")}</select>
    </label>
    <label><span class="sr-only">Sebab perubahan untuk ${name}</span>
      <input type="text" data-user-reason maxlength="300" placeholder="Sebab perubahan">
    </label>
    <button type="button" class="approve-user" data-user-action="update" data-user-id="${escapeHtml(user.userId)}">Simpan</button>
    <button type="button" class="reject-user" data-user-action="remove" data-user-id="${escapeHtml(user.userId)}">Buang</button>
  </div>`;
}

function normalizeEmailText(value) {
  return String(value || "").trim().toLowerCase();
}

function userDecisionControls(user, card = false) {
  if (["AKTIF", "DIGANTUNG"].includes(user.status)) return userEditControls(user);
  if (user.status !== "MENUNGGU") {
    return `<div class="user-decision-controls"><button type="button" class="reject-user" data-user-action="remove" data-user-id="${escapeHtml(user.userId)}">Buang</button></div>`;
  }
  const roles = USER_ROLES;
  return `<div class="user-decision-controls">
    <label><span class="sr-only">Peranan untuk ${escapeHtml(user.nama || user.email)}</span>
      <select data-user-role>${roles.map((role) => `<option value="${role}"${role === "VIEWER" ? " selected" : ""}>${role}</option>`).join("")}</select>
    </label>
    <button type="button" class="approve-user" data-user-action="approve" data-user-id="${escapeHtml(user.userId)}">Lulus</button>
    <button type="button" class="reject-user" data-user-action="reject" data-user-id="${escapeHtml(user.userId)}">Tolak</button>
  </div>`;
}

function renderUsers() {
  if (!canManageUsers()) return;
  const pending = loadedUsers.filter((user) => user.status === "MENUNGGU").length;
  elements.userManagementSummary.textContent = `${loadedUsers.length.toLocaleString("ms-MY")} pengguna · ${pending.toLocaleString("ms-MY")} menunggu kelulusan`;
  if (!loadedUsers.length) {
    elements.userManagementRows.innerHTML = '<tr><td colspan="5" class="empty-state">Belum ada pengguna.</td></tr>';
    elements.userManagementCards.innerHTML = '<p class="empty-state">Belum ada pengguna.</p>';
    return;
  }
  elements.userManagementRows.innerHTML = loadedUsers.map((user) => `<tr class="user-record">
    <td><strong>${escapeHtml(user.nama || "—")}</strong><small>${escapeHtml(user.userId)}</small></td>
    <td>${escapeHtml(user.email)}</td>
    <td><b class="status-badge ${userStatusClass(user.status)}">${escapeHtml(user.status)}</b></td>
    <td>${user.status === "MENUNGGU" ? "Belum ditetapkan" : escapeHtml(user.role || "—")}</td>
    <td>${userDecisionControls(user)}</td>
  </tr>`).join("");
  elements.userManagementCards.innerHTML = loadedUsers.map((user) => `<article class="item-card user-record">
    <div><small>${escapeHtml(user.userId)}</small><b>${escapeHtml(user.nama || "—")}</b></div>
    <p>${escapeHtml(user.email)}</p>
    <p><b class="status-badge ${userStatusClass(user.status)}">${escapeHtml(user.status)}</b> · ${escapeHtml(user.role || "Peranan belum ditetapkan")}</p>
    ${userDecisionControls(user, true)}
  </article>`).join("");
}

async function loadUsersData(accessToken) {
  if (!canManageUsers() || !accessToken) return;
  setUserManagementState("loading", "Memuatkan pengguna dan permohonan akses…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/users`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` }
    });
    const data = await response.json();
    if (response.status === 401) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return;
    }
    if (!response.ok || data.success !== true || !Array.isArray(data.users)) {
      throw new Error(data.error || "USER_LIST_FAILED");
    }
    loadedUsers = data.users;
    usersLoaded = true;
    renderUsers();
    setUserManagementState("ready", "");
  } catch {
    setUserManagementState("error", "Senarai pengguna tidak dapat dimuatkan.", true);
  }
}

function ensureUsersData(accessToken) {
  if (!canManageUsers() || !accessToken || usersLoaded) return usersRequest;
  if (!usersRequest) usersRequest = loadUsersData(accessToken).finally(() => { usersRequest = null; });
  return usersRequest;
}

async function refreshUsersData() {
  usersLoaded = false;
  loadedUsers = [];
  if (!currentSession?.access_token) return;
  await ensureUsersData(currentSession.access_token);
}

async function submitUserDecision(button) {
  if (userDecisionSubmitting || !canManageUsers() || !currentSession?.access_token) return;
  const userId = button.dataset.userId;
  const action = button.dataset.userAction;
  const record = button.closest(".user-record");
  const role = record?.querySelector("[data-user-role]")?.value || "VIEWER";
  if (action === "update") return submitUserUpdate(button, userId, role, record);
  if (action === "remove") {
    const user = loadedUsers.find((candidate) => candidate.userId === userId);
    if (!user || !window.confirm(`Buang ${user.nama || user.email} (${user.email})?\n\nDia tidak boleh masuk eSTOR lagi. Rekod lama kekal dan dia boleh ditambah semula.`)) return;
    return submitUserChange(`/api/users/${encodeURIComponent(userId)}/remove`, {}, "Membuang pengguna…", () => "Pengguna telah dibuang.");
  }
  if (!userId || !["approve", "reject"].includes(action)) return;
  userDecisionSubmitting = true;
  document.querySelectorAll("[data-user-action]").forEach((control) => { control.disabled = true; });
  setUserManagementState("loading", action === "approve" ? "Meluluskan akses dan menghantar notifikasi…" : "Menolak permohonan akses…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/users/${encodeURIComponent(userId)}/${action}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${currentSession.access_token}`
      },
      body: JSON.stringify(action === "approve" ? { role } : {})
    });
    const data = await response.json();
    if (!response.ok || data.success !== true) throw new Error(data.error || "USER_DECISION_FAILED");
    await refreshUsersData();
    const message = action === "approve"
      ? data.notification?.sent
        ? "Akses diluluskan dan e-mel telah dihantar."
        : data.notification?.reason === "ALREADY_SENT"
          ? "Akses telah diluluskan dan e-mel kelulusan pernah dihantar."
          : "Akses diluluskan. E-mel belum dihantar kerana perkhidmatan e-mel belum dikonfigurasi atau gagal."
      : "Permohonan akses telah ditolak.";
    setUserManagementState("success", message);
  } catch {
    setUserManagementState("error", "Keputusan akses tidak dapat disimpan. Muat semula dan cuba lagi.", true);
  } finally {
    userDecisionSubmitting = false;
    document.querySelectorAll("[data-user-action]").forEach((control) => { control.disabled = false; });
  }
}

// Halaman tambahan (assets/js/pages.js) mendaftar diri di sini.
const extraViews = new Map();

function registerExtraView(hash, options) {
  extraViews.set(hash, options);
}

const USER_UPDATE_ERRORS = {
  SELF_UPDATE_NOT_ALLOWED: "Anda tidak boleh menukar peranan atau status sendiri.",
  USER_STATUS_CONFLICT: "Status pengguna telah berubah. Muat semula senarai.",
  USER_ALREADY_EXISTS: "E-mel ini sudah ada dalam senarai pengguna.",
  USER_NOT_FOUND: "Pengguna tidak ditemui. Muat semula senarai.",
  VALIDATION_ERROR: "Isi sebab perubahan (sekurang-kurangnya 3 aksara).",
  ROLE_NOT_ALLOWED: "Hanya SUPER_ADMIN boleh mengurus pengguna."
};

async function submitUserChange(path, body, loadingText, successText) {
  if (userDecisionSubmitting || !canManageUsers() || !currentSession?.access_token) return false;
  userDecisionSubmitting = true;
  const controls = () => document.querySelectorAll("[data-user-action], #addUserSubmit");
  controls().forEach((control) => { control.disabled = true; });
  setUserManagementState("loading", loadingText);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${currentSession.access_token}`
      },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return false;
    }
    if (!response.ok || data.success !== true) {
      setUserManagementState("error", USER_UPDATE_ERRORS[data.error] || "Perubahan tidak dapat disahkan. Muat semula senarai dan semak dahulu.", true);
      return false;
    }
    await refreshUsersData();
    setUserManagementState("success", successText(data));
    return true;
  } catch {
    setUserManagementState("error", "Perubahan tidak dapat disahkan. Muat semula senarai dan semak dahulu.", true);
    return false;
  } finally {
    userDecisionSubmitting = false;
    controls().forEach((control) => { control.disabled = false; });
  }
}

async function submitAddUser(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const nama = document.getElementById("addUserName").value.trim();
  const email = normalizeEmailText(document.getElementById("addUserEmail").value);
  const role = document.getElementById("addUserRole").value;
  if (nama.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    setUserManagementState("error", "Isi nama dan e-mel Google yang betul.");
    return;
  }
  const saved = await submitUserChange("/api/users", { nama, email, role }, "Menambah pengguna…", (data) =>
    data.notification?.sent ? `${nama} ditambah dan e-mel makluman dihantar.` : `${nama} ditambah. E-mel makluman tidak dihantar, sila beritahu sendiri.`);
  if (saved) form.reset();
}
document.getElementById("addUserForm").addEventListener("submit", submitAddUser);

async function submitUserUpdate(button, userId, role, record) {
  const status = record?.querySelector("[data-user-status]")?.value || "AKTIF";
  const sebab = record?.querySelector("[data-user-reason]")?.value.trim() || "";
  if (sebab.length < 3) {
    setUserManagementState("error", USER_UPDATE_ERRORS.VALIDATION_ERROR);
    record?.querySelector("[data-user-reason]")?.focus();
    return;
  }
  userDecisionSubmitting = true;
  document.querySelectorAll("[data-user-action]").forEach((control) => { control.disabled = true; });
  setUserManagementState("loading", "Menyimpan perubahan pengguna…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${currentSession.access_token}`
      },
      body: JSON.stringify({ role, status, sebab })
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return;
    }
    if (!response.ok || data.success !== true) {
      setUserManagementState("error", USER_UPDATE_ERRORS[data.error] || "Perubahan pengguna tidak dapat disimpan.", true);
      return;
    }
    await refreshUsersData();
    setUserManagementState("success", data.changed ? "Perubahan pengguna disimpan." : "Tiada perubahan untuk disimpan.");
  } catch {
    setUserManagementState("error", "Perubahan pengguna tidak dapat disimpan. Cuba lagi.", true);
  } finally {
    userDecisionSubmitting = false;
    document.querySelectorAll("[data-user-action]").forEach((control) => { control.disabled = false; });
  }
}

function showView(hash) {
  if (accessGranted && !canOpenView(hash)) {
    hash = SIMPLE_HOME;
    window.history.replaceState(null, "", hash);
  }
  const extra = extraViews.get(hash);
  const extraActive = Boolean(extra && (!extra.canShow || extra.canShow()));
  extraViews.forEach((view, key) => {
    const element = document.getElementById(key.slice(1));
    if (element) element.hidden = !(extraActive && key === hash);
  });
  if (extraActive) {
    elements.dashboardView.hidden = true;
    elements.registerView.hidden = true;
    elements.incomingView.hidden = true;
    elements.outgoingView.hidden = true;
    elements.transactionView.hidden = true;
    elements.userManagementView.hidden = true;
    searchBox.hidden = true;
    document.title = `${extra.title} | ITU eSTOR`;
    navLinks.forEach((link) => {
      const active = link.getAttribute("href") === hash;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (accessGranted && extra.onShow) extra.onShow();
    return;
  }
  const register = hash === "#daftar-item";
  const incoming = hash === "#barang-masuk";
  const outgoing = hash === "#barang-keluar";
  const transactions = hash === "#transaksi";
	const users = hash === "#pengguna" && canManageUsers();
  elements.dashboardView.hidden = register || incoming || outgoing || transactions || users;
  elements.registerView.hidden = !register;
  elements.incomingView.hidden = !incoming;
  elements.outgoingView.hidden = !outgoing;
  elements.transactionView.hidden = !transactions;
	elements.userManagementView.hidden = !users;
  const viewTitle = register ? "Daftar Item" : incoming ? "Barang Masuk" : outgoing ? "Barang Keluar" : transactions ? "Transaksi" : users ? "Pengguna" : "Dashboard";
  document.title = `${viewTitle} | ITU eSTOR`;
  searchBox.hidden = register || incoming || outgoing || transactions || users;
  navLinks.forEach((link) => {
    const target = register ? "#daftar-item" : incoming ? "#barang-masuk" : outgoing ? "#barang-keluar" : transactions ? "#transaksi" : users ? "#pengguna" : "#dashboard";
    const active = link.getAttribute("href") === target;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (register && loadedItems.length) renderRegister();
  if (incoming && loadedItems.length) populateIncomingItems();
  if (outgoing && loadedItems.length) populateOutgoingItems();
  if (transactions) {
    renderTransactions();
    if (!transactionsLoaded && currentSession?.access_token) ensureTransactionsData(currentSession.access_token);
  }
	if (users && currentSession?.access_token) ensureUsersData(currentSession.access_token);
}

function renderItemDetails(item) {
  const view = itemView(item);
  const fields = [
    ["Item ID", item.itemId], ["Nama item", item.namaItem], ["Nama item asal", item.namaItemAsal],
    ["Kategori", item.kategori], ["Unit", item.unit], ["Kos seunit", formatCurrency(view.cost)],
    ["Stok awal", formatNumber(view.initialStock)], ["Jumlah masuk", formatNumber(view.incoming)],
    ["Jumlah keluar", formatNumber(view.outgoing)], ["Stok semasa", formatNumber(view.stock)],
    ["Stok minimum", formatNumber(view.minimum)], ["Nilai stok semasa", formatCurrency(view.value)],
    ["Status API", item.status], ["Status stok", view.operationalStatus], ["Sumber tab", item.sumberTab],
    ["Sumber baris", item.sumberBaris], ["Dicipta", item.createdAt], ["Dikemas kini", item.updatedAt]
  ];
  elements.itemModalTitle.textContent = item.namaItem || item.itemId || "Butiran item";
  elements.itemDetails.innerHTML = fields.map(([label, value], index) =>
    `<div class="${index === 2 ? "detail-wide" : ""}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value ?? "—")}</dd></div>`
  ).join("");
  const mayAddStock = canAddStock() && String(item.status ?? "").trim().toUpperCase() === "AKTIF";
  elements.detailAddStock.hidden = !mayAddStock;
  elements.detailAddStock.dataset.addStockId = mayAddStock ? item.itemId : "";
  const mayManage = canManageItems();
  const status = String(item.status ?? "").trim().toUpperCase();
  elements.detailEditItem.hidden = !mayManage;
  elements.detailEditItem.dataset.itemId = mayManage ? item.itemId : "";
  const lifecycleAvailable = mayManage && ["AKTIF", "TIDAK_AKTIF"].includes(status);
  elements.detailLifecycleItem.hidden = !lifecycleAvailable;
  elements.detailLifecycleItem.dataset.itemId = lifecycleAvailable ? item.itemId : "";
  elements.detailLifecycleItem.dataset.targetStatus = status === "AKTIF" ? "TIDAK_AKTIF" : "AKTIF";
  elements.detailLifecycleItem.textContent = status === "AKTIF" ? "Nyahaktifkan Item" : "Aktifkan Semula";
  elements.detailLifecycleItem.classList.toggle("is-reactivate", status === "TIDAK_AKTIF");
}

function setItemEditState(state, message) {
  elements.editItemState.className = `data-state is-${state}`;
  elements.editItemStateMessage.textContent = message;
}

function setItemLifecycleState(state, message) {
  elements.itemLifecycleState.className = `data-state is-${state}`;
  elements.itemLifecycleStateMessage.textContent = message;
}

function managedItemError(status, code) {
  if (status === 401) return "Sesi anda telah tamat. Log keluar dan masuk semula.";
  const messages = {
    ROLE_NOT_ALLOWED: "Peranan anda tidak dibenarkan mengurus item.",
    ITEM_NOT_FOUND: "Item ini tidak lagi ditemui. Muat semula daftar item.",
    ITEM_ALREADY_EXISTS: "Gabungan kategori, nama item dan unit itu telah digunakan.",
    ITEM_STATUS_CONFLICT: "Status item telah berubah. Muat semula dan cuba lagi.",
    VALIDATION_ERROR: "Semak maklumat yang dimasukkan dan cuba lagi.",
    INVALID_JSON: "Maklumat permintaan tidak sah.",
    WRITE_FAILED: "Perubahan belum dapat disahkan. Cuba semula tanpa mengubah maklumat."
  };
  return messages[code] || (status >= 500 ? "Perkhidmatan item tidak tersedia buat masa ini." : "Perubahan item tidak dapat disimpan.");
}

function openEditItem() {
  if (!canManageItems() || !openedItemId) return;
  const item = loadedItems.find((candidate) => String(candidate.itemId) === openedItemId);
  if (!item) return;
  const view = itemView(item);
  elements.editItemTitle.textContent = `Edit ${item.namaItem || item.itemId}`;
  elements.editItemReadonly.innerHTML = [
    ["Item ID", item.itemId], ["Kategori", item.kategori],
    ["Stok awal", formatNumber(view.initialStock)], ["Stok semasa", formatNumber(view.stock)]
  ].map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value ?? "—")}</dd></div>`).join("");
  elements.editItemName.value = item.namaItem || "";
  elements.editItemUnit.value = item.unit || "";
  elements.editItemCost.value = Number.isFinite(Number(item.kosSeunit)) ? String(item.kosSeunit) : "";
  elements.editItemMinimum.value = Number.isFinite(Number(item.stokMinimum)) ? String(item.stokMinimum) : "";
  elements.editItemForm.dataset.itemId = item.itemId;
  setItemEditState("ready", "");
  elements.editItemModal.hidden = false;
  elements.editItemName.focus();
}

function closeEditItem() {
  if (itemEditSubmitting || elements.editItemModal.hidden) return;
  elements.editItemModal.hidden = true;
  elements.detailEditItem.focus();
}

async function submitItemEdit(event) {
  event.preventDefault();
  if (itemEditSubmitting || !canManageItems()) return;
  const itemId = elements.editItemForm.dataset.itemId;
  const item = loadedItems.find((candidate) => String(candidate.itemId) === itemId);
  if (!item || !elements.editItemForm.reportValidity()) return;
  const values = {
    namaItem: elements.editItemName.value.trim().replace(/\s+/g, " "),
    unit: elements.editItemUnit.value.trim().replace(/\s+/g, " ").toLocaleUpperCase("ms"),
    kosSeunit: Number(elements.editItemCost.value),
    stokMinimum: Number(elements.editItemMinimum.value)
  };
  const payload = {};
  if (values.namaItem !== item.namaItem) payload.namaItem = values.namaItem;
  if (values.unit !== item.unit) payload.unit = values.unit;
  if (values.kosSeunit !== Number(item.kosSeunit)) payload.kosSeunit = values.kosSeunit;
  if (values.stokMinimum !== Number(item.stokMinimum)) payload.stokMinimum = values.stokMinimum;
  if (!Object.keys(payload).length) {
    setItemEditState("error", "Tiada perubahan untuk disimpan.");
    return;
  }
  itemEditSubmitting = true;
  elements.editItemSubmit.disabled = true;
  elements.closeEditItem.disabled = true;
  setItemEditState("loading", "Menyimpan dan mengesahkan perubahan…");
  try {
    const { data, error } = await authClient.auth.getSession();
    if (error || !data.session?.access_token) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return;
    }
    const response = await fetch(`${API_URL}/${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify(payload)
    });
    let result = {};
    try { result = await response.json(); } catch { /* Gunakan mesej selamat. */ }
    if (response.status === 401) {
      showAccessGate(managedItemError(response.status, result.error), "logout");
      return;
    }
    if (!response.ok || result.success !== true) {
      setItemEditState("error", managedItemError(response.status, result.error));
      return;
    }
    setItemEditState("success", result.replayed ? "Perubahan telah pun disahkan." : "Maklumat item berjaya dikemas kini.");
    const refreshed = await refreshInventoryData();
    if (refreshed) elements.editItemModal.hidden = true;
  } catch {
    setItemEditState("error", "Sambungan terputus dan status simpanan belum pasti. Cuba semula tanpa mengubah maklumat.");
  } finally {
    itemEditSubmitting = false;
    elements.editItemSubmit.disabled = false;
    elements.closeEditItem.disabled = false;
  }
}

function openItemLifecycle() {
  if (!canManageItems() || !openedItemId) return;
  const item = loadedItems.find((candidate) => String(candidate.itemId) === openedItemId);
  if (!item) return;
  const target = String(item.status).toUpperCase() === "AKTIF" ? "TIDAK_AKTIF" : "AKTIF";
  const reactivating = target === "AKTIF";
  elements.itemLifecycleForm.dataset.itemId = item.itemId;
  elements.itemLifecycleForm.dataset.targetStatus = target;
  elements.itemLifecycleTitle.textContent = reactivating ? "Aktifkan Semula Item" : "Nyahaktifkan Item";
  elements.itemLifecycleWarning.textContent = reactivating
    ? "Item akan tersedia semula untuk transaksi stok baharu selepas perubahan disahkan."
    : "Item kekal dalam daftar dan sejarah, tetapi tidak boleh digunakan untuk transaksi stok baharu.";
  elements.itemLifecycleSubmit.textContent = reactivating ? "Aktifkan Semula" : "Nyahaktifkan Item";
  elements.itemLifecycleSubmit.classList.toggle("is-reactivate", reactivating);
  elements.itemLifecycleReason.value = "";
  setItemLifecycleState("ready", "");
  elements.itemLifecycleModal.hidden = false;
  elements.itemLifecycleReason.focus();
}

function closeItemLifecycle() {
  if (itemLifecycleSubmitting || elements.itemLifecycleModal.hidden) return;
  elements.itemLifecycleModal.hidden = true;
  elements.detailLifecycleItem.focus();
}

async function submitItemLifecycle(event) {
  event.preventDefault();
  if (itemLifecycleSubmitting || !canManageItems() || !elements.itemLifecycleForm.reportValidity()) return;
  const itemId = elements.itemLifecycleForm.dataset.itemId;
  const status = elements.itemLifecycleForm.dataset.targetStatus;
  itemLifecycleSubmitting = true;
  elements.itemLifecycleSubmit.disabled = true;
  elements.closeItemLifecycle.disabled = true;
  setItemLifecycleState("loading", "Mengemas kini status dan merekod audit…");
  try {
    const { data, error } = await authClient.auth.getSession();
    if (error || !data.session?.access_token) {
      showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
      return;
    }
    const response = await fetch(`${API_URL}/${encodeURIComponent(itemId)}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ status, sebab: elements.itemLifecycleReason.value.trim() })
    });
    let result = {};
    try { result = await response.json(); } catch { /* Gunakan mesej selamat. */ }
    if (response.status === 401) {
      showAccessGate(managedItemError(response.status, result.error), "logout");
      return;
    }
    if (!response.ok || result.success !== true) {
      setItemLifecycleState("error", managedItemError(response.status, result.error));
      return;
    }
    setItemLifecycleState("success", result.replayed ? "Status item telah pun disahkan." : "Status item berjaya dikemas kini.");
    const refreshed = await refreshInventoryData();
    if (refreshed) elements.itemLifecycleModal.hidden = true;
  } catch {
    setItemLifecycleState("error", "Sambungan terputus dan status perubahan belum pasti. Cuba semula dengan sebab yang sama.");
  } finally {
    itemLifecycleSubmitting = false;
    elements.itemLifecycleSubmit.disabled = false;
    elements.closeItemLifecycle.disabled = false;
  }
}

function openItemDetails(itemId, trigger) {
  const item = loadedItems.find((candidate) => String(candidate.itemId) === itemId);
  if (!item) return;
  renderItemDetails(item);
  openedItemId = itemId;
  lastFocusedItem = trigger;
  elements.itemModal.hidden = false;
  document.body.style.overflow = "hidden";
  elements.closeItemModal.focus();
}

function closeItemDetails() {
  if (elements.itemModal.hidden) return;
  elements.itemModal.hidden = true;
  document.body.style.overflow = "";
  openedItemId = "";
  elements.editItemModal.hidden = true;
  elements.itemLifecycleModal.hidden = true;
  if (lastFocusedItem) lastFocusedItem.focus();
}

function setAuthState(state, message) {
  elements.authState.className = `auth-state is-${state}`;
  elements.authStateMessage.textContent = message;
  elements.googleLogin.hidden = state === "loading";
  elements.authRetry.hidden = state !== "error";
}

function hasOAuthParameters() {
  const parameters = new URLSearchParams(window.location.search);
  return ["code", "error", "error_code", "error_description"].some((key) => parameters.has(key)) ||
    /(?:^#|&)(?:access_token|refresh_token|error|error_code|error_description)=/.test(window.location.hash);
}

function cleanOAuthUrl() {
  if (!hasOAuthParameters()) return;
  const url = new URL(window.location.href);
  ["code", "error", "error_code", "error_description"].forEach((key) => url.searchParams.delete(key));
  if (/(?:access_token|refresh_token|error|error_code|error_description)=/.test(url.hash)) url.hash = "";
  window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
}

function userInitials(name, email) {
  const source = name || email || "Pengguna";
  const words = source.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]).join("").toLocaleUpperCase("ms") || "P";
}

function showSignedOut(message = "Sila log masuk untuk meneruskan.") {
  currentSession = null;
  accessGranted = false;
  accessRequest = null;
  inventoryRequest = null;
  inventoryLoaded = false;
  loadedItems = [];
  currentApplicationUser = null;
  openedItemId = "";
  incomingAttemptKey = "";
  incomingAttemptFingerprint = "";
  outgoingAttemptKey = "";
  outgoingAttemptFingerprint = "";
  createItemAttemptKey = "";
  createItemAttemptFingerprint = "";
  createdItemForIncoming = null;
  loadedTransactions = [];
  transactionsRequest = null;
  transactionsLoaded = false;
  openedTransactionId = "";
  elements.openCreateItem.hidden = true;
  elements.createItemPanel.hidden = true;
  elements.createItemSuccessActions.hidden = true;
  authRetryMode = "auth";
  document.body.className = "auth-signed-out";
  elements.userProfile.hidden = true;
  elements.userManagementNav.hidden = true;
  elements.googleLogin.hidden = false;
  elements.authLogout.hidden = true;
  elements.authRetry.textContent = "Cuba lagi";
  setAuthState("signed-out", message);
}

function googleProfile(session) {
  const user = session?.user || {};
  const metadata = user.user_metadata || {};
  return {
    avatarUrl: metadata.avatar_url || metadata.picture || "",
    email: user.email || "E-mel tidak tersedia"
  };
}

function showAuthorizedUser(session, applicationUser) {
  const profile = googleProfile(session);
  const name = applicationUser.nama || applicationUser.email;
  const email = applicationUser.email;
  const avatarUrl = profile.avatarUrl;
  elements.userName.textContent = name;
  elements.userEmail.textContent = email;
  elements.userAvatarFallback.textContent = userInitials(name, email);
  elements.userAvatarFallback.hidden = Boolean(avatarUrl);
  elements.userAvatarImage.hidden = !avatarUrl;
  elements.userAvatarImage.src = avatarUrl;
  elements.userAvatarImage.alt = avatarUrl ? `Foto profil ${name}` : "";
  const roleLabel = elements.userProfile.querySelector("small");
  if (roleLabel) roleLabel.textContent = applicationUser.role;
  elements.userProfile.hidden = false;
  currentApplicationUser = applicationUser;
  navLinks.forEach((link) => { link.hidden = !canOpenView(link.getAttribute("href")); });
  elements.userManagementNav.hidden = !canManageUsers();
  document.getElementById("auditNav").hidden = !canManageUsers();
  const mayCreateItems = canCreateItem();
  elements.openCreateItem.hidden = !mayCreateItems;
  elements.createItemSubmit.disabled = !mayCreateItems;
  elements.createItemSubmit.title = mayCreateItems
    ? ""
    : "Peranan ini tidak dibenarkan mendaftar item baharu.";
  if (!mayCreateItems) elements.createItemPanel.hidden = true;
  const canWrite = ["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"].includes(applicationUser.role);
  elements.incomingSubmit.disabled = !canWrite;
  elements.incomingSubmit.title = canWrite ? "" : "Peranan ini tidak dibenarkan merekod Barang Masuk.";
  elements.outgoingSubmit.disabled = !canWrite;
  elements.outgoingSubmit.title = canWrite ? "" : "Peranan ini tidak dibenarkan merekod Barang Keluar.";
  if (!canWrite) {
    setIncomingState("error", "Peranan anda boleh membaca inventori tetapi tidak boleh merekod Barang Masuk.");
    setOutgoingState("error", "Peranan anda boleh membaca inventori tetapi tidak boleh merekod Barang Keluar.");
  } else {
    setIncomingState("ready", "");
    setOutgoingState("ready", "");
  }
  accessGranted = true;
  document.body.className = isStaffView() ? "auth-signed-in staff-view" : "auth-signed-in";
  cleanOAuthUrl();
  showView(window.location.hash);
}

function accessErrorMessage(status, code) {
  if (status === 401 || code === "AUTH_REQUIRED" || code === "INVALID_TOKEN") {
    return "Sesi anda telah tamat atau tidak sah. Log keluar dan masuk semula.";
  }
  const messages = {
    EMAIL_REQUIRED: "Akaun Google ini tidak mempunyai e-mel yang boleh disahkan.",
    USER_NOT_REGISTERED: "E-mel anda belum didaftarkan untuk mengakses ITU eSTOR.",
    USER_PENDING: "Permohonan akses anda sedang menunggu kelulusan pentadbir.",
    USER_REJECTED: "Permohonan akses anda telah ditolak. Hubungi pentadbir eSTOR.",
    USER_INACTIVE: "Akses pengguna anda tidak aktif.",
    ROLE_NOT_ALLOWED: "Peranan pengguna anda tidak dibenarkan."
  };
  return messages[code] || "Akses kepada ITU eSTOR ditolak.";
}

function showAccessGate(message, mode) {
  accessGranted = false;
  authRetryMode = mode;
  document.body.className = "auth-pending";
  elements.userProfile.hidden = true;
  setAuthState("error", message);
  elements.googleLogin.hidden = true;
  elements.authRetry.hidden = false;
  elements.authRetry.textContent = mode === "logout" ? "Log keluar" : "Cuba lagi";
  elements.authLogout.hidden = true;
}

function showPendingAccess(created = false) {
  accessGranted = false;
  authRetryMode = "access";
  document.body.className = "auth-pending";
  elements.userProfile.hidden = true;
  elements.googleLogin.hidden = true;
  setAuthState(
    "error",
    created
      ? "Permohonan akses telah dihantar. Sila tunggu kelulusan pentadbir."
      : "Permohonan akses anda masih menunggu kelulusan pentadbir."
  );
  elements.authRetry.hidden = false;
  elements.authRetry.textContent = "Semak status";
  elements.authLogout.hidden = false;
}

async function checkApplicationAccess(session) {
  if (!session?.access_token) {
    showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
    return;
  }
  if (accessGranted || accessRequest) return accessRequest;

  currentSession = session;
  document.body.className = "auth-pending";
  elements.userProfile.hidden = true;
  elements.authLogout.hidden = true;
  setAuthState("loading", "Menyemak akses aplikasi…");

  accessRequest = (async () => {
    let response;
    try {
      response = await fetch(`${API_BASE_URL}/api/me`, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${session.access_token}`
        }
      });
    } catch {
      showAccessGate("Perkhidmatan akses tidak dapat dihubungi. Sila cuba lagi.", "access");
      return;
    }

    let data = {};
    try {
      data = await response.json();
    } catch {
      showAccessGate("Respons pengesahan akses tidak sah. Sila cuba lagi.", "access");
      return;
    }

    if (response.status === 202 && data.success === true && data.access === "pending") {
      showPendingAccess(Boolean(data.created));
      return;
    }
    if (response.status === 401 || response.status === 403) {
      showAccessGate(accessErrorMessage(response.status, data.error), "logout");
      return;
    }
    if (!response.ok || data.success !== true || !data.user) {
      showAccessGate("Perkhidmatan akses tidak tersedia buat masa ini. Sila cuba lagi.", "access");
      return;
    }

    showAuthorizedUser(session, data.user);
    ensureInventoryData(session.access_token);
    if (!isStaffView()) ensureTransactionsData(session.access_token);
  })().finally(() => {
    accessRequest = null;
  });

  return accessRequest;
}

function ensureTransactionsData(accessToken) {
  if (!accessGranted || !accessToken) return null;
  if (transactionsLoaded || transactionsRequest) return transactionsRequest;
  transactionsRequest = loadTransactionsData(accessToken).finally(() => {
    transactionsRequest = null;
  });
  return transactionsRequest;
}

async function loadTransactionsData(accessToken) {
  if (!accessGranted || !accessToken) return false;
  const hadTransactions = loadedTransactions.length > 0;
  setTransactionState("loading", "Memuatkan transaksi sebenar…");
  try {
    const response = await fetch(`${API_BASE_URL}/api/transactions?limit=500`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` }
    });
    let data = {};
    try { data = await response.json(); } catch { /* Gunakan mesej selamat lalai. */ }
    if (response.status === 401 || response.status === 403) {
      showAccessGate(accessErrorMessage(response.status, data.error), "logout");
      return false;
    }
    if (!response.ok || data.success !== true || !Array.isArray(data.transactions)) {
      throw new Error("Respons transaksi tidak sah");
    }
    loadedTransactions = data.transactions.slice();
    transactionsLoaded = true;
    document.dispatchEvent(new Event("estor:data"));
    elements.todayTransactionCount.textContent = Number(data.summary?.todaySah || 0).toLocaleString("ms-MY");
    populateTransactionTypes();
    renderTransactions();
    renderRecentTransactions();
    if (!elements.transactionModal.hidden && openedTransactionId) {
      const opened = loadedTransactions.find((transaction) => transaction.transactionId === openedTransactionId);
      if (opened) renderTransactionDetails(opened);
      else closeTransactionDetails();
    }
    setTransactionState(loadedTransactions.length ? "ready" : "empty", loadedTransactions.length ? "" : "Tiada transaksi tersedia.");
    return true;
  } catch (error) {
    console.error("Data transaksi gagal dimuatkan.");
    if (!hadTransactions) loadedTransactions = [];
    transactionsLoaded = hadTransactions;
    renderTransactions();
    elements.todayTransactionCount.textContent = "—";
    elements.recentTransactionRows.innerHTML = '<tr><td colspan="5" class="empty-state">Transaksi terkini tidak dapat dimuatkan.</td></tr>';
    setTransactionState("error", hadTransactions ? "Data terkini tidak dapat dimuatkan; senarai terakhir masih dipaparkan." : "Transaksi tidak dapat dimuatkan buat masa ini.", true);
    return false;
  }
}

async function refreshTransactionsData() {
  if (!authClient || !accessGranted) return false;
  const { data, error } = await authClient.auth.getSession();
  if (error || !data.session?.access_token) {
    showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
    return false;
  }
  transactionsLoaded = false;
  return await ensureTransactionsData(data.session.access_token);
}

function readStoredSession() {
  try {
    const session = JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) || "null");
    const expiresAt = Date.parse(session?.expires_at || "");
    if (!session?.access_token || !Number.isFinite(expiresAt) || expiresAt - SESSION_EXPIRY_MARGIN_MS <= Date.now()) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

function createAuthClient() {
  const listeners = new Set();
  const emit = (event, session) => listeners.forEach((listener) => listener(event, session));
  return {
    auth: {
      async getSession() {
        return { data: { session: readStoredSession() }, error: null };
      },
      onAuthStateChange(listener) {
        listeners.add(listener);
      },
      async exchangeGoogleCredential(credential) {
        const response = await fetch(`${API_BASE_URL}/auth/google`, {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ credential })
        });
        let body = {};
        try { body = await response.json(); } catch { /* Gunakan mesej selamat lalai. */ }
        if (!response.ok || body.success !== true || !body.token || !body.user) {
          const error = new Error(body.error || `HTTP ${response.status}`);
          error.code = body.error || "";
          throw error;
        }
        const session = {
          access_token: body.token,
          expires_at: body.expiresAt,
          user: {
            email: body.user.email,
            user_metadata: { full_name: body.user.nama, picture: body.user.picture || "" }
          }
        };
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
        emit("SIGNED_IN", session);
        return session;
      },
      async signOut() {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
        try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* Abaikan. */ }
        emit("SIGNED_OUT", null);
        return { error: null };
      }
    }
  };
}

function googleSignInErrorMessage(code) {
  const messages = {
    EMAIL_REQUIRED: "Akaun Google ini tidak mempunyai e-mel yang disahkan.",
    INVALID_TOKEN: "Log masuk Google tidak dapat disahkan. Sila cuba lagi.",
    AUTH_CONFIG_ERROR: "Konfigurasi log masuk pelayan belum lengkap. Hubungi pentadbir eSTOR.",
    AUTH_SERVICE_ERROR: "Perkhidmatan pengesahan Google tidak tersedia. Cuba sebentar lagi."
  };
  return messages[code] || "Log masuk Google tidak berjaya. Sila cuba lagi.";
}

async function handleGoogleCredential(response) {
  if (!authClient || !response?.credential) {
    showSignedOut("Log masuk Google tidak berjaya. Sila cuba lagi.");
    return;
  }
  setAuthState("loading", "Mengesahkan akaun Google…");
  try {
    await authClient.auth.exchangeGoogleCredential(response.credential);
  } catch (error) {
    console.error("Log masuk Google gagal disahkan.");
    showSignedOut(googleSignInErrorMessage(error?.code));
  }
}

function waitForGoogleIdentity(timeoutMs = 10000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      if (window.google?.accounts?.id) resolve(true);
      else if (Date.now() - started >= timeoutMs) resolve(false);
      else window.setTimeout(check, 100);
    };
    check();
  });
}

function renderGoogleButton() {
  if (googleButtonRendered) return;
  window.google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: handleGoogleCredential,
    auto_select: false,
    cancel_on_tap_outside: true,
    context: "signin",
    ux_mode: "popup",
    itp_support: true
  });
  window.google.accounts.id.renderButton(elements.googleLogin, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "signin_with",
    shape: "pill",
    logo_alignment: "left",
    locale: "ms",
    width: 280
  });
  googleButtonRendered = true;
}

async function signOut() {
  if (!authClient) return;
  elements.logoutButton.disabled = true;
  elements.logoutButton.textContent = "Sedang keluar…";
  let error = null;
  try {
    ({ error } = await authClient.auth.signOut());
  } catch (signOutError) {
    error = signOutError;
  }
  elements.logoutButton.disabled = false;
  elements.logoutButton.textContent = "Log keluar";
  if (error) {
    console.error("Log keluar gagal.");
    elements.logoutButton.title = "Log keluar gagal. Sila cuba lagi.";
  } else {
    elements.logoutButton.removeAttribute("title");
  }
}

async function initializeAuth() {
  setAuthState("loading", "Menyemak sesi anda…");
  if (GOOGLE_CLIENT_ID.startsWith("GANTI_")) {
    setAuthState("error", "Konfigurasi log masuk Google belum lengkap. Hubungi pentadbir eSTOR.");
    return;
  }
  if (!authClient) {
    authClient = createAuthClient();
    authClient.auth.onAuthStateChange((_event, session) => {
      if (session) checkApplicationAccess(session);
      else showSignedOut();
    });
  }
  cleanOAuthUrl();
  const { data } = await authClient.auth.getSession();
  if (data.session) {
    checkApplicationAccess(data.session);
  }
  const googleReady = await waitForGoogleIdentity();
  if (!googleReady) {
    if (!data.session) setAuthState("error", "Perkhidmatan log masuk Google gagal dimuatkan. Semak sambungan dan cuba lagi.");
    return;
  }
  try {
    renderGoogleButton();
  } catch {
    if (!data.session) setAuthState("error", "Log masuk Google tidak dapat dimulakan. Sila cuba lagi.");
    return;
  }
  if (!data.session) showSignedOut();
}

function ensureInventoryData(accessToken) {
  if (!accessGranted || !accessToken) return null;
  if (inventoryLoaded || inventoryRequest) return inventoryRequest;
  inventoryRequest = loadDashboardData(accessToken).finally(() => {
    inventoryRequest = null;
  });
  return inventoryRequest;
}

async function loadDashboardData(accessToken) {
  if (!accessGranted || !accessToken) return;
  const hadLoadedItems = loadedItems.length > 0;
  setDataState("loading", "Memuatkan data stok sebenar…");
  try {
    const response = await fetch(API_URL, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`
      }
    });
    if (response.status === 401 || response.status === 403) {
      let data = {};
      try {
        data = await response.json();
      } catch {
        // Gunakan mesej selamat lalai.
      }
      showAccessGate(accessErrorMessage(response.status, data.error), "logout");
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (data.success !== true || !Array.isArray(data.items)) throw new Error("Respons API tidak sah");
    loadedItems = data.items.slice();
    inventoryLoaded = true;
    document.dispatchEvent(new Event("estor:data"));
    renderDashboard(loadedItems, data.count);
    populateRegisterFilters();
    populateIncomingItems();
    populateOutgoingItems();
    renderRegister();
    if (!elements.itemModal.hidden && openedItemId) {
      const openedItem = loadedItems.find((item) => String(item.itemId) === openedItemId);
      if (openedItem) renderItemDetails(openedItem);
      else closeItemDetails();
    }
    setDataState("ready", "");
    setRegisterState(loadedItems.length ? "ready" : "empty", loadedItems.length ? "" : "API tidak mengandungi item untuk dipaparkan.");
    return true;
  } catch (error) {
    console.error("Data dashboard gagal dimuatkan:", error);
    if (!hadLoadedItems) loadedItems = [];
    inventoryLoaded = hadLoadedItems;
    renderRegister();
    setDataState("error", "Data stok tidak dapat dimuatkan buat masa ini.");
    setRegisterState(
      "error",
      hadLoadedItems
        ? "Data terkini tidak dapat dimuatkan; senarai terakhir masih dipaparkan."
        : "Daftar item tidak dapat dimuatkan buat masa ini."
    );
    return false;
  }
}

async function refreshInventoryData() {
  if (!authClient || !accessGranted) return;
  const { data, error } = await authClient.auth.getSession();
  if (error || !data.session?.access_token) {
    showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
    return;
  }
  inventoryLoaded = false;
  return await ensureInventoryData(data.session.access_token);
}

async function retryInventoryData() {
  if (!authClient || !accessGranted) return;
  const { data, error } = await authClient.auth.getSession();
  if (error || !data.session?.access_token) {
    showAccessGate("Sesi anda telah tamat. Log keluar dan masuk semula.", "logout");
    return;
  }
  ensureInventoryData(data.session.access_token);
}

function toggleSidebar(open) {
  sidebar.classList.toggle("open", open);
  drawerBackdrop.hidden = !open;
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
}

menuToggle.addEventListener("click", () => {
  toggleSidebar(!sidebar.classList.contains("open"));
});

drawerBackdrop.addEventListener("click", () => toggleSidebar(false));

navLinks.forEach((link) => {
  link.addEventListener("click", () => {
    const target = link.getAttribute("href");
    if (["#dashboard", "#daftar-item", "#barang-masuk", "#barang-keluar", "#transaksi", "#pengguna"].includes(target)) showView(target);
    if (window.innerWidth <= 960) toggleSidebar(false);
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !elements.itemLifecycleModal.hidden && !itemLifecycleSubmitting) {
    closeItemLifecycle();
    return;
  }
  if (event.key === "Escape" && !elements.editItemModal.hidden && !itemEditSubmitting) {
    closeEditItem();
    return;
  }
  if (event.key === "Escape" && !elements.cancelTransactionModal.hidden && !cancellationSubmitting) {
    closeCancellationDialog();
    return;
  }
  if (event.key === "Escape" && !elements.transactionModal.hidden) {
    closeTransactionDetails();
    return;
  }
  if (event.key === "Escape" && !elements.itemModal.hidden) {
    closeItemDetails();
    return;
  }
  if (event.key === "Escape" && sidebar.classList.contains("open")) {
    toggleSidebar(false);
    menuToggle.focus();
  }
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 960 && sidebar.classList.contains("open")) {
    toggleSidebar(false);
  }
});

searchInput.addEventListener("input", () => {
  const active = searchInput.value.trim().length > 0;
  searchBox.classList.toggle("is-searching", active);
  searchBox.title = active ? `Menapis item: ${searchInput.value.trim()}` : "";
  if (loadedItems.length) renderStockAlerts(filterItems());
});

elements.retryData.addEventListener("click", retryInventoryData);
elements.registerRetry.addEventListener("click", retryInventoryData);
elements.retryTransactions.addEventListener("click", refreshTransactionsData);
elements.retryUsers.addEventListener("click", refreshUsersData);
elements.openCreateItem.addEventListener("click", () => openCreateItemPanel());
elements.closeCreateItem.addEventListener("click", closeCreateItemPanel);
[
  elements.createItemCategory, elements.createItemName, elements.createItemUnit,
  elements.createItemCost, elements.createItemMinimum
].forEach((control) => control.addEventListener("input", markCreateItemMaterialChange));
elements.createItemForm.addEventListener("submit", submitCreateItem);
elements.retryCreateItem.addEventListener("click", submitCreateItem);
elements.continueToIncoming.addEventListener("click", continueCreatedItemToIncoming);
elements.quickBarangMasuk.addEventListener("click", () => {
  window.location.hash = "#barang-masuk";
});
elements.quickBarangKeluar.addEventListener("click", () => {
  window.location.hash = "#barang-keluar";
});
elements.incomingItemSearch.addEventListener("input", populateIncomingItems);
elements.incomingItem.addEventListener("change", () => {
  elements.incomingUnitCost.value = "";
  updateIncomingItemSummary();
  markIncomingMaterialChange();
});
[
  elements.incomingQuantity, elements.incomingUnitCost, elements.incomingNotes
].forEach((control) => control.addEventListener("input", markIncomingMaterialChange));
elements.incomingForm.addEventListener("submit", submitIncomingTransaction);
elements.retryIncoming.addEventListener("click", submitIncomingTransaction);
elements.outgoingItemSearch.addEventListener("input", populateOutgoingItems);
elements.outgoingItem.addEventListener("change", () => {
  updateOutgoingItemSummary();
  markOutgoingMaterialChange();
});
[
  elements.outgoingQuantity, elements.outgoingRecipient, elements.outgoingDepartment,
  elements.outgoingPurpose, elements.outgoingNotes
].forEach((control) => control.addEventListener("input", markOutgoingMaterialChange));
elements.outgoingForm.addEventListener("submit", submitOutgoingTransaction);
elements.retryOutgoing.addEventListener("click", submitOutgoingTransaction);
elements.registerMissingItem.addEventListener("click", () => {
  const query = elements.incomingItemSearch.value.trim();
  window.location.hash = "#daftar-item";
  showView("#daftar-item");
  openCreateItemPanel(query);
});
[
  elements.itemSearch, elements.categoryFilter, elements.stockFilter,
  elements.apiStatusFilter, elements.itemSort
].forEach((control) => control.addEventListener("input", () => {
  registerPage = 1;
  renderRegister();
}));
elements.previousPage.addEventListener("click", () => {
  if (registerPage > 1) {
    registerPage -= 1;
    renderRegister();
    elements.registerView.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});
elements.nextPage.addEventListener("click", () => {
  registerPage += 1;
  renderRegister();
  elements.registerView.scrollIntoView({ behavior: "smooth", block: "start" });
});
[elements.itemRows, elements.itemCards].forEach((container) => {
  container.addEventListener("click", (event) => {
    const addStockTarget = event.target.closest("[data-add-stock-id]");
    if (addStockTarget) {
      event.stopPropagation();
      goToIncomingItem(addStockTarget.dataset.addStockId);
      return;
    }
    const target = event.target.closest("[data-item-id]");
    if (target) openItemDetails(target.dataset.itemId, target);
  });
});
elements.itemRows.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    if (event.target.closest("[data-add-stock-id]")) return;
    const target = event.target.closest("[data-item-id]");
    if (target) {
      event.preventDefault();
      openItemDetails(target.dataset.itemId, target);
    }
  }
});
elements.closeItemModal.addEventListener("click", closeItemDetails);
elements.detailAddStock.addEventListener("click", () => {
  goToIncomingItem(elements.detailAddStock.dataset.addStockId);
});
elements.detailEditItem.addEventListener("click", openEditItem);
elements.detailLifecycleItem.addEventListener("click", openItemLifecycle);
elements.closeEditItem.addEventListener("click", closeEditItem);
elements.editItemBack.addEventListener("click", closeEditItem);
elements.editItemModal.addEventListener("click", (event) => {
  if (event.target === elements.editItemModal) closeEditItem();
});
elements.editItemForm.addEventListener("submit", submitItemEdit);
elements.closeItemLifecycle.addEventListener("click", closeItemLifecycle);
elements.itemLifecycleBack.addEventListener("click", closeItemLifecycle);
elements.itemLifecycleModal.addEventListener("click", (event) => {
  if (event.target === elements.itemLifecycleModal) closeItemLifecycle();
});
elements.itemLifecycleForm.addEventListener("submit", submitItemLifecycle);
elements.itemModal.addEventListener("click", (event) => {
  if (event.target === elements.itemModal) closeItemDetails();
});
[
  elements.transactionSearch, elements.transactionStatusFilter, elements.transactionTypeFilter
].forEach((control) => control.addEventListener("input", renderTransactions));
[elements.transactionRows, elements.transactionCards].forEach((container) => {
  container.addEventListener("click", (event) => {
    const target = event.target.closest("[data-transaction-id]");
    if (target) openTransactionDetails(target.dataset.transactionId, target);
  });
});
elements.transactionRows.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    const target = event.target.closest("[data-transaction-id]");
    if (target) {
      event.preventDefault();
      openTransactionDetails(target.dataset.transactionId, target);
    }
  }
});
elements.closeTransactionModal.addEventListener("click", closeTransactionDetails);
elements.transactionModal.addEventListener("click", (event) => {
  if (event.target === elements.transactionModal) closeTransactionDetails();
});
elements.cancelTransactionButton.addEventListener("click", openCancellationDialog);
elements.closeCancelTransaction.addEventListener("click", closeCancellationDialog);
elements.cancelTransactionBack.addEventListener("click", closeCancellationDialog);
elements.cancelTransactionModal.addEventListener("click", (event) => {
  if (event.target === elements.cancelTransactionModal) closeCancellationDialog();
});
elements.cancelTransactionForm.addEventListener("submit", submitCancellation);
elements.logoutButton.addEventListener("click", signOut);
elements.authLogout.addEventListener("click", signOut);
[
  elements.userManagementRows, elements.userManagementCards
].forEach((container) => container.addEventListener("click", (event) => {
  const button = event.target.closest("[data-user-action]");
  if (button) submitUserDecision(button);
}));
elements.authRetry.addEventListener("click", () => {
  if (authRetryMode === "logout") {
    signOut();
  } else if (authRetryMode === "access" && currentSession) {
    checkApplicationAccess(currentSession);
  } else if (!window.google?.accounts?.id) {
    window.location.reload();
  } else {
    initializeAuth();
  }
});
elements.userAvatarImage.addEventListener("error", () => {
  elements.userAvatarImage.hidden = true;
  elements.userAvatarFallback.hidden = false;
});
window.addEventListener("hashchange", () => showView(window.location.hash));
showView(window.location.hash);
initializeAuth();

if ("serviceWorker" in navigator) {
  // Versi baru siap dipasang: muat semula sekali supaya telefon tidak kekal pada paparan lama.
  // Hanya sejurus selepas dibuka dan tiada borang sedang diisi.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let updateReloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const typing = [...document.querySelectorAll("main input:not([type=checkbox]), main textarea")].some((field) => field.value.trim());
    if (!hadController || updateReloaded || typing || performance.now() > 30000) return;
    updateReloaded = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js", { scope: "./" })
      .catch(() => console.warn("Sokongan luar talian tidak dapat dimulakan."));
  });
}
