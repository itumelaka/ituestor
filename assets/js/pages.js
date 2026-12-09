// Halaman tambahan ITU eSTOR. Bergantung pada global dalam app.js
// (currentSession, currentApplicationUser, API_BASE_URL, escapeHtml, signOut, registerExtraView, showView).

const ROLE_DESCRIPTIONS = [
  ["SUPER_ADMIN", "Semua tindakan, termasuk urus pengguna dan peranan."],
  ["ADMIN_STOR", "Daftar/sunting item, Barang Masuk/Keluar, batal transaksi, lulus permohonan."],
  ["PEMBANTU_STOR", "Rekod Barang Masuk/Keluar dan buat permohonan."],
  ["VIEWER", "Lihat inventori, transaksi dan laporan sahaja."]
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

registerExtraView("#tetapan", { title: "Tetapan", onShow: renderSettings });
pageElement("revokeSessions").addEventListener("click", revokeAllSessions);
pageElement("settingsLogout").addEventListener("click", () => signOut());

showView(window.location.hash);
