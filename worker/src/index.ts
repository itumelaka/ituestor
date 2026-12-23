interface Env {
	APP_ENV: string;
	SPREADSHEET_ID: string;
	MASTER_ITEM_SHEET: string;
	USERS_SHEET: string;
	TRANSACTIONS_SHEET: string;
	AUDIT_LOG_SHEET: string;
	REQUESTS_SHEET?: string;
	GOOGLE_CLIENT_ID: string;
	SESSION_SECRET: string;
	APP_URL?: string;
	EMAIL_WEBHOOK_URL?: string;
	EMAIL_WEBHOOK_SECRET?: string;
	GOOGLE_SERVICE_ACCOUNT_EMAIL: string;
	GOOGLE_PRIVATE_KEY_ID: string;
	GOOGLE_PRIVATE_KEY: string;
	SESSION_NOT_BEFORE?: string;
	RATE_LIMIT_AUTH?: RateLimit;
	RATE_LIMIT_API?: RateLimit;
}

interface RateLimit {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

const PRODUCTION_ORIGINS = new Set(["https://itumelaka.github.io"]);
const DEVELOPMENT_ORIGINS = new Set([
	"http://localhost:3000",
	"http://localhost:5173",
	"http://127.0.0.1:3000",
	"http://127.0.0.1:5173",
]);

const ALLOWED_ROLES = new Set([
	"SUPER_ADMIN",
	"ADMIN_STOR",
	"PEMBANTU_STOR",
	"VIEWER",
]);
const WRITE_ROLES = new Set(["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"]);
const CREATE_ITEM_ROLES = new Set(["SUPER_ADMIN", "ADMIN_STOR"]);
const MANAGE_ITEM_ROLES = new Set(["SUPER_ADMIN", "ADMIN_STOR"]);
const CANCEL_TRANSACTION_ROLES = new Set(["SUPER_ADMIN", "ADMIN_STOR"]);
const CATEGORY_PREFIXES = new Map([
	["ALAT TULIS", "AT"],
	["BAHAN KIMIA", "BK"],
	["HOUSE HOLD", "HH"],
	["LAIN-LAIN", "LL"],
]);
const POSITIVE_TRANSACTION_TYPES = new Set([
	"MASUK",
	"PELARASAN_TAMBAH",
	"PULANGAN",
]);
const NEGATIVE_TRANSACTION_TYPES = new Set([
	"KELUAR",
	"PELARASAN_TOLAK",
	"ROSAK_LUPUS",
]);
const MAX_JSON_BODY_BYTES = 16 * 1024;
const DEFAULT_TRANSACTION_LIMIT = 200;
const MAX_TRANSACTION_LIMIT = 500;
const MAX_RANGED_TRANSACTION_LIMIT = 5000;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const IDEMPOTENCY_KEY_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface GoogleTokenResponse {
	access_token: string;
	token_type: string;
	expires_in: number;
}

interface SheetsValuesResponse {
	range: string;
	majorDimension: string;
	values?: string[][];
}

interface GoogleIdTokenPayload {
	iss?: string;
	aud?: string;
	sub?: string;
	exp?: number;
	iat?: number;
	email?: string;
	email_verified?: boolean | string;
	name?: string;
	picture?: string;
}

interface SessionTokenPayload {
	iss?: string;
	sub?: string;
	name?: string;
	picture?: string;
	iat?: number;
	exp?: number;
}

interface GoogleJwk extends JsonWebKey {
	kid?: string;
}

interface GoogleIdentity {
	email: string;
	nama: string;
	picture: string;
}

interface VerifiedIdentity {
	email: string;
	nama: string;
	issuedAt: number;
}

interface AuthorizedUser {
	userId: string;
	nama: string;
	email: string;
	role: string;
	status: string;
}

interface AccessDecisionPayload {
	role: string;
}

interface IncomingTransactionPayload {
	itemId: string;
	kuantiti: number;
	kosSeunit: number;
	pihakTerlibat: string;
	bahagian: string;
	tujuan: string;
	catatan: string;
}

interface OutgoingTransactionPayload {
	itemId: string;
	kuantiti: number;
	pihakTerlibat: string;
	bahagian: string;
	tujuan: string;
	catatan: string;
}

interface TransactionResult {
	transactionId: string;
	timestamp: string;
	itemId: string;
	jenis: "MASUK" | "KELUAR";
	kuantiti: number;
	kosSeunit: number;
	jumlahNilai: number;
	pihakTerlibat: string;
	bahagian: string;
	tujuan: string;
	catatan: string;
	createdByName: string;
	createdByEmail: string;
	status: "SAH";
}

interface PublicTransaction {
	transactionId: string;
	timestamp: string;
	itemId: string;
	jenis: string;
	kuantiti: number | null;
	kosSeunit: number | null;
	jumlahNilai: number | null;
	pihakTerlibat: string;
	bahagian: string;
	tujuan: string;
	catatan: string;
	createdByEmail: string;
	createdByName: string;
	status: string;
	itemName: string;
	kategori: string;
	unit: string;
}

interface CreateItemPayload {
	kategori: string;
	namaItem: string;
	unit: string;
	kosSeunit: number;
	stokMinimum: number;
}

interface CreatedItemResult extends CreateItemPayload {
	itemId: string;
	stokAwal: 0;
	status: "AKTIF";
	createdAt: string;
	updatedAt: string;
}

type EditableItemField = "namaItem" | "unit" | "kosSeunit" | "stokMinimum";

interface ItemMetadataUpdate {
	provided: Set<EditableItemField>;
	namaItem?: string;
	unit?: string;
	kosSeunit?: number;
	stokMinimum?: number;
}

interface ItemStatusUpdate {
	status: "AKTIF" | "TIDAK_AKTIF";
	sebab: string;
}

class ApiError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
		readonly details?: Record<string, unknown>,
	) {
		super(message);
	}
}

function originFromUrl(value: string | undefined): string | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		return url.protocol === "https:" ? url.origin : null;
	} catch {
		return null;
	}
}

/** Origin yang dibenarkan: APP_URL + GitHub Pages; localhost hanya bila APP_ENV bukan production. */
function allowedOrigin(request: Request, env: Env): string | null {
	const origin = request.headers.get("Origin");
	if (!origin) return null;
	if (PRODUCTION_ORIGINS.has(origin) || origin === originFromUrl(env.APP_URL)) return origin;
	if (env.APP_ENV !== "production" && DEVELOPMENT_ORIGINS.has(origin)) return origin;
	return null;
}

const SECURITY_HEADERS: Record<string, string> = {
	"Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
	"Cache-Control": "no-store",
	"Cross-Origin-Resource-Policy": "cross-origin",
	"Permissions-Policy": "camera=(), microphone=(), geolocation=()",
	"Referrer-Policy": "no-referrer",
	"Strict-Transport-Security": "max-age=31536000; includeSubDomains",
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
};

function withSecurityHeaders(response: Response): Response {
	const headers = new Headers(response.headers);
	for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

function clientKey(request: Request): string {
	return request.headers.get("CF-Connecting-IP")?.trim() || "unknown";
}

/** Had kadar per IP. Binding pilihan: jika tiada (ujian/dev), had dilangkau. */
async function rateLimited(request: Request, env: Env, pathname: string): Promise<boolean> {
	const limiter = pathname.startsWith("/auth/")
		? env.RATE_LIMIT_AUTH
		: pathname.startsWith("/api/")
			? env.RATE_LIMIT_API
			: undefined;
	if (!limiter) return false;
	try {
		const { success } = await limiter.limit({ key: `${pathname.startsWith("/auth/") ? "auth" : "api"}:${clientKey(request)}` });
		return !success;
	} catch (error) {
		console.error(JSON.stringify({ message: "rate limiter failed", error: String(error) }));
		return false;
	}
}

function getCorsHeaders(origin: string): Headers {
	return new Headers({
		"Access-Control-Allow-Origin": origin,
		"Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key",
		"Access-Control-Max-Age": "86400",
		Vary: "Origin",
	});
}

function addCorsHeaders(response: Response, origin: string | null): Response {
	if (!origin) {
		return response;
	}

	const headers = new Headers(response.headers);
	getCorsHeaders(origin).forEach((value, key) => headers.set(key, value));

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

function errorResponse(error: ApiError): Response {
	return Response.json(
		{
			success: false,
			error: error.code,
			message: error.message,
			...(error.details ?? {}),
		},
		{ status: error.status },
	);
}

function normalizeEmail(value: unknown): string {
	return String(value ?? "").trim().toLowerCase();
}

function base64UrlEncode(input: string | ArrayBuffer): string {
	let binary: string;

	if (typeof input === "string") {
		binary = unescape(encodeURIComponent(input));
	} else {
		const bytes = new Uint8Array(input);
		binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
	}

	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/g, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
	const normalizedPem = pem.replace(/\\n/g, "\n");
	const base64 = normalizedPem
		.replace("-----BEGIN PRIVATE KEY-----", "")
		.replace("-----END PRIVATE KEY-----", "")
		.replace(/\s/g, "");

	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);

	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}

	return bytes.buffer;
}

async function getGoogleAccessToken(env: Env): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const encodedHeader = base64UrlEncode(JSON.stringify({
		alg: "RS256",
		typ: "JWT",
		kid: env.GOOGLE_PRIVATE_KEY_ID,
	}));
	const encodedClaims = base64UrlEncode(JSON.stringify({
		iss: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
		scope: "https://www.googleapis.com/auth/spreadsheets",
		aud: "https://oauth2.googleapis.com/token",
		iat: now,
		exp: now + 3600,
	}));
	const unsignedJwt = `${encodedHeader}.${encodedClaims}`;

	const privateKey = await crypto.subtle.importKey(
		"pkcs8",
		pemToArrayBuffer(env.GOOGLE_PRIVATE_KEY),
		{
			name: "RSASSA-PKCS1-v1_5",
			hash: "SHA-256",
		},
		false,
		["sign"],
	);
	const signature = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		privateKey,
		new TextEncoder().encode(unsignedJwt),
	);
	const assertion = `${unsignedJwt}.${base64UrlEncode(signature)}`;

	const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
		},
		body: new URLSearchParams({
			grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
			assertion,
		}),
	});

	if (!tokenResponse.ok) {
		throw new ApiError(
			500,
			"GOOGLE_AUTH_ERROR",
			"Perkhidmatan data tidak dapat disahkan.",
		);
	}

	const tokenData = await tokenResponse.json<GoogleTokenResponse>();
	if (!tokenData.access_token) {
		throw new ApiError(
			500,
			"GOOGLE_AUTH_ERROR",
			"Perkhidmatan data tidak dapat disahkan.",
		);
	}
	return tokenData.access_token;
}

async function getSheetValues(
	env: Env,
	sheetName: string,
	googleAccessToken: string,
): Promise<SheetsValuesResponse> {
	const range = encodeURIComponent(`${sheetName}!A:Z`);
	const sheetsResponse = await fetch(
		`https://sheets.googleapis.com/v4/spreadsheets/${env.SPREADSHEET_ID}/values/${range}`,
		{
			headers: {
				Authorization: `Bearer ${googleAccessToken}`,
			},
		},
	);

	if (!sheetsResponse.ok) {
		throw new ApiError(
			500,
			"GOOGLE_SHEETS_ERROR",
			"Data aplikasi tidak dapat dibaca.",
		);
	}

	return sheetsResponse.json<SheetsValuesResponse>();
}

function rowsToRecords(sheetData: SheetsValuesResponse): Array<Record<string, string>> {
	const rows = sheetData.values ?? [];
	const headers = (rows[0] ?? []).map((header) => String(header).trim());

	return rows.slice(1).map((row) => Object.fromEntries(
		headers.map((header, index) => [header, String(row[index] ?? "").trim()]),
	));
}

function sheetHeaders(sheetData: SheetsValuesResponse): string[] {
	return (sheetData.values?.[0] ?? []).map((header) => String(header).trim());
}

async function appendSheetRecord(
	env: Env,
	sheetName: string,
	googleAccessToken: string,
	headers: string[],
	record: Record<string, string | number>,
): Promise<void> {
	if (headers.length === 0) {
		throw new ApiError(500, "WRITE_FAILED", "Rekod tidak dapat disimpan.");
	}

	const range = encodeURIComponent(`${sheetName}!A:Z`);
	let response: Response;
	try {
		response = await fetch(
			`https://sheets.googleapis.com/v4/spreadsheets/${env.SPREADSHEET_ID}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${googleAccessToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					majorDimension: "ROWS",
					values: [headers.map((header) => record[header] ?? "")],
				}),
			},
		);
	} catch {
		throw new ApiError(500, "WRITE_FAILED", "Rekod tidak dapat disimpan.");
	}

	if (!response.ok) {
		throw new ApiError(500, "WRITE_FAILED", "Rekod tidak dapat disimpan.");
	}
}

function columnName(index: number): string {
	let value = index + 1;
	let result = "";
	while (value > 0) {
		const remainder = (value - 1) % 26;
		result = String.fromCharCode(65 + remainder) + result;
		value = Math.floor((value - 1) / 26);
	}
	return result;
}

async function updateSheetCell(
	env: Env,
	sheetName: string,
	googleAccessToken: string,
	columnIndex: number,
	rowNumber: number,
	value: string,
): Promise<void> {
	if (columnIndex < 0 || rowNumber < 2) {
		throw new ApiError(500, "WRITE_FAILED", "Transaksi tidak dapat dikemas kini.");
	}
	const range = encodeURIComponent(`${sheetName}!${columnName(columnIndex)}${rowNumber}`);
	let response: Response;
	try {
		response = await fetch(
			`https://sheets.googleapis.com/v4/spreadsheets/${env.SPREADSHEET_ID}/values/${range}?valueInputOption=RAW`,
			{
				method: "PUT",
				headers: {
					Authorization: `Bearer ${googleAccessToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					majorDimension: "ROWS",
					values: [[value]],
				}),
			},
		);
	} catch {
		throw new ApiError(500, "WRITE_FAILED", "Transaksi tidak dapat dikemas kini.");
	}
	if (!response.ok) {
		throw new ApiError(500, "WRITE_FAILED", "Transaksi tidak dapat dikemas kini.");
	}
}

async function updateSheetCells(
	env: Env,
	sheetName: string,
	googleAccessToken: string,
	updates: Array<{ columnIndex: number; rowNumber: number; value: string | number }>,
): Promise<void> {
	if (
		updates.length === 0 ||
		updates.some(({ columnIndex, rowNumber }) => columnIndex < 0 || rowNumber < 2)
	) {
		throw new ApiError(500, "WRITE_FAILED", "Item tidak dapat dikemas kini.");
	}

	let response: Response;
	try {
		response = await fetch(
			`https://sheets.googleapis.com/v4/spreadsheets/${env.SPREADSHEET_ID}/values:batchUpdate`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${googleAccessToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					valueInputOption: "RAW",
					data: updates.map(({ columnIndex, rowNumber, value }) => ({
						range: `${sheetName}!${columnName(columnIndex)}${rowNumber}`,
						majorDimension: "ROWS",
						values: [[value]],
					})),
				}),
			},
		);
	} catch {
		throw new ApiError(500, "WRITE_FAILED", "Item tidak dapat dikemas kini.");
	}
	if (!response.ok) {
		throw new ApiError(500, "WRITE_FAILED", "Item tidak dapat dikemas kini.");
	}
}

async function readJsonBody(request: Request): Promise<unknown> {
	const contentType = request.headers.get("Content-Type") ?? "";
	if (!contentType.toLowerCase().includes("application/json")) {
		throw new ApiError(400, "INVALID_JSON", "Badan permintaan mesti JSON yang sah.");
	}

	const contentLength = Number(request.headers.get("Content-Length") ?? 0);
	if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
		throw new ApiError(400, "VALIDATION_ERROR", "Badan permintaan terlalu besar.");
	}

	const reader = request.body?.getReader();
	if (!reader) {
		throw new ApiError(400, "INVALID_JSON", "Badan permintaan mesti JSON yang sah.");
	}

	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_JSON_BODY_BYTES) {
			await reader.cancel();
			throw new ApiError(400, "VALIDATION_ERROR", "Badan permintaan terlalu besar.");
		}
		chunks.push(value);
	}

	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}

	try {
		return JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		throw new ApiError(400, "INVALID_JSON", "Badan permintaan mesti JSON yang sah.");
	}
}

function requiredText(
	value: unknown,
	fieldName: string,
	maxLength: number,
	optional = false,
): string {
	if (typeof value !== "string") {
		if (optional && (value === undefined || value === null)) return "";
		throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} tidak sah.`);
	}
	const normalized = value.trim();
	if ((!optional && !normalized) || normalized.length > maxLength) {
		throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} tidak sah.`);
	}
	return normalized;
}

function requiredNumber(
	value: unknown,
	fieldName: string,
	allowZero: boolean,
	maximum: number,
	requireTwoDecimals = false,
): number {
	if (
		(typeof value !== "number" && typeof value !== "string") ||
		(typeof value === "string" && !value.trim())
	) {
		throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} tidak sah.`);
	}
	const number = Number(value);
	if (
		!Number.isFinite(number) ||
		(allowZero ? number < 0 : number <= 0) ||
		number > maximum ||
		(requireTwoDecimals && Math.abs(number * 100 - Math.round(number * 100)) > 1e-8)
	) {
		throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} tidak sah.`);
	}
	return number;
}

function validateIncomingTransaction(value: unknown): IncomingTransactionPayload {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat transaksi tidak sah.");
	}
	const body = value as Record<string, unknown>;
	return {
		itemId: requiredText(body.itemId, "Item", 80),
		kuantiti: requiredNumber(body.kuantiti, "Kuantiti", false, 1_000_000_000),
		kosSeunit: requiredNumber(body.kosSeunit, "Kos seunit", true, 1_000_000_000, true),
		pihakTerlibat: requiredText(body.pihakTerlibat, "Pihak terlibat", 160, true),
		bahagian: requiredText(body.bahagian, "Bahagian", 120, true),
		tujuan: requiredText(body.tujuan, "Tujuan", 300, true),
		catatan: requiredText(body.catatan, "Catatan", 1000, true),
	};
}

function validateOutgoingTransaction(value: unknown): OutgoingTransactionPayload {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat transaksi tidak sah.");
	}
	const body = value as Record<string, unknown>;
	return {
		itemId: requiredText(body.itemId, "Item", 80),
		kuantiti: requiredNumber(body.kuantiti, "Kuantiti", false, 1_000_000_000),
		pihakTerlibat: requiredText(body.pihakTerlibat, "Penerima", 160),
		bahagian: requiredText(body.bahagian, "Bahagian", 120),
		tujuan: requiredText(body.tujuan, "Tujuan", 300),
		catatan: requiredText(body.catatan, "Catatan", 1000, true),
	};
}

function normalizeSpaces(value: string): string {
	return value.normalize("NFKC").trim().replace(/\s+/g, " ");
}

function normalizedLookupText(value: unknown): string {
	return normalizeSpaces(String(value ?? "")).toLocaleLowerCase("ms");
}

function normalizedItemId(value: string): string {
	let decoded: string;
	try {
		decoded = decodeURIComponent(value);
	} catch {
		throw new ApiError(404, "ITEM_NOT_FOUND", "Item tidak ditemui.");
	}
	const itemId = normalizeSpaces(decoded);
	if (!itemId || itemId.length > 80 || /[\u0000-\u001F\u007F]/.test(itemId)) {
		throw new ApiError(404, "ITEM_NOT_FOUND", "Item tidak ditemui.");
	}
	return itemId;
}

function strictNonNegativeNumber(
	value: unknown,
	fieldName: string,
	maximum: number,
	requireTwoDecimals = false,
): number {
	if (
		(typeof value !== "number" && typeof value !== "string") ||
		(typeof value === "string" && !/^\d+(?:\.\d+)?$/.test(value.trim()))
	) {
		throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} tidak sah.`);
	}
	const number = Number(value);
	if (
		!Number.isFinite(number) ||
		number < 0 ||
		number > maximum ||
		(requireTwoDecimals && Math.abs(number * 100 - Math.round(number * 100)) > 1e-8)
	) {
		throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} tidak sah.`);
	}
	return number;
}

function validateCreateItem(value: unknown): CreateItemPayload {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat item tidak sah.");
	}
	const body = value as Record<string, unknown>;
	const categoryInput = requiredText(body.kategori, "Kategori", 40);
	const kategori = normalizeSpaces(categoryInput).toLocaleUpperCase("ms");
	if (!CATEGORY_PREFIXES.has(kategori)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Kategori tidak sah.");
	}

	const namaItem = normalizeSpaces(requiredText(body.namaItem, "Nama item", 160));
	const unit = normalizeSpaces(requiredText(body.unit, "Unit", 40))
		.toLocaleUpperCase("ms");
	if (/[\u0000-\u001F\u007F]/.test(namaItem) || /[\u0000-\u001F\u007F]/.test(unit)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat teks tidak sah.");
	}

	return {
		kategori,
		namaItem,
		unit,
		kosSeunit: strictNonNegativeNumber(
			body.kosSeunit,
			"Kos seunit",
			1_000_000_000,
			true,
		),
		stokMinimum: strictNonNegativeNumber(
			body.stokMinimum,
			"Stok minimum",
			1_000_000_000,
		),
	};
}

function validateItemMetadataUpdate(value: unknown): ItemMetadataUpdate {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat item tidak sah.");
	}
	const body = value as Record<string, unknown>;
	const provided = new Set<EditableItemField>();
	const result: ItemMetadataUpdate = { provided };

	if (Object.hasOwn(body, "namaItem")) {
		provided.add("namaItem");
		result.namaItem = normalizeSpaces(requiredText(body.namaItem, "Nama item", 160));
		if (/[ -]/.test(result.namaItem)) {
			throw new ApiError(400, "VALIDATION_ERROR", "Nama item tidak sah.");
		}
	}
	if (Object.hasOwn(body, "unit")) {
		provided.add("unit");
		result.unit = normalizeSpaces(requiredText(body.unit, "Unit", 40)).toLocaleUpperCase("ms");
		if (/[ -]/.test(result.unit)) {
			throw new ApiError(400, "VALIDATION_ERROR", "Unit tidak sah.");
		}
	}
	if (Object.hasOwn(body, "kosSeunit")) {
		provided.add("kosSeunit");
		result.kosSeunit = strictNonNegativeNumber(body.kosSeunit, "Kos seunit", 1_000_000_000, true);
	}
	if (Object.hasOwn(body, "stokMinimum")) {
		provided.add("stokMinimum");
		result.stokMinimum = strictNonNegativeNumber(body.stokMinimum, "Stok minimum", 1_000_000_000);
	}
	if (provided.size === 0) {
		throw new ApiError(400, "VALIDATION_ERROR", "Sekurang-kurangnya satu medan boleh sunting diperlukan.");
	}
	return result;
}

function validateItemStatusUpdate(value: unknown): ItemStatusUpdate {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat status item tidak sah.");
	}
	const body = value as Record<string, unknown>;
	const status = normalizeSpaces(requiredText(body.status, "Status", 30)).toLocaleUpperCase("ms");
	if (status !== "AKTIF" && status !== "TIDAK_AKTIF") {
		throw new ApiError(400, "VALIDATION_ERROR", "Status item tidak sah.");
	}
	const sebab = requiredText(body.sebab, "Sebab", 500);
	if (sebab.length < 5 || /[ -]/.test(sebab)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Sebab mesti antara 5 hingga 500 aksara.");
	}
	return { status, sebab };
}

function idempotencyKey(request: Request): string {
	const key = request.headers.get("Idempotency-Key")?.trim() ?? "";
	if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
		throw new ApiError(
			400,
			"INVALID_IDEMPOTENCY_KEY",
			"Kunci idempotensi UUID yang sah diperlukan.",
		);
	}
	return key.toLowerCase();
}

async function stableId(prefix: "TXN" | "AUD" | "USR" | "REQ", key: string): Promise<string> {
	// ID deterministik menjadikan helaian pengeluaran sebagai stor idempotensi
	// kekal tanpa bergantung pada memori Worker.
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(`${prefix}:${key}`),
	);
	const suffix = Array.from(new Uint8Array(digest).slice(0, 12), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("").toUpperCase();
	return `${prefix}-${suffix}`;
}

function itemRecord(result: CreatedItemResult): Record<string, string | number> {
	// Rekod ciptaan aplikasi menggunakan konvensyen sumber NEW_ITEM / 0;
	// tab dan baris legasi tidak disentuh.
	return {
		ITEM_ID: result.itemId,
		KATEGORI: result.kategori,
		NAMA_ITEM: result.namaItem,
		NAMA_ITEM_ASAL: result.namaItem,
		UNIT: result.unit,
		KOS_SEUNIT: result.kosSeunit,
		STOK_AWAL: 0,
		STOK_MINIMUM: result.stokMinimum,
		STATUS: "AKTIF",
		SUMBER_TAB: "NEW_ITEM",
		SUMBER_BARIS: 0,
		CREATED_AT: result.createdAt,
		UPDATED_AT: result.updatedAt,
	};
}

function publicItemResult(result: CreatedItemResult) {
	return {
		itemId: result.itemId,
		kategori: result.kategori,
		namaItem: result.namaItem,
		unit: result.unit,
		kosSeunit: result.kosSeunit,
		stokAwal: result.stokAwal,
		stokMinimum: result.stokMinimum,
		status: result.status,
		createdAt: result.createdAt,
		updatedAt: result.updatedAt,
	};
}

function itemMatchesPayload(
	record: Record<string, string>,
	payload: CreateItemPayload,
): boolean {
	return normalizedLookupText(record.NAMA_ITEM) === normalizedLookupText(payload.namaItem) &&
		normalizeSpaces(record.KATEGORI).toLocaleUpperCase("ms") === payload.kategori &&
		normalizeSpaces(record.UNIT).toLocaleUpperCase("ms") === payload.unit;
}

function createdItemMatches(
	record: Record<string, string>,
	result: CreatedItemResult,
): boolean {
	return record.ITEM_ID === result.itemId &&
		itemMatchesPayload(record, result) &&
		Number(record.KOS_SEUNIT) === result.kosSeunit &&
		Number(record.STOK_AWAL) === 0 &&
		Number(record.STOK_MINIMUM) === result.stokMinimum &&
		String(record.STATUS ?? "").trim().toUpperCase() === "AKTIF";
}

function existingItemSummary(record: Record<string, string>) {
	return {
		itemId: record.ITEM_ID,
		kategori: record.KATEGORI,
		namaItem: record.NAMA_ITEM,
		unit: record.UNIT,
		status: record.STATUS,
	};
}

function managedItemSummary(record: Record<string, string>) {
	const itemNumber = (value: unknown): number => {
		const number = Number(String(value ?? "").replace("RM", "").replace(/,/g, "").trim());
		return Number.isFinite(number) ? number : 0;
	};
	return {
		itemId: record.ITEM_ID ?? "",
		kategori: record.KATEGORI ?? "",
		namaItem: record.NAMA_ITEM ?? "",
		unit: record.UNIT ?? "",
		kosSeunit: itemNumber(record.KOS_SEUNIT),
		stokAwal: itemNumber(record.STOK_AWAL),
		stokMinimum: itemNumber(record.STOK_MINIMUM),
		status: String(record.STATUS ?? "").trim().toUpperCase(),
		createdAt: record.CREATED_AT ?? "",
		updatedAt: record.UPDATED_AT ?? "",
	};
}

function sameRecordExcept(
	before: Record<string, string>,
	after: Record<string, string>,
	headers: string[],
	allowed: Set<string>,
): boolean {
	return headers.every((header) => allowed.has(header) || String(before[header] ?? "") === String(after[header] ?? ""));
}

function itemAuditRecord(
	auditId: string,
	action: "UPDATE" | "DEACTIVATE" | "REACTIVATE",
	itemId: string,
	user: AuthorizedUser,
	before: Record<string, unknown>,
	after: Record<string, unknown>,
	catatan: string,
): Record<string, string | number> {
	return {
		AUDIT_ID: auditId,
		TIMESTAMP: malaysiaTimestamp(),
		USER_EMAIL: user.email,
		USER_NAME: user.nama || user.email,
		ACTION: action,
		MODULE: "ITEM",
		RECORD_ID: itemId,
		BEFORE_JSON: JSON.stringify(before),
		AFTER_JSON: JSON.stringify(after),
		DEVICE_ID: "",
		IP_HASH: "",
		CATATAN: catatan,
	};
}

function nextItemId(records: Array<Record<string, string>>, prefix: string): string {
	const pattern = new RegExp(`^${prefix}-(\\d+)$`);
	let maximum = 0;
	const existingIds = new Set(records.map((record) => record.ITEM_ID));
	for (const record of records) {
		const match = String(record.ITEM_ID ?? "").trim().match(pattern);
		if (!match) continue;
		const sequence = Number(match[1]);
		if (Number.isSafeInteger(sequence)) maximum = Math.max(maximum, sequence);
	}

	let next = maximum + 1;
	while (next <= 9999) {
		const candidate = `${prefix}-${String(next).padStart(4, "0")}`;
		if (!existingIds.has(candidate)) return candidate;
		next += 1;
	}
	throw new ApiError(500, "WRITE_FAILED", "ID item baharu tidak dapat dijana.");
}

function parseCreatedItemAudit(record: Record<string, string>): CreatedItemResult | null {
	try {
		const value = JSON.parse(record.AFTER_JSON);
		if (
			!value ||
			typeof value !== "object" ||
			typeof value.itemId !== "string" ||
			typeof value.kategori !== "string" ||
			typeof value.namaItem !== "string" ||
			typeof value.unit !== "string" ||
			typeof value.createdAt !== "string" ||
			typeof value.updatedAt !== "string"
		) {
			return null;
		}
		const kosSeunit = Number(value.kosSeunit);
		const stokMinimum = Number(value.stokMinimum);
		if (!Number.isFinite(kosSeunit) || !Number.isFinite(stokMinimum)) return null;
		return {
			itemId: value.itemId,
			kategori: value.kategori,
			namaItem: value.namaItem,
			unit: value.unit,
			kosSeunit,
			stokAwal: 0,
			stokMinimum,
			status: "AKTIF",
			createdAt: value.createdAt,
			updatedAt: value.updatedAt,
		};
	} catch {
		return null;
	}
}

function malaysiaTimestamp(date = new Date()): string {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-CA", {
			timeZone: "Asia/Kuala_Lumpur",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
			hourCycle: "h23",
		}).formatToParts(date).map(({ type, value }) => [type, value]),
	);
	return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`;
}

function transactionRecord(result: TransactionResult): Record<string, string | number> {
	return {
		TRANSACTION_ID: result.transactionId,
		TIMESTAMP: result.timestamp,
		ITEM_ID: result.itemId,
		JENIS: result.jenis,
		KUANTITI: result.kuantiti,
		KOS_SEUNIT: result.kosSeunit,
		JUMLAH_NILAI: result.jumlahNilai,
		PIHAK_TERLIBAT: result.pihakTerlibat,
		BAHAGIAN: result.bahagian,
		TUJUAN: result.tujuan,
		CATATAN: result.catatan,
		CREATED_BY_EMAIL: result.createdByEmail,
		CREATED_BY_NAME: result.createdByName,
		STATUS: result.status,
	};
}

function matchesExistingTransaction(
	record: Record<string, string>,
	result: TransactionResult,
): boolean {
	const expected = transactionRecord(result);
	return Object.entries(expected).every(([header, value]) => {
		if (header === "TIMESTAMP") return true;
		if (typeof value === "number") return Number(record[header]) === value;
		return String(record[header] ?? "").trim() === String(value);
	});
}

function createItemPayloadMatches(
	result: CreatedItemResult,
	payload: CreateItemPayload,
): boolean {
	return result.kategori === payload.kategori &&
		normalizedLookupText(result.namaItem) === normalizedLookupText(payload.namaItem) &&
		result.unit === payload.unit &&
		result.kosSeunit === payload.kosSeunit &&
		result.stokMinimum === payload.stokMinimum;
}

function bearerToken(request: Request): string {
	const authorization = request.headers.get("Authorization");
	if (!authorization) {
		throw new ApiError(401, "AUTH_REQUIRED", "Log masuk diperlukan.");
	}

	const match = authorization.match(/^Bearer\s+(.+)$/i);
	const token = match?.[1]?.trim();
	if (!token) {
		throw new ApiError(401, "INVALID_TOKEN", "Sesi tidak sah atau telah tamat.");
	}
	return token;
}

const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const SESSION_ISSUER = "ituestor-api";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const CLOCK_SKEW_SECONDS = 60;
const MIN_SESSION_SECRET_LENGTH = 32;

let googleJwksCache: { keys: GoogleJwk[]; expiresAt: number } | null = null;

function invalidToken(): ApiError {
	return new ApiError(401, "INVALID_TOKEN", "Sesi tidak sah atau telah tamat.");
}

function base64UrlToBytes(value: string): Uint8Array {
	if (!/^[A-Za-z0-9_-]*$/.test(value)) throw invalidToken();
	const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
	const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
	let binary: string;
	try {
		binary = atob(padded);
	} catch {
		throw invalidToken();
	}
	return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJwtJson<T>(part: string): T {
	try {
		const parsed = JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
		return parsed as T;
	} catch {
		throw invalidToken();
	}
}

function splitJwt(token: string): [string, string, string] {
	const parts = token.split(".");
	if (parts.length !== 3 || parts.some((part) => !part) || token.length > 8192) {
		throw invalidToken();
	}
	return parts as [string, string, string];
}

function cleanDisplayText(value: unknown, maxLength: number): string {
	return normalizeSpaces(String(value ?? ""))
		.replace(/[\u0000-\u001F\u007F]/g, "")
		.slice(0, maxLength);
}

function safePictureUrl(value: unknown): string {
	const text = String(value ?? "").trim();
	if (!text || text.length > 1024) return "";
	try {
		const url = new URL(text);
		return url.protocol === "https:" && url.hostname.endsWith(".googleusercontent.com")
			? url.toString()
			: "";
	} catch {
		return "";
	}
}

function cacheMaxAgeSeconds(cacheControl: string | null): number {
	const match = cacheControl?.match(/max-age=(\d+)/i);
	const seconds = match ? Number(match[1]) : 3600;
	return Math.min(Math.max(seconds, 60), 24 * 60 * 60);
}

async function googleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
	if (!forceRefresh && googleJwksCache && googleJwksCache.expiresAt > Date.now()) {
		return googleJwksCache.keys;
	}

	let response: Response;
	try {
		response = await fetch(GOOGLE_JWKS_URL, { headers: { Accept: "application/json" } });
	} catch {
		throw new ApiError(500, "AUTH_SERVICE_ERROR", "Perkhidmatan pengesahan tidak dapat dihubungi.");
	}
	if (!response.ok) {
		throw new ApiError(500, "AUTH_SERVICE_ERROR", "Perkhidmatan pengesahan tidak tersedia.");
	}

	let keys: GoogleJwk[];
	try {
		const body = await response.json<{ keys?: GoogleJwk[] }>();
		keys = Array.isArray(body.keys) ? body.keys : [];
	} catch {
		throw new ApiError(500, "AUTH_SERVICE_ERROR", "Perkhidmatan pengesahan tidak tersedia.");
	}
	googleJwksCache = {
		keys,
		expiresAt: Date.now() + cacheMaxAgeSeconds(response.headers.get("Cache-Control")) * 1000,
	};
	return keys;
}

async function verifyGoogleIdToken(credential: string, env: Env): Promise<GoogleIdentity> {
	if (!env.GOOGLE_CLIENT_ID) {
		throw new ApiError(500, "AUTH_CONFIG_ERROR", "Konfigurasi pengesahan tidak lengkap.");
	}

	const [encodedHeader, encodedPayload, encodedSignature] = splitJwt(credential);
	const header = decodeJwtJson<{ alg?: string; kid?: string }>(encodedHeader);
	if (header.alg !== "RS256" || !header.kid) throw invalidToken();

	let jwk = (await googleJwks()).find((key) => key.kid === header.kid);
	if (!jwk) jwk = (await googleJwks(true)).find((key) => key.kid === header.kid);
	if (!jwk) throw invalidToken();

	let valid = false;
	try {
		const key = await crypto.subtle.importKey(
			"jwk",
			{ kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
			{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
			false,
			["verify"],
		);
		valid = await crypto.subtle.verify(
			"RSASSA-PKCS1-v1_5",
			key,
			base64UrlToBytes(encodedSignature),
			new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
		);
	} catch {
		valid = false;
	}
	if (!valid) throw invalidToken();

	const payload = decodeJwtJson<GoogleIdTokenPayload>(encodedPayload);
	const now = Math.floor(Date.now() / 1000);
	if (
		!GOOGLE_ISSUERS.has(String(payload.iss ?? "")) ||
		payload.aud !== env.GOOGLE_CLIENT_ID ||
		typeof payload.exp !== "number" ||
		payload.exp + CLOCK_SKEW_SECONDS < now ||
		(typeof payload.iat === "number" && payload.iat - CLOCK_SKEW_SECONDS > now)
	) {
		throw invalidToken();
	}

	const email = normalizeEmail(payload.email);
	const emailVerified = payload.email_verified === true || payload.email_verified === "true";
	if (!email || !emailVerified) {
		throw new ApiError(403, "EMAIL_REQUIRED", "Akaun Google tidak mempunyai e-mel yang disahkan.");
	}

	return {
		email,
		nama: cleanDisplayText(payload.name, 160) || email.split("@")[0] || "Pengguna eSTOR",
		picture: safePictureUrl(payload.picture),
	};
}

/** Tarikh/masa (ISO atau epoch saat). Token yang dikeluarkan sebelum ini ditolak. */
function revocationEpoch(value: unknown): number {
	const text = String(value ?? "").trim();
	if (!text) return 0;
	if (/^\d+$/.test(text)) return Number(text);
	const parsed = Date.parse(text);
	return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : 0;
}

/** Suis bunuh global: tetapkan var SESSION_NOT_BEFORE untuk log keluar semua pengguna. */
function sessionNotBefore(env: Env): number {
	return revocationEpoch(env.SESSION_NOT_BEFORE);
}

/** Lajur pilihan USERS.SESI_SAH_SELEPAS: token lebih awal daripada nilai ini dibatalkan. */
function assertSessionNotRevoked(identity: VerifiedIdentity, record: Record<string, string>): void {
	if (identity.issuedAt < revocationEpoch(record.SESI_SAH_SELEPAS)) throw invalidToken();
}

async function sessionKey(env: Env): Promise<CryptoKey> {
	if (!env.SESSION_SECRET || env.SESSION_SECRET.length < MIN_SESSION_SECRET_LENGTH) {
		throw new ApiError(500, "AUTH_CONFIG_ERROR", "Konfigurasi pengesahan tidak lengkap.");
	}
	return crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(env.SESSION_SECRET),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
}

async function issueSessionToken(
	identity: GoogleIdentity,
	env: Env,
): Promise<{ token: string; expiresAt: string }> {
	const key = await sessionKey(env);
	const now = Math.floor(Date.now() / 1000);
	const exp = now + SESSION_TTL_SECONDS;
	const payload: SessionTokenPayload = {
		iss: SESSION_ISSUER,
		sub: identity.email,
		name: identity.nama,
		iat: now,
		exp,
	};
	if (identity.picture) payload.picture = identity.picture;
	const unsigned = `${base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${base64UrlEncode(JSON.stringify(payload))}`;
	const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(unsigned));
	return {
		token: `${unsigned}.${base64UrlEncode(signature)}`,
		expiresAt: new Date(exp * 1000).toISOString(),
	};
}

async function verifySessionToken(
	request: Request,
	env: Env,
): Promise<VerifiedIdentity> {
	const token = bearerToken(request);
	const key = await sessionKey(env);
	const [encodedHeader, encodedPayload, encodedSignature] = splitJwt(token);
	const header = decodeJwtJson<{ alg?: string }>(encodedHeader);
	if (header.alg !== "HS256") throw invalidToken();

	const valid = await crypto.subtle.verify(
		"HMAC",
		key,
		base64UrlToBytes(encodedSignature),
		new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
	);
	if (!valid) throw invalidToken();

	const payload = decodeJwtJson<SessionTokenPayload>(encodedPayload);
	const now = Math.floor(Date.now() / 1000);
	const email = normalizeEmail(payload.sub);
	if (
		payload.iss !== SESSION_ISSUER ||
		typeof payload.exp !== "number" ||
		typeof payload.iat !== "number" ||
		payload.exp < now ||
		payload.iat > now + CLOCK_SKEW_SECONDS ||
		payload.exp - payload.iat > SESSION_TTL_SECONDS + CLOCK_SKEW_SECONDS ||
		payload.iat < sessionNotBefore(env) ||
		!email
	) {
		throw invalidToken();
	}

	return {
		email,
		nama: cleanDisplayText(payload.name, 160) || email.split("@")[0] || "Pengguna eSTOR",
		issuedAt: payload.iat,
	};
}

async function googleSignInRoute(request: Request, env: Env): Promise<Response> {
	const body = await readJsonBody(request);
	const credential = body && typeof body === "object" && !Array.isArray(body)
		? (body as Record<string, unknown>).credential
		: undefined;
	if (typeof credential !== "string" || !credential.trim()) {
		throw new ApiError(400, "VALIDATION_ERROR", "Kelayakan Google diperlukan.");
	}

	const identity = await verifyGoogleIdToken(credential.trim(), env);
	const session = await issueSessionToken(identity, env);
	return Response.json({
		success: true,
		token: session.token,
		expiresAt: session.expiresAt,
		user: {
			email: identity.email,
			nama: identity.nama,
			picture: identity.picture,
		},
	});
}

function userFromRecord(record: Record<string, string>): AuthorizedUser {
	return {
		userId: String(record.USER_ID ?? "").trim(),
		nama: String(record.NAMA ?? "").trim(),
		email: normalizeEmail(record.EMAIL),
		role: String(record.ROLE ?? "").trim().toUpperCase(),
		status: String(record.STATUS ?? "").trim().toUpperCase(),
	};
}

function requireSheetHeaders(
	sheetData: SheetsValuesResponse,
	requiredHeaders: string[],
): string[] {
	const headers = sheetHeaders(sheetData);
	if (requiredHeaders.some((header) => !headers.includes(header))) {
		throw new ApiError(500, "WRITE_FAILED", "Struktur data aplikasi tidak lengkap.");
	}
	return headers;
}

function accessRequestRecord(
	identity: VerifiedIdentity,
	userId: string,
	timestamp: string,
): Record<string, string> {
	return {
		USER_ID: userId,
		NAMA: identity.nama,
		EMAIL: identity.email,
		ROLE: "",
		STATUS: "MENUNGGU",
		CREATED_AT: timestamp,
		UPDATED_AT: timestamp,
	};
}

async function ensureAccessRequestAudit(
	env: Env,
	googleAccessToken: string,
	user: Record<string, string>,
): Promise<void> {
	const auditData = await getSheetValues(env, env.AUDIT_LOG_SHEET, googleAccessToken);
	const auditId = await stableId("AUD", `access-request:${normalizeEmail(user.EMAIL)}`);
	if (rowsToRecords(auditData).some((record) => record.AUDIT_ID === auditId)) return;
	const auditRecord: Record<string, string> = {
		AUDIT_ID: auditId,
		TIMESTAMP: user.CREATED_AT || malaysiaTimestamp(),
		USER_EMAIL: normalizeEmail(user.EMAIL),
		USER_NAME: user.NAMA,
		ACTION: "REQUEST_ACCESS",
		MODULE: "USER",
		RECORD_ID: user.USER_ID,
		BEFORE_JSON: "",
		AFTER_JSON: JSON.stringify(user),
		CATATAN: "Permohonan akses eSTOR melalui log masuk Google",
	};
	await appendSheetRecord(
		env,
		env.AUDIT_LOG_SHEET,
		googleAccessToken,
		requireSheetHeaders(auditData, ["AUDIT_ID", "ACTION", "MODULE", "RECORD_ID"]),
		auditRecord,
	);
}

function pendingAccessResponse(user: AuthorizedUser, created: boolean): Response {
	return Response.json({
		success: true,
		access: "pending",
		created,
		user,
	}, { status: 202 });
}

async function meRoute(request: Request, env: Env): Promise<Response> {
	const identity = await verifySessionToken(request, env);
	const googleAccessToken = await getGoogleAccessToken(env);
	const usersData = await getSheetValues(env, env.USERS_SHEET, googleAccessToken);
	let record = rowsToRecords(usersData).find(
		(candidate) => normalizeEmail(candidate.EMAIL) === identity.email,
	);

	if (!record) {
		const timestamp = malaysiaTimestamp();
		const userId = await stableId("USR", identity.email);
		record = accessRequestRecord(identity, userId, timestamp);
		await appendSheetRecord(
			env,
			env.USERS_SHEET,
			googleAccessToken,
			requireSheetHeaders(usersData, [
				"USER_ID", "NAMA", "EMAIL", "ROLE", "STATUS", "CREATED_AT", "UPDATED_AT",
			]),
			record,
		);
		await ensureAccessRequestAudit(env, googleAccessToken, record);
		return pendingAccessResponse(userFromRecord(record), true);
	}

	assertSessionNotRevoked(identity, record);
	const user = userFromRecord(record);
	if (user.status === "MENUNGGU") {
		await ensureAccessRequestAudit(env, googleAccessToken, record);
		return pendingAccessResponse(user, false);
	}
	if (user.status === "DITOLAK") {
		throw new ApiError(403, "USER_REJECTED", "Permohonan akses pengguna telah ditolak.");
	}
	if (user.status !== "AKTIF") {
		throw new ApiError(403, "USER_INACTIVE", "Akses pengguna tidak aktif.");
	}
	if (!ALLOWED_ROLES.has(user.role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Peranan pengguna tidak dibenarkan.");
	}
	return Response.json({ success: true, access: "active", user });
}

async function authorizeRequest(
	request: Request,
	env: Env,
): Promise<{ user: AuthorizedUser; googleAccessToken: string }> {
	const identity = await verifySessionToken(request, env);
	const googleAccessToken = await getGoogleAccessToken(env);
	const usersData = await getSheetValues(
		env,
		env.USERS_SHEET,
		googleAccessToken,
	);
	const record = rowsToRecords(usersData).find(
		(candidate) => normalizeEmail(candidate.EMAIL) === identity.email,
	);

	if (!record) {
		throw new ApiError(
			403,
			"USER_NOT_REGISTERED",
			"Pengguna belum didaftarkan untuk ITU eSTOR.",
		);
	}

	assertSessionNotRevoked(identity, record);
	const user = userFromRecord(record);
	const status = user.status;
	if (status === "MENUNGGU") {
		throw new ApiError(403, "USER_PENDING", "Permohonan akses sedang menunggu kelulusan.");
	}
	if (status === "DITOLAK") {
		throw new ApiError(403, "USER_REJECTED", "Permohonan akses pengguna telah ditolak.");
	}
	if (status !== "AKTIF") {
		throw new ApiError(
			403,
			"USER_INACTIVE",
			"Akses pengguna tidak aktif.",
		);
	}

	const role = user.role;
	if (!ALLOWED_ROLES.has(role)) {
		throw new ApiError(
			403,
			"ROLE_NOT_ALLOWED",
			"Peranan pengguna tidak dibenarkan.",
		);
	}

	return {
		user: { ...user, email: identity.email, role, status },
		googleAccessToken,
	};
}

function roundDecimal(value: number, decimalPlaces = 10): number {
	const multiplier = 10 ** decimalPlaces;
	return Math.round((value + Number.EPSILON) * multiplier) / multiplier;
}

function roundMoney(value: number): number {
	return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sheetNumber(value: unknown): number | null {
	const normalized = String(value ?? "")
		.replace(/RM/gi, "")
		.replace(/,/g, "")
		.trim();
	if (!normalized) return null;
	const number = Number(normalized);
	return Number.isFinite(number) ? number : null;
}

function currentStockForItem(
	item: Record<string, string>,
	transactionsData: SheetsValuesResponse,
): number {
	const itemId = String(item.ITEM_ID ?? "").trim();
	const stokAwal = sheetNumber(item.STOK_AWAL);
	if (stokAwal === null) {
		throw new ApiError(500, "WRITE_FAILED", "Baki stok item tidak dapat disahkan.");
	}
	const movement = aggregateStockMovements(transactionsData, new Set([itemId])).get(itemId) ?? {
		jumlahMasuk: 0,
		jumlahKeluar: 0,
	};
	return roundDecimal(stokAwal + movement.jumlahMasuk - movement.jumlahKeluar);
}

interface StockMovement {
	jumlahMasuk: number;
	jumlahKeluar: number;
}

function aggregateStockMovements(
	transactionsData: SheetsValuesResponse,
	knownItemIds: Set<string>,
): Map<string, StockMovement> {
	const movements = new Map<string, StockMovement>();

	for (const record of rowsToRecords(transactionsData)) {
		if (String(record.STATUS ?? "").trim().toUpperCase() !== "SAH") continue;

		const itemId = String(record.ITEM_ID ?? "").trim();
		if (!itemId || !knownItemIds.has(itemId)) continue;

		const quantity = sheetNumber(record.KUANTITI);
		if (quantity === null || quantity <= 0) continue;

		const type = String(record.JENIS ?? "").trim().toUpperCase();
		const positive = POSITIVE_TRANSACTION_TYPES.has(type);
		const negative = NEGATIVE_TRANSACTION_TYPES.has(type);
		if (!positive && !negative) continue;

		const current = movements.get(itemId) ?? {
			jumlahMasuk: 0,
			jumlahKeluar: 0,
		};
		if (positive) current.jumlahMasuk = roundDecimal(current.jumlahMasuk + quantity);
		if (negative) current.jumlahKeluar = roundDecimal(current.jumlahKeluar + quantity);
		movements.set(itemId, current);
	}

	return movements;
}

function mapInventoryItems(
	sheetData: SheetsValuesResponse,
	transactionsData: SheetsValuesResponse,
) {
	const records = rowsToRecords(sheetData);
	const itemIds = new Set(records.map((record) => String(record.ITEM_ID ?? "").trim()));
	const movements = aggregateStockMovements(transactionsData, itemIds);

	return records.map((record) => {
		const itemId = record.ITEM_ID;
		const kosSeunit = Number(
			String(record.KOS_SEUNIT)
				.replace("RM", "")
				.replace(/,/g, "")
				.trim(),
		);
		const stokAwal = sheetNumber(record.STOK_AWAL) ?? 0;
		const stokMinimum = sheetNumber(record.STOK_MINIMUM) ?? 0;
		const movement = movements.get(itemId) ?? { jumlahMasuk: 0, jumlahKeluar: 0 };
		const stokSemasa = roundDecimal(stokAwal + movement.jumlahMasuk - movement.jumlahKeluar);
		const nilaiStokSemasa = roundMoney(stokSemasa * kosSeunit);
		const statusStok = stokSemasa <= 0
			? "HABIS"
			: stokSemasa <= stokMinimum
				? "RENDAH"
				: "TERSEDIA";

		return {
			itemId: record.ITEM_ID,
			kategori: record.KATEGORI,
			namaItem: record.NAMA_ITEM,
			namaItemAsal: record.NAMA_ITEM_ASAL,
			unit: record.UNIT,
			kosSeunit,
			stokAwal,
			stokMinimum,
			status: record.STATUS,
			sumberTab: record.SUMBER_TAB,
			sumberBaris: Number(record.SUMBER_BARIS || 0),
			createdAt: record.CREATED_AT,
			updatedAt: record.UPDATED_AT,
			jumlahMasuk: movement.jumlahMasuk,
			jumlahKeluar: movement.jumlahKeluar,
			stokSemasa,
			nilaiStokSemasa,
			statusStok,
		};
	});
}

function safeTransactionNumber(value: unknown): number | null {
	const normalized = String(value ?? "").replace(/,/g, "").trim();
	if (!normalized) return null;
	const number = Number(normalized);
	return Number.isFinite(number) ? number : null;
}

function publicTransaction(
	record: Record<string, string>,
	item?: Record<string, string>,
): PublicTransaction {
	return {
		transactionId: record.TRANSACTION_ID ?? "",
		timestamp: record.TIMESTAMP ?? "",
		itemId: record.ITEM_ID ?? "",
		jenis: record.JENIS ?? "",
		kuantiti: safeTransactionNumber(record.KUANTITI),
		kosSeunit: safeTransactionNumber(record.KOS_SEUNIT),
		jumlahNilai: safeTransactionNumber(record.JUMLAH_NILAI),
		pihakTerlibat: record.PIHAK_TERLIBAT ?? "",
		bahagian: record.BAHAGIAN ?? "",
		tujuan: record.TUJUAN ?? "",
		catatan: record.CATATAN ?? "",
		createdByEmail: normalizeEmail(record.CREATED_BY_EMAIL),
		createdByName: record.CREATED_BY_NAME ?? "",
		status: String(record.STATUS ?? "").trim().toUpperCase(),
		itemName: item?.NAMA_ITEM || item?.NAMA_ITEM_ASAL || "Item tidak tersedia",
		kategori: item?.KATEGORI || "—",
		unit: item?.UNIT || "—",
	};
}

function transactionDateValue(timestamp: string): number {
	const value = Date.parse(timestamp);
	return Number.isFinite(value) ? value : Number.NEGATIVE_INFINITY;
}

function malaysiaDateKey(date = new Date()): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Kuala_Lumpur",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(date);
}

function transactionLimit(url: URL, ranged = false): number {
	const input = url.searchParams.get("limit");
	if (input === null || input === "") return DEFAULT_TRANSACTION_LIMIT;
	if (!/^\d+$/.test(input)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Had transaksi tidak sah.");
	}
	return Math.min(ranged ? MAX_RANGED_TRANSACTION_LIMIT : MAX_TRANSACTION_LIMIT, Math.max(1, Number(input)));
}

/** Tarikh YYYY-MM-DD (waktu Malaysia) untuk penapis laporan. */
function dateKeyParam(url: URL, name: "from" | "to"): string {
	const value = String(url.searchParams.get(name) ?? "").trim();
	if (!value) return "";
	if (!DATE_KEY_PATTERN.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
		throw new ApiError(400, "VALIDATION_ERROR", "Tarikh mesti dalam format YYYY-MM-DD.");
	}
	return value;
}

async function transactionListRoute(
	request: Request,
	env: Env,
	url: URL,
): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!WRITE_ROLES.has(authorization.user.role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Peranan pengguna tidak dibenarkan melihat transaksi.");
	}
	const [transactionsData, itemsData] = await Promise.all([
		getSheetValues(env, env.TRANSACTIONS_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
	]);
	const itemRecords = rowsToRecords(itemsData);
	const itemMap = new Map(itemRecords.map((item) => [item.ITEM_ID, item]));
	const allTransactions = rowsToRecords(transactionsData)
		.map((record) => publicTransaction(record, itemMap.get(record.ITEM_ID)))
		.sort((left, right) =>
			transactionDateValue(right.timestamp) - transactionDateValue(left.timestamp) ||
			right.transactionId.localeCompare(left.transactionId)
		);

	const search = normalizedLookupText(url.searchParams.get("search"));
	const status = String(url.searchParams.get("status") ?? "").trim().toUpperCase();
	const jenis = String(url.searchParams.get("jenis") ?? "").trim().toUpperCase();
	const itemId = String(url.searchParams.get("itemId") ?? "").trim();
	const from = dateKeyParam(url, "from");
	const to = dateKeyParam(url, "to");
	if (from && to && from > to) {
		throw new ApiError(400, "VALIDATION_ERROR", "Tarikh mula mesti sebelum tarikh akhir.");
	}
	const filtered = allTransactions.filter((transaction) => {
		if (from || to) {
			const date = new Date(transaction.timestamp);
			if (!Number.isFinite(date.getTime())) return false;
			const key = malaysiaDateKey(date);
			if ((from && key < from) || (to && key > to)) return false;
		}
		const matchesSearch = !search || [
			transaction.transactionId,
			transaction.itemId,
			transaction.itemName,
			transaction.kategori,
			transaction.unit,
			transaction.createdByEmail,
			transaction.createdByName,
			transaction.catatan,
		].some((value) => normalizedLookupText(value).includes(search));
		return matchesSearch &&
			(!status || transaction.status === status) &&
			(!jenis || transaction.jenis.toUpperCase() === jenis) &&
			(!itemId || transaction.itemId === itemId);
	});
	const limit = transactionLimit(url, Boolean(from || to));
	const today = malaysiaDateKey();
	const todaySah = allTransactions.filter((transaction) => {
		if (transaction.status !== "SAH") return false;
		const date = new Date(transaction.timestamp);
		return Number.isFinite(date.getTime()) && malaysiaDateKey(date) === today;
	}).length;

	return Response.json({
		success: true,
		count: Math.min(filtered.length, limit),
		total: allTransactions.length,
		matched: filtered.length,
		limit,
		summary: { todaySah },
		transactions: filtered.slice(0, limit),
	});
}

function cancellationReason(value: unknown): string {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Sebab pembatalan diperlukan.");
	}
	const reason = requiredText(
		(value as Record<string, unknown>).sebab,
		"Sebab pembatalan",
		500,
	);
	if (reason.length < 5) {
		throw new ApiError(400, "VALIDATION_ERROR", "Sebab pembatalan mesti sekurang-kurangnya 5 aksara.");
	}
	return reason;
}

function normalizedTransactionId(value: string): string {
	let decoded: string;
	try {
		decoded = decodeURIComponent(value);
	} catch {
		throw new ApiError(400, "VALIDATION_ERROR", "ID transaksi tidak sah.");
	}
	const transactionId = normalizeSpaces(decoded);
	if (!transactionId || transactionId.length > 100 || /[\u0000-\u001F\u007F/\\]/.test(transactionId)) {
		throw new ApiError(400, "VALIDATION_ERROR", "ID transaksi tidak sah.");
	}
	return transactionId;
}

function cancellationSummary(
	record: Record<string, string>,
	status: "SAH" | "DIBATALKAN",
) {
	return {
		transactionId: record.TRANSACTION_ID,
		itemId: record.ITEM_ID,
		jenis: record.JENIS,
		kuantiti: safeTransactionNumber(record.KUANTITI),
		kosSeunit: safeTransactionNumber(record.KOS_SEUNIT),
		jumlahNilai: safeTransactionNumber(record.JUMLAH_NILAI),
		status,
	};
}

function cancellationResponse(
	record: Record<string, string>,
	audit: Record<string, string>,
	replayed: boolean,
): Response {
	const summary = cancellationSummary(record, "DIBATALKAN");
	return Response.json({
		success: true,
		replayed,
		transaction: {
			...summary,
			cancelledByEmail: normalizeEmail(audit.USER_EMAIL),
			cancelledByName: audit.USER_NAME || normalizeEmail(audit.USER_EMAIL),
			sebab: audit.CATATAN || "",
		},
	});
}

function cancellationAudit(
	auditId: string,
	record: Record<string, string>,
	user: AuthorizedUser,
	reason: string,
): Record<string, string | number> {
	return {
		AUDIT_ID: auditId,
		TIMESTAMP: malaysiaTimestamp(),
		USER_EMAIL: user.email,
		USER_NAME: user.nama || user.email,
		ACTION: "CANCEL",
		MODULE: "TRANSACTION",
		RECORD_ID: record.TRANSACTION_ID,
		BEFORE_JSON: JSON.stringify(cancellationSummary(record, "SAH")),
		AFTER_JSON: JSON.stringify(cancellationSummary(record, "DIBATALKAN")),
		DEVICE_ID: "",
		IP_HASH: "",
		CATATAN: reason,
	};
}

function sameTransactionExceptStatus(
	before: Record<string, string>,
	after: Record<string, string>,
	headers: string[],
): boolean {
	return headers.every((header) =>
		header === "STATUS" || String(before[header] ?? "") === String(after[header] ?? "")
	);
}

async function cancelTransactionRoute(
	request: Request,
	env: Env,
	transactionIdInput: string,
): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!CANCEL_TRANSACTION_ROLES.has(authorization.user.role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Peranan pengguna tidak dibenarkan membatalkan transaksi.");
	}
	const transactionId = normalizedTransactionId(transactionIdInput);
	const reason = cancellationReason(await readJsonBody(request));
	const [transactionsData, auditData, itemsData] = await Promise.all([
		getSheetValues(env, env.TRANSACTIONS_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
	]);
	const headers = sheetHeaders(transactionsData);
	const records = rowsToRecords(transactionsData);
	const recordIndex = records.findIndex((record) => record.TRANSACTION_ID === transactionId);
	if (recordIndex < 0) {
		throw new ApiError(404, "TRANSACTION_NOT_FOUND", "Transaksi tidak ditemui.");
	}
	const record = records[recordIndex];
	const status = String(record.STATUS ?? "").trim().toUpperCase();
	const auditId = await stableId("AUD", `CANCEL:${transactionId}`);
	const existingAudit = rowsToRecords(auditData).find((audit) =>
		audit.AUDIT_ID === auditId && audit.ACTION === "CANCEL" &&
		audit.MODULE === "TRANSACTION" && audit.RECORD_ID === transactionId
	);

	if (status === "DIBATALKAN") {
		if (existingAudit) {
			if (existingAudit.CATATAN !== reason) {
				throw new ApiError(409, "TRANSACTION_ALREADY_CANCELLED", "Transaksi telah dibatalkan.");
			}
			return cancellationResponse(record, existingAudit, true);
		}
		const recoveryAudit = cancellationAudit(auditId, record, authorization.user, reason);
		await appendSheetRecord(
			env,
			env.AUDIT_LOG_SHEET,
			authorization.googleAccessToken,
			sheetHeaders(auditData),
			recoveryAudit,
		);
		return cancellationResponse(
			record,
			Object.fromEntries(Object.entries(recoveryAudit).map(([key, value]) => [key, String(value)])),
			true,
		);
	}
	if (status !== "SAH") {
		throw new ApiError(409, "TRANSACTION_NOT_CANCELLABLE", "Status transaksi tidak boleh dibatalkan.");
	}
	if (existingAudit) {
		throw new ApiError(409, "CANCELLATION_CONFLICT", "Rekod pembatalan bercanggah dengan status transaksi.");
	}

	// Barang yang sudah dikeluarkan tidak boleh "hilang" dari Barang Masuk: baki akan jadi negatif.
	if (POSITIVE_TRANSACTION_TYPES.has(String(record.JENIS ?? "").trim().toUpperCase())) {
		const item = rowsToRecords(itemsData).find(
			(candidate) => String(candidate.ITEM_ID ?? "").trim() === String(record.ITEM_ID ?? "").trim(),
		);
		if (item) {
			const stokSemasa = currentStockForItem(item, transactionsData);
			const kuantitiBatal = sheetNumber(record.KUANTITI) ?? 0;
			if (kuantitiBatal > 0 && roundDecimal(stokSemasa - kuantitiBatal) < 0) {
				throw new ApiError(
					409,
					"INSUFFICIENT_STOCK",
					"Tidak boleh dibatalkan: sebahagian stok ini telah dikeluarkan. Batalkan Barang Keluar berkaitan dahulu.",
					{ stokSemasa, kuantitiBatal },
				);
			}
		}
	}

	const statusColumn = headers.indexOf("STATUS");
	await updateSheetCell(
		env,
		env.TRANSACTIONS_SHEET,
		authorization.googleAccessToken,
		statusColumn,
		recordIndex + 2,
		"DIBATALKAN",
	);

	const [verifiedTransactionsData, latestAuditData] = await Promise.all([
		getSheetValues(env, env.TRANSACTIONS_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
	]);
	const verifiedRecord = rowsToRecords(verifiedTransactionsData).find(
		(candidate) => candidate.TRANSACTION_ID === transactionId,
	);
	if (
		!verifiedRecord ||
		String(verifiedRecord.STATUS ?? "").trim().toUpperCase() !== "DIBATALKAN" ||
		!sameTransactionExceptStatus(record, verifiedRecord, headers)
	) {
		throw new ApiError(409, "CANCELLATION_CONFLICT", "Transaksi berubah semasa pembatalan diproses.");
	}

	let finalAudit = rowsToRecords(latestAuditData).find((audit) =>
		audit.AUDIT_ID === auditId && audit.ACTION === "CANCEL" &&
		audit.MODULE === "TRANSACTION" && audit.RECORD_ID === transactionId
	);
	if (finalAudit && finalAudit.CATATAN !== reason) {
		throw new ApiError(409, "CANCELLATION_CONFLICT", "Transaksi telah dibatalkan oleh permintaan lain.");
	}
	if (!finalAudit) {
		const auditRecord = cancellationAudit(auditId, record, authorization.user, reason);
		await appendSheetRecord(
			env,
			env.AUDIT_LOG_SHEET,
			authorization.googleAccessToken,
			sheetHeaders(latestAuditData),
			auditRecord,
		);
		finalAudit = Object.fromEntries(
			Object.entries(auditRecord).map(([key, value]) => [key, String(value)]),
		);
	}
	return cancellationResponse(verifiedRecord, finalAudit, false);
}

function normalizedUserId(value: string): string {
	let decoded: string;
	try {
		decoded = decodeURIComponent(value);
	} catch {
		throw new ApiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemui.");
	}
	const userId = normalizeSpaces(decoded);
	if (!/^USR-[A-Z0-9-]{4,64}$/i.test(userId)) {
		throw new ApiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemui.");
	}
	return userId;
}

function validateAccessDecision(value: unknown): AccessDecisionPayload {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Peranan pengguna diperlukan.");
	}
	const role = normalizeSpaces(String((value as Record<string, unknown>).role ?? ""))
		.toLocaleUpperCase("ms");
	if (!ALLOWED_ROLES.has(role)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Peranan pengguna tidak sah.");
	}
	return { role };
}

function publicAccessUser(record: Record<string, string>): AuthorizedUser & {
	createdAt: string;
	updatedAt: string;
} {
	return {
		...userFromRecord(record),
		createdAt: String(record.CREATED_AT ?? "").trim(),
		updatedAt: String(record.UPDATED_AT ?? "").trim(),
	};
}

function base64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function emailWebhookMessage(values: string[]): string {
	return values.map((value) => `${value.length}:${value}`).join("|");
}

async function emailWebhookSignature(secret: string, message: string): Promise<string> {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message))));
}

function isAppsScriptWebhookUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === "https:" &&
			url.hostname === "script.google.com" &&
			/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname) &&
			!url.search &&
			!url.hash;
	} catch {
		return false;
	}
}

async function sendAccessApprovedEmail(
	env: Env,
	user: AuthorizedUser,
): Promise<{ sent: boolean; reason?: "NOT_CONFIGURED" | "FAILED" | "ALREADY_SENT" }> {
	if (
		!env.EMAIL_WEBHOOK_URL ||
		!isAppsScriptWebhookUrl(env.EMAIL_WEBHOOK_URL) ||
		!env.EMAIL_WEBHOOK_SECRET ||
		env.EMAIL_WEBHOOK_SECRET.length < 32
	) {
		return { sent: false, reason: "NOT_CONFIGURED" };
	}
	const appUrl = env.APP_URL || "https://itumelaka.github.io/ituestor/";
	const sentAt = String(Math.floor(Date.now() / 1000));
	const nonce = crypto.randomUUID();
	const values = ["1", sentAt, nonce, user.email, user.nama || user.email, user.role, appUrl];
	try {
		const signature = await emailWebhookSignature(
			env.EMAIL_WEBHOOK_SECRET,
			emailWebhookMessage(values),
		);
		const response = await fetch(env.EMAIL_WEBHOOK_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				version: "1",
				sentAt,
				nonce,
				to: user.email,
				name: user.nama || user.email,
				role: user.role,
				appUrl,
				signature,
			}),
		});
		const contentLength = Number(response.headers.get("Content-Length") || "0");
		if (contentLength > 16_384) throw new Error("Email webhook response is too large");
		const result = await response.json<{ ok?: boolean }>();
		if (!response.ok || result.ok !== true) throw new Error(`Email webhook returned ${response.status}`);
		return { sent: true };
	} catch (error) {
		console.error(JSON.stringify({
			message: "access approval email failed",
			userId: user.userId,
			error: error instanceof Error ? error.message : "Unknown email error",
		}));
		return { sent: false, reason: "FAILED" };
	}
}

/** Log keluar semua peranti untuk pengguna semasa (tulis USERS.SESI_SAH_SELEPAS). */
async function revokeOwnSessionsRoute(request: Request, env: Env): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	const usersData = await getSheetValues(env, env.USERS_SHEET, authorization.googleAccessToken);
	const columnIndex = sheetHeaders(usersData).indexOf("SESI_SAH_SELEPAS");
	if (columnIndex < 0) {
		throw new ApiError(
			409,
			"SESSION_REVOCATION_UNAVAILABLE",
			"Lajur SESI_SAH_SELEPAS belum ditambah dalam tab USERS.",
		);
	}
	const recordIndex = rowsToRecords(usersData).findIndex(
		(candidate) => normalizeEmail(candidate.EMAIL) === authorization.user.email,
	);
	if (recordIndex < 0) throw new ApiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemui.");
	const revokedAt = new Date(Date.now() + 1000).toISOString();
	await updateSheetCell(env, env.USERS_SHEET, authorization.googleAccessToken, columnIndex, recordIndex + 2, revokedAt);
	return Response.json({ success: true, revokedAt });
}

const MANAGEABLE_USER_STATUSES = new Set(["AKTIF", "DIGANTUNG"]);

interface UserUpdatePayload {
	role: string;
	status: string;
	sebab: string;
}

function validateUserUpdate(value: unknown): UserUpdatePayload {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Data kemas kini pengguna diperlukan.");
	}
	const input = value as Record<string, unknown>;
	const role = normalizeSpaces(String(input.role ?? "")).toLocaleUpperCase("ms");
	const status = normalizeSpaces(String(input.status ?? "")).toLocaleUpperCase("ms");
	const sebab = normalizeSpaces(String(input.sebab ?? ""));
	if (!ALLOWED_ROLES.has(role)) throw new ApiError(400, "VALIDATION_ERROR", "Peranan pengguna tidak sah.");
	if (!MANAGEABLE_USER_STATUSES.has(status)) throw new ApiError(400, "VALIDATION_ERROR", "Status pengguna tidak sah.");
	if (sebab.length < 3 || sebab.length > 300) {
		throw new ApiError(400, "VALIDATION_ERROR", "Sebab perubahan perlu 3 hingga 300 aksara.");
	}
	return { role, status, sebab };
}

/** SUPER_ADMIN tukar peranan atau gantung/aktifkan semula pengguna sedia ada. */
async function updateUserRoute(request: Request, env: Env, userIdInput: string): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (authorization.user.role !== "SUPER_ADMIN") {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya SUPER_ADMIN boleh mengurus pengguna.");
	}
	const userId = normalizedUserId(userIdInput);
	const payload = validateUserUpdate(await readJsonBody(request));
	const usersData = await getSheetValues(env, env.USERS_SHEET, authorization.googleAccessToken);
	const records = rowsToRecords(usersData);
	const recordIndex = records.findIndex((candidate) => String(candidate.USER_ID ?? "").trim() === userId);
	if (recordIndex < 0) throw new ApiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemui.");
	const record = records[recordIndex];
	const current = userFromRecord(record);
	if (current.email === authorization.user.email) {
		throw new ApiError(409, "SELF_UPDATE_NOT_ALLOWED", "Anda tidak boleh menukar peranan atau status sendiri.");
	}
	if (!MANAGEABLE_USER_STATUSES.has(current.status)) {
		throw new ApiError(409, "USER_STATUS_CONFLICT", "Hanya pengguna AKTIF atau DIGANTUNG boleh dikemas kini.");
	}
	if (current.role === payload.role && current.status === payload.status) {
		return Response.json({ success: true, changed: false, user: publicAccessUser(record) });
	}
	const headers = requireSheetHeaders(usersData, ["USER_ID", "ROLE", "STATUS", "UPDATED_AT"]);
	const before = { ...record };
	const updatedAt = malaysiaTimestamp();
	record.ROLE = payload.role;
	record.STATUS = payload.status;
	record.UPDATED_AT = updatedAt;
	const rowNumber = recordIndex + 2;
	const updates = [
		{ columnIndex: headers.indexOf("ROLE"), rowNumber, value: payload.role },
		{ columnIndex: headers.indexOf("STATUS"), rowNumber, value: payload.status },
		{ columnIndex: headers.indexOf("UPDATED_AT"), rowNumber, value: updatedAt },
	];
	const revokeColumn = headers.indexOf("SESI_SAH_SELEPAS");
	if (revokeColumn >= 0 && payload.status !== "AKTIF") {
		record.SESI_SAH_SELEPAS = new Date(Date.now() + 1000).toISOString();
		updates.push({ columnIndex: revokeColumn, rowNumber, value: record.SESI_SAH_SELEPAS });
	}
	await updateSheetCells(env, env.USERS_SHEET, authorization.googleAccessToken, updates);

	const auditData = await getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken);
	await appendSheetRecord(
		env,
		env.AUDIT_LOG_SHEET,
		authorization.googleAccessToken,
		requireSheetHeaders(auditData, ["AUDIT_ID", "ACTION", "MODULE", "RECORD_ID"]),
		{
			AUDIT_ID: await stableId("AUD", `user-update:${userId}:${updatedAt}:${payload.role}:${payload.status}`),
			TIMESTAMP: updatedAt,
			USER_EMAIL: authorization.user.email,
			USER_NAME: authorization.user.nama,
			ACTION: "UPDATE_USER",
			MODULE: "USER",
			RECORD_ID: userId,
			BEFORE_JSON: JSON.stringify(before),
			AFTER_JSON: JSON.stringify(record),
			CATATAN: payload.sebab,
		},
	);
	return Response.json({ success: true, changed: true, user: publicAccessUser(record) });
}

/** Status pengguna yang dibuang: baris dan sejarah dikekalkan, akses ditutup, tidak disenaraikan. */
const REMOVED_USER_STATUS = "DIBUANG";
const RE_ADDABLE_USER_STATUSES = new Set(["MENUNGGU", "DITOLAK", "TIDAK_AKTIF", REMOVED_USER_STATUS]);

function validateNewUser(value: unknown): { nama: string; email: string; role: string } {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat pengguna diperlukan.");
	}
	const input = value as Record<string, unknown>;
	const nama = cleanDisplayText(requiredText(input.nama, "Nama", 160), 160);
	const email = normalizeEmail(requiredText(input.email, "E-mel", 254));
	if (nama.length < 2) throw new ApiError(400, "VALIDATION_ERROR", "Nama tidak sah.");
	if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(email)) throw new ApiError(400, "VALIDATION_ERROR", "E-mel tidak sah.");
	return { nama, email, ...validateAccessDecision(input) };
}

async function userChangeAudit(
	env: Env,
	authorization: { user: AuthorizedUser; googleAccessToken: string },
	action: "CREATE_USER" | "REMOVE_USER",
	userId: string,
	timestamp: string,
	before: Record<string, string> | null,
	after: Record<string, string>,
	catatan: string,
): Promise<void> {
	const auditData = await getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken);
	await appendSheetRecord(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken,
		requireSheetHeaders(auditData, ["AUDIT_ID", "ACTION", "MODULE", "RECORD_ID"]), {
			AUDIT_ID: await stableId("AUD", `${action}:${userId}:${timestamp}`),
			TIMESTAMP: timestamp,
			USER_EMAIL: authorization.user.email,
			USER_NAME: authorization.user.nama,
			ACTION: action,
			MODULE: "USER",
			RECORD_ID: userId,
			BEFORE_JSON: before ? JSON.stringify(before) : "",
			AFTER_JSON: JSON.stringify(after),
			CATATAN: catatan,
		});
}

/** SUPER_ADMIN tambah pengguna terus sebagai AKTIF, tanpa menunggu dia log masuk dahulu. */
async function createUserRoute(request: Request, env: Env): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (authorization.user.role !== "SUPER_ADMIN") {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya SUPER_ADMIN boleh mengurus pengguna.");
	}
	const payload = validateNewUser(await readJsonBody(request));
	const usersData = await getSheetValues(env, env.USERS_SHEET, authorization.googleAccessToken);
	const headers = requireSheetHeaders(usersData, ["USER_ID", "NAMA", "EMAIL", "ROLE", "STATUS", "CREATED_AT", "UPDATED_AT"]);
	const records = rowsToRecords(usersData);
	const recordIndex = records.findIndex((candidate) => normalizeEmail(candidate.EMAIL) === payload.email);
	const existing = recordIndex >= 0 ? records[recordIndex] : undefined;
	const timestamp = malaysiaTimestamp();
	if (existing && !RE_ADDABLE_USER_STATUSES.has(userFromRecord(existing).status)) {
		throw new ApiError(409, "USER_ALREADY_EXISTS", "E-mel ini telah berdaftar.");
	}

	const before = existing ? { ...existing } : null;
	const record: Record<string, string> = {
		...(existing ?? { USER_ID: await stableId("USR", payload.email), EMAIL: payload.email, CREATED_AT: timestamp }),
		NAMA: payload.nama,
		ROLE: payload.role,
		STATUS: "AKTIF",
		UPDATED_AT: timestamp,
	};
	if (existing) {
		await updateSheetCells(env, env.USERS_SHEET, authorization.googleAccessToken,
			["NAMA", "ROLE", "STATUS", "UPDATED_AT"].map((header) => ({
				columnIndex: headers.indexOf(header), rowNumber: recordIndex + 2, value: record[header],
			})));
	} else {
		await appendSheetRecord(env, env.USERS_SHEET, authorization.googleAccessToken, headers, record);
	}
	await userChangeAudit(env, authorization, "CREATE_USER", record.USER_ID, timestamp, before, record,
		`Pengguna ditambah sebagai ${payload.role}`);
	const notification = await sendAccessApprovedEmail(env, userFromRecord(record));
	return Response.json({ success: true, user: publicAccessUser(record), notification }, { status: 201 });
}

/** SUPER_ADMIN buang pengguna: akses ditutup serta-merta, rekod lama kekal untuk audit. */
async function removeUserRoute(request: Request, env: Env, userIdInput: string): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (authorization.user.role !== "SUPER_ADMIN") {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya SUPER_ADMIN boleh mengurus pengguna.");
	}
	const userId = normalizedUserId(userIdInput);
	const usersData = await getSheetValues(env, env.USERS_SHEET, authorization.googleAccessToken);
	const headers = requireSheetHeaders(usersData, ["USER_ID", "ROLE", "STATUS", "UPDATED_AT"]);
	const records = rowsToRecords(usersData);
	const recordIndex = records.findIndex((candidate) => String(candidate.USER_ID ?? "").trim() === userId);
	if (recordIndex < 0) throw new ApiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemui.");
	const record = records[recordIndex];
	const current = userFromRecord(record);
	if (current.email === authorization.user.email) {
		throw new ApiError(409, "SELF_UPDATE_NOT_ALLOWED", "Anda tidak boleh membuang akaun sendiri.");
	}
	if (current.status === REMOVED_USER_STATUS) return Response.json({ success: true, replayed: true, userId });

	const before = { ...record };
	const timestamp = malaysiaTimestamp();
	const changes: Record<string, string> = { ROLE: "", STATUS: REMOVED_USER_STATUS, UPDATED_AT: timestamp };
	if (headers.includes("SESI_SAH_SELEPAS")) changes.SESI_SAH_SELEPAS = new Date(Date.now() + 1000).toISOString();
	await updateSheetCells(env, env.USERS_SHEET, authorization.googleAccessToken,
		Object.entries(changes).map(([header, value]) => ({ columnIndex: headers.indexOf(header), rowNumber: recordIndex + 2, value })));
	Object.assign(record, changes);
	await userChangeAudit(env, authorization, "REMOVE_USER", userId, timestamp, before, record, "Pengguna dibuang oleh pentadbir");
	return Response.json({ success: true, replayed: false, userId });
}

/* ---------- Permohonan barang ---------- */

const REQUEST_HEADERS = [
	"REQUEST_ID", "REQUESTED_AT", "REQUESTED_BY_EMAIL", "REQUESTED_BY_NAME", "ITEM_ID", "KUANTITI",
	"BAHAGIAN", "TUJUAN", "CATATAN", "STATUS", "APPROVED_BY_EMAIL", "APPROVED_BY_NAME", "APPROVED_AT",
	"FULFILLED_BY_EMAIL", "FULFILLED_BY_NAME", "FULFILLED_AT", "TRANSACTION_ID", "UPDATED_AT",
];
const REQUEST_APPROVER_ROLES = new Set(["SUPER_ADMIN", "ADMIN_STOR"]);
const REQUEST_ISSUER_ROLES = new Set(["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"]);
const REQUEST_ACTIONS = new Set(["approve", "reject", "issue", "cancel"]);

function requestsSheet(env: Env): string {
	return env.REQUESTS_SHEET || "REQUESTS";
}

async function getRequestsData(env: Env, googleAccessToken: string): Promise<SheetsValuesResponse> {
	let data: SheetsValuesResponse;
	try {
		data = await getSheetValues(env, requestsSheet(env), googleAccessToken);
	} catch {
		throw new ApiError(503, "REQUESTS_SHEET_MISSING", "Tab REQUESTS belum disediakan atau header tidak lengkap dalam Google Sheets.");
	}
	const headers = sheetHeaders(data);
	if (REQUEST_HEADERS.some((header) => !headers.includes(header))) {
		throw new ApiError(503, "REQUESTS_SHEET_MISSING", "Tab REQUESTS belum disediakan atau header tidak lengkap dalam Google Sheets.");
	}
	return data;
}

function publicRequest(record: Record<string, string>, item?: Record<string, string>) {
	return {
		requestId: record.REQUEST_ID ?? "",
		timestamp: record.REQUESTED_AT ?? "",
		pemohonEmail: normalizeEmail(record.REQUESTED_BY_EMAIL),
		pemohonNama: record.REQUESTED_BY_NAME ?? "",
		bahagian: record.BAHAGIAN ?? "",
		tujuan: record.TUJUAN ?? "",
		itemId: record.ITEM_ID ?? "",
		itemName: item?.NAMA_ITEM || item?.NAMA_ITEM_ASAL || "Item tidak tersedia",
		unit: item?.UNIT || "",
		kuantiti: safeTransactionNumber(record.KUANTITI),

		status: String(record.STATUS ?? "").trim().toUpperCase(),
		diluluskanOleh: record.APPROVED_BY_NAME || record.APPROVED_BY_EMAIL || "",
		diluluskanPada: record.APPROVED_AT ?? "",
		diserahkanOleh: record.FULFILLED_BY_NAME || record.FULFILLED_BY_EMAIL || "",
		diserahkanPada: record.FULFILLED_AT ?? "",
		catatan: record.CATATAN ?? "",
		transactionId: record.TRANSACTION_ID ?? "",
		updatedAt: record.UPDATED_AT ?? "",
	};
}

function validateNewRequest(value: unknown) {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new ApiError(400, "VALIDATION_ERROR", "Maklumat permohonan tidak sah.");
	}
	const body = value as Record<string, unknown>;
	return {
		itemId: requiredText(body.itemId, "Item", 80),
		kuantiti: requiredNumber(body.kuantiti, "Kuantiti", false, 1_000_000),
		bahagian: requiredText(body.bahagian, "Bahagian", 120),
		tujuan: requiredText(body.tujuan, "Tujuan", 300),
		catatan: requiredText(body.catatan, "Catatan", 300, true),
	};
}

async function requestAudit(
	env: Env,
	authorization: { user: AuthorizedUser; googleAccessToken: string },
	auditId: string,
	action: string,
	requestId: string,
	before: Record<string, string> | null,
	after: Record<string, string | number>,
	note: string,
): Promise<void> {
	const auditData = await getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken);
	if (rowsToRecords(auditData).some((record) => record.AUDIT_ID === auditId)) return;
	await appendSheetRecord(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken,
		requireSheetHeaders(auditData, ["AUDIT_ID", "ACTION", "MODULE", "RECORD_ID"]), {
			AUDIT_ID: auditId,
			TIMESTAMP: malaysiaTimestamp(),
			USER_EMAIL: authorization.user.email,
			USER_NAME: authorization.user.nama,
			ACTION: action,
			MODULE: "REQUEST",
			RECORD_ID: requestId,
			BEFORE_JSON: before ? JSON.stringify(before) : "",
			AFTER_JSON: JSON.stringify(after),
			CATATAN: note,
		});
}

async function requestListRoute(request: Request, env: Env, url: URL): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	const [requestsData, itemsData] = await Promise.all([
		getRequestsData(env, authorization.googleAccessToken),
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
	]);
	const itemMap = new Map(rowsToRecords(itemsData).map((item) => [item.ITEM_ID, item]));
	const seeAll = REQUEST_ISSUER_ROLES.has(authorization.user.role) && url.searchParams.get("mine") !== "1";
	const status = String(url.searchParams.get("status") ?? "").trim().toUpperCase();
	const requests = rowsToRecords(requestsData)
		.filter((record) => String(record.REQUEST_ID ?? "").trim() && (seeAll || normalizeEmail(record.REQUESTED_BY_EMAIL) === authorization.user.email))
		.map((record) => publicRequest(record, itemMap.get(record.ITEM_ID)))
		.filter((item) => !status || item.status === status)
		.sort((left, right) => transactionDateValue(right.timestamp) - transactionDateValue(left.timestamp));
	return Response.json({
		success: true,
		scope: seeAll ? "all" : "mine",
		count: requests.length,
		pending: requests.filter((item) => item.status === "MENUNGGU").length,
		requests: requests.slice(0, 500),
	});
}

async function createRequestRoute(request: Request, env: Env): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	const key = idempotencyKey(request);
	const payload = validateNewRequest(await readJsonBody(request));
	const [requestsData, itemsData] = await Promise.all([
		getRequestsData(env, authorization.googleAccessToken),
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
	]);
	const requestId = await stableId("REQ", key);
	const existing = rowsToRecords(requestsData).find((record) => record.REQUEST_ID === requestId);
	const item = rowsToRecords(itemsData).find((candidate) => String(candidate.ITEM_ID ?? "").trim() === payload.itemId);
	if (existing) {
		if (normalizeEmail(existing.REQUESTED_BY_EMAIL) !== authorization.user.email || existing.ITEM_ID !== payload.itemId ||
			sheetNumber(existing.KUANTITI) !== payload.kuantiti) {
			throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "Kunci idempotensi telah digunakan untuk permintaan lain.");
		}
		return Response.json({ success: true, replayed: true, request: publicRequest(existing, item) });
	}
	if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "Item tidak ditemui.");
	if (String(item.STATUS ?? "").trim().toUpperCase() !== "AKTIF") {
		throw new ApiError(409, "ITEM_INACTIVE", "Item tidak aktif.");
	}
	const timestamp = malaysiaTimestamp();
	const record: Record<string, string | number> = {
		REQUEST_ID: requestId,
		REQUESTED_AT: timestamp,
		REQUESTED_BY_EMAIL: authorization.user.email,
		REQUESTED_BY_NAME: authorization.user.nama || authorization.user.email,
		ITEM_ID: payload.itemId,
		KUANTITI: payload.kuantiti,
		BAHAGIAN: payload.bahagian,
		TUJUAN: payload.tujuan,
		CATATAN: payload.catatan,
		STATUS: "MENUNGGU",
		TRANSACTION_ID: "",
		UPDATED_AT: timestamp,
	};
	await appendSheetRecord(env, requestsSheet(env), authorization.googleAccessToken, sheetHeaders(requestsData), record);
	await requestAudit(env, authorization, await stableId("AUD", `request-create:${key}`), "CREATE", requestId, null, record,
		`Permohonan ${payload.kuantiti} ${item.UNIT || ""} ${item.NAMA_ITEM || payload.itemId}`.trim());
	const stringRecord = Object.fromEntries(Object.entries(record).map(([k, v]) => [k, String(v)]));
	return Response.json({ success: true, replayed: false, request: publicRequest(stringRecord, item) }, { status: 201 });
}

function normalizedRequestId(value: string): string {
	let decoded: string;
	try {
		decoded = decodeURIComponent(value);
	} catch {
		throw new ApiError(404, "REQUEST_NOT_FOUND", "Permohonan tidak ditemui.");
	}
	const id = decoded.trim().toUpperCase();
	if (!/^REQ-[A-F0-9]{24}$/.test(id)) throw new ApiError(404, "REQUEST_NOT_FOUND", "Permohonan tidak ditemui.");
	return id;
}

async function requestActionRoute(request: Request, env: Env, idInput: string, action: string): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	const requestId = normalizedRequestId(idInput);
	const role = authorization.user.role;
	if ((action === "approve" || action === "reject") && !REQUEST_APPROVER_ROLES.has(role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya ADMIN_STOR atau SUPER_ADMIN boleh meluluskan permohonan.");
	}
	if (action === "issue" && !REQUEST_ISSUER_ROLES.has(role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Peranan ini tidak dibenarkan menyerahkan barang.");
	}
	const body = await readJsonBody(request);
	const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
	const catatan = requiredText(input.catatan ?? "", "Catatan", 300, true);
	if (action === "reject" && catatan.length < 3) {
		throw new ApiError(400, "VALIDATION_ERROR", "Nyatakan sebab penolakan.");
	}

	const requestsData = await getRequestsData(env, authorization.googleAccessToken);
	const headers = sheetHeaders(requestsData);
	const records = rowsToRecords(requestsData);
	const index = records.findIndex((record) => String(record.REQUEST_ID ?? "").trim().toUpperCase() === requestId);
	if (index < 0) throw new ApiError(404, "REQUEST_NOT_FOUND", "Permohonan tidak ditemui.");
	const record = records[index];
	const before = { ...record };
	const current = String(record.STATUS ?? "").trim().toUpperCase();
	const requested = sheetNumber(record.KUANTITI) ?? 0;
	const isOwner = normalizeEmail(record.REQUESTED_BY_EMAIL) === authorization.user.email;

	const transitions: Record<string, { from: string[]; to: string }> = {
		approve: { from: ["MENUNGGU"], to: "DILULUSKAN" },
		reject: { from: ["MENUNGGU"], to: "DITOLAK" },
		issue: { from: ["DILULUSKAN"], to: "DISERAHKAN" },
		cancel: { from: ["MENUNGGU", "DILULUSKAN"], to: "DIBATALKAN" },
	};
	const transition = transitions[action];
	if (action === "cancel" && !isOwner && !REQUEST_APPROVER_ROLES.has(role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya pemohon boleh membatalkan permohonan ini.");
	}
	if ((action === "approve" || action === "reject") && isOwner && role !== "SUPER_ADMIN") {
		throw new ApiError(403, "SELF_APPROVAL_NOT_ALLOWED", "Anda tidak boleh meluluskan permohonan sendiri.");
	}
	if (current === transition.to) {
		return Response.json({ success: true, replayed: true, request: publicRequest(record) });
	}
	if (!transition.from.includes(current)) {
		throw new ApiError(409, "REQUEST_STATUS_CONFLICT", "Status permohonan telah berubah.", { status: current });
	}

	if (action === "cancel" && current === "DILULUSKAN") {
		// Penyerahan mungkin sudah merekod Barang Keluar tetapi gagal mengemas kini permohonan.
		const issuedId = await stableId("TXN", `request-issue:${requestId}`);
		const transactionsData = await getSheetValues(env, env.TRANSACTIONS_SHEET, authorization.googleAccessToken);
		const issued = rowsToRecords(transactionsData).some((transaction) =>
			transaction.TRANSACTION_ID === issuedId && String(transaction.STATUS ?? "").trim().toUpperCase() === "SAH");
		if (issued) {
			throw new ApiError(409, "REQUEST_STATUS_CONFLICT", "Barang untuk permohonan ini telah dikeluarkan.", { status: current });
		}
	}

	const now = malaysiaTimestamp();
	const rowNumber = index + 2;
	const updates: Record<string, string> = { STATUS: transition.to, UPDATED_AT: now };
	if (action === "approve" || action === "reject") {
		updates.APPROVED_BY_EMAIL = authorization.user.email;
		updates.APPROVED_BY_NAME = authorization.user.nama || authorization.user.email;
		updates.APPROVED_AT = now;
	}
	if (catatan) {
		const label = { approve: "Lulus", reject: "Ditolak", issue: "Serah", cancel: "Batal" }[action];
		updates.CATATAN = [String(record.CATATAN ?? "").trim(), `${label}: ${catatan}`].filter(Boolean).join(" | ").slice(0, 1000);
	}
	if (action === "issue") {
		updates.FULFILLED_BY_EMAIL = authorization.user.email;
		updates.FULFILLED_BY_NAME = authorization.user.nama || authorization.user.email;
		updates.FULFILLED_AT = now;
		const quantity = requested;
		const { result } = await recordOutgoingTransaction(env, authorization, {
			itemId: String(record.ITEM_ID ?? "").trim(),
			kuantiti: quantity,
			pihakTerlibat: record.REQUESTED_BY_NAME || record.REQUESTED_BY_EMAIL || "Pemohon",
			bahagian: record.BAHAGIAN || "-",
			tujuan: record.TUJUAN || "Permohonan",
			catatan: [`Permohonan ${requestId}`, catatan].filter(Boolean).join(" · "),
		}, `request-issue:${requestId}`, `Penyerahan permohonan ${requestId}`);
		updates.TRANSACTION_ID = result.transactionId;
	}

	await updateSheetCells(env, requestsSheet(env), authorization.googleAccessToken,
		Object.entries(updates).map(([column, value]) => ({ columnIndex: headers.indexOf(column), rowNumber, value })));
	Object.assign(record, updates);
	await requestAudit(env, authorization, await stableId("AUD", `request-${action}:${requestId}`),
		action.toUpperCase(), requestId, before, record,
		catatan || `Permohonan ${transition.to.toLowerCase()}`);
	return Response.json({ success: true, replayed: false, request: publicRequest(record) });
}

/* ---------- Log audit ---------- */

const AUDIT_VIEW_ROLES = new Set(["SUPER_ADMIN", "ADMIN_STOR"]);

async function auditListRoute(request: Request, env: Env, url: URL): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!AUDIT_VIEW_ROLES.has(authorization.user.role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya ADMIN_STOR atau SUPER_ADMIN boleh melihat log audit.");
	}
	const auditData = await getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken);
	const search = normalizedLookupText(url.searchParams.get("search"));
	const moduleFilter = String(url.searchParams.get("module") ?? "").trim().toUpperCase();
	const from = dateKeyParam(url, "from");
	const to = dateKeyParam(url, "to");
	const limit = transactionLimit(url);
	const audits = rowsToRecords(auditData)
		.map((record) => ({
			auditId: record.AUDIT_ID ?? "",
			timestamp: record.TIMESTAMP ?? "",
			userEmail: normalizeEmail(record.USER_EMAIL),
			userName: record.USER_NAME ?? "",
			action: record.ACTION ?? "",
			module: String(record.MODULE ?? "").trim().toUpperCase(),
			recordId: record.RECORD_ID ?? "",
			catatan: record.CATATAN ?? "",
			before: String(record.BEFORE_JSON ?? "").slice(0, 4000),
			after: String(record.AFTER_JSON ?? "").slice(0, 4000),
		}))
		.filter((audit) => {
			if (moduleFilter && audit.module !== moduleFilter) return false;
			if (from || to) {
				const date = new Date(audit.timestamp);
				if (!Number.isFinite(date.getTime())) return false;
				const key = malaysiaDateKey(date);
				if ((from && key < from) || (to && key > to)) return false;
			}
			return !search || [audit.auditId, audit.userEmail, audit.userName, audit.action, audit.recordId, audit.catatan]
				.some((value) => normalizedLookupText(value).includes(search));
		})
		.sort((left, right) => transactionDateValue(right.timestamp) - transactionDateValue(left.timestamp));
	return Response.json({
		success: true,
		total: audits.length,
		count: Math.min(audits.length, limit),
		modules: [...new Set(rowsToRecords(auditData).map((record) => String(record.MODULE ?? "").trim().toUpperCase()).filter(Boolean))].sort(),
		audits: audits.slice(0, limit),
	});
}

async function userListRoute(request: Request, env: Env): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (authorization.user.role !== "SUPER_ADMIN") {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya SUPER_ADMIN boleh mengurus pengguna.");
	}
	const usersData = await getSheetValues(env, env.USERS_SHEET, authorization.googleAccessToken);
	const statusOrder = new Map([["MENUNGGU", 0], ["AKTIF", 1], ["DIGANTUNG", 2], ["TIDAK_AKTIF", 3], ["DITOLAK", 4]]);
	const users = rowsToRecords(usersData).map(publicAccessUser)
		.filter((user) => user.email && user.status !== REMOVED_USER_STATUS).sort((left, right) => {
		const statusDifference = (statusOrder.get(left.status) ?? 9) - (statusOrder.get(right.status) ?? 9);
		return statusDifference || left.nama.localeCompare(right.nama, "ms");
	});
	return Response.json({
		success: true,
		count: users.length,
		pending: users.filter((user) => user.status === "MENUNGGU").length,
		users,
	});
}

async function decideAccessRoute(
	request: Request,
	env: Env,
	userIdInput: string,
	action: "approve" | "reject",
): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (authorization.user.role !== "SUPER_ADMIN") {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Hanya SUPER_ADMIN boleh mengurus pengguna.");
	}
	const userId = normalizedUserId(userIdInput);
	const payload = action === "approve"
		? validateAccessDecision(await readJsonBody(request))
		: { role: "" };
	const [usersData, auditData] = await Promise.all([
		getSheetValues(env, env.USERS_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
	]);
	const records = rowsToRecords(usersData);
	const recordIndex = records.findIndex((candidate) => String(candidate.USER_ID ?? "").trim() === userId);
	if (recordIndex < 0) throw new ApiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemui.");
	const record = records[recordIndex];
	const before = { ...record };
	const targetStatus = action === "approve" ? "AKTIF" : "DITOLAK";
	const targetRole = action === "approve" ? payload.role : "";
	const current = userFromRecord(record);
	const replayed = current.status === targetStatus && current.role === targetRole;
	if (!replayed && current.status !== "MENUNGGU") {
		throw new ApiError(409, "USER_STATUS_CONFLICT", "Status pengguna telah berubah.");
	}

	const headers = requireSheetHeaders(usersData, ["USER_ID", "ROLE", "STATUS", "UPDATED_AT"]);
	const updatedAt = replayed ? (record.UPDATED_AT || malaysiaTimestamp()) : malaysiaTimestamp();
	record.ROLE = targetRole;
	record.STATUS = targetStatus;
	record.UPDATED_AT = updatedAt;
	if (!replayed) {
		await updateSheetCells(env, env.USERS_SHEET, authorization.googleAccessToken, [
			{ columnIndex: headers.indexOf("ROLE"), rowNumber: recordIndex + 2, value: targetRole },
			{ columnIndex: headers.indexOf("STATUS"), rowNumber: recordIndex + 2, value: targetStatus },
			{ columnIndex: headers.indexOf("UPDATED_AT"), rowNumber: recordIndex + 2, value: updatedAt },
		]);
	}

	const auditId = await stableId("AUD", `access-${action}:${userId}:${targetRole}`);
	const existingAudit = rowsToRecords(auditData).some((candidate) => candidate.AUDIT_ID === auditId);
	if (!existingAudit) {
		await appendSheetRecord(
			env,
			env.AUDIT_LOG_SHEET,
			authorization.googleAccessToken,
			requireSheetHeaders(auditData, ["AUDIT_ID", "ACTION", "MODULE", "RECORD_ID"]),
			{
				AUDIT_ID: auditId,
				TIMESTAMP: updatedAt,
				USER_EMAIL: authorization.user.email,
				USER_NAME: authorization.user.nama,
				ACTION: action === "approve" ? "APPROVE_ACCESS" : "REJECT_ACCESS",
				MODULE: "USER",
				RECORD_ID: userId,
				BEFORE_JSON: JSON.stringify(before),
				AFTER_JSON: JSON.stringify(record),
				CATATAN: action === "approve"
					? `Akses diluluskan sebagai ${targetRole}`
					: "Permohonan akses ditolak",
			},
		);
	}

	const user = userFromRecord(record);
	const emailAuditId = await stableId("AUD", `access-email:${userId}:${targetRole}`);
	const existingEmailAudit = rowsToRecords(auditData).some((candidate) => candidate.AUDIT_ID === emailAuditId);
	const notification = action === "approve" && !existingEmailAudit
		? await sendAccessApprovedEmail(env, user)
		: {
			sent: false,
			reason: action === "approve" && existingEmailAudit
				? "ALREADY_SENT" as const
				: "NOT_CONFIGURED" as const,
		};
	if (notification.sent) {
		await appendSheetRecord(
			env,
			env.AUDIT_LOG_SHEET,
			authorization.googleAccessToken,
			requireSheetHeaders(auditData, ["AUDIT_ID", "ACTION", "MODULE", "RECORD_ID"]),
			{
				AUDIT_ID: emailAuditId,
				TIMESTAMP: malaysiaTimestamp(),
				USER_EMAIL: authorization.user.email,
				USER_NAME: authorization.user.nama,
				ACTION: "SEND_ACCESS_APPROVED_EMAIL",
				MODULE: "USER",
				RECORD_ID: userId,
				AFTER_JSON: JSON.stringify({ recipient: user.email, provider: "GOOGLE_APPS_SCRIPT" }),
				CATATAN: "E-mel kelulusan akses dihantar",
			},
		);
	}
	return Response.json({
		success: true,
		replayed,
		action,
		user,
		notification,
	});
}

async function protectedRoute(
	request: Request,
	env: Env,
	pathname: string,
): Promise<Response> {
	const authorization = await authorizeRequest(request, env);

	if (pathname === "/api/me") {
		return Response.json({
			success: true,
			user: authorization.user,
		});
	}

	const [sheetData, transactionsData] = await Promise.all([
		getSheetValues(
			env,
			env.MASTER_ITEM_SHEET,
			authorization.googleAccessToken,
		),
		getSheetValues(
			env,
			env.TRANSACTIONS_SHEET,
			authorization.googleAccessToken,
		),
	]);
	const allItems = mapInventoryItems(sheetData, transactionsData);
	// Staf (VIEWER) hanya perlu baki: kos dan nilai tidak dihantar langsung.
	const items = WRITE_ROLES.has(authorization.user.role)
		? allItems
		: allItems.map((item) => ({ ...item, kosSeunit: null, nilaiStokSemasa: null }));

	return Response.json({
		success: true,
		sheet: env.MASTER_ITEM_SHEET,
		count: items.length,
		items,
	});
}

async function createItemRoute(
	request: Request,
	env: Env,
): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!CREATE_ITEM_ROLES.has(authorization.user.role)) {
		throw new ApiError(
			403,
			"ROLE_NOT_ALLOWED",
			"Peranan pengguna tidak dibenarkan mendaftar item.",
		);
	}

	const key = idempotencyKey(request);
	const payload = validateCreateItem(await readJsonBody(request));
	const [itemsData, auditData] = await Promise.all([
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
	]);
	const itemRecords = rowsToRecords(itemsData);
	const auditRecords = rowsToRecords(auditData);
	const auditId = await stableId("AUD", `ITEM:${key}`);
	const existingAudit = auditRecords.find((record) =>
		record.AUDIT_ID === auditId &&
		record.ACTION === "CREATE" &&
		record.MODULE === "ITEM"
	);

	if (existingAudit) {
		const storedResult = parseCreatedItemAudit(existingAudit);
		if (!storedResult || !createItemPayloadMatches(storedResult, payload)) {
			throw new ApiError(
				409,
				"IDEMPOTENCY_CONFLICT",
				"Kunci idempotensi telah digunakan untuk permintaan lain.",
			);
		}

		const existingItem = itemRecords.find(
			(record) => record.ITEM_ID === storedResult.itemId,
		);
		if (existingItem) {
			if (!createdItemMatches(existingItem, storedResult)) {
				throw new ApiError(
					409,
					"IDEMPOTENCY_CONFLICT",
					"Rekod idempotensi bercanggah dengan item sedia ada.",
				);
			}
		} else {
			const duplicate = itemRecords.find((record) =>
				itemMatchesPayload(record, payload)
			);
			if (duplicate) {
				throw new ApiError(
					409,
					"ITEM_ALREADY_EXISTS",
					"Item yang sepadan telah wujud.",
					{ existingItem: existingItemSummary(duplicate) },
				);
			}
			await appendSheetRecord(
				env,
				env.MASTER_ITEM_SHEET,
				authorization.googleAccessToken,
				sheetHeaders(itemsData),
				itemRecord(storedResult),
			);
		}

		return Response.json({
			success: true,
			replayed: true,
			item: publicItemResult(storedResult),
		});
	}

	const duplicate = itemRecords.find((record) => itemMatchesPayload(record, payload));
	if (duplicate) {
		throw new ApiError(
			409,
			"ITEM_ALREADY_EXISTS",
			"Item yang sepadan telah wujud.",
			{ existingItem: existingItemSummary(duplicate) },
		);
	}

	const prefix = CATEGORY_PREFIXES.get(payload.kategori);
	if (!prefix) {
		throw new ApiError(400, "VALIDATION_ERROR", "Kategori tidak sah.");
	}
	const timestamp = malaysiaTimestamp();
	const result: CreatedItemResult = {
		...payload,
		itemId: nextItemId(itemRecords, prefix),
		stokAwal: 0,
		status: "AKTIF",
		createdAt: timestamp,
		updatedAt: timestamp,
	};
	const auditRecord: Record<string, string | number> = {
		AUDIT_ID: auditId,
		TIMESTAMP: timestamp,
		USER_EMAIL: authorization.user.email,
		USER_NAME: authorization.user.nama || authorization.user.email,
		ACTION: "CREATE",
		MODULE: "ITEM",
		RECORD_ID: result.itemId,
		BEFORE_JSON: "",
		AFTER_JSON: JSON.stringify(publicItemResult(result)),
		DEVICE_ID: "",
		IP_HASH: "",
		CATATAN: `Pendaftaran item baharu ${result.itemId}`,
	};

	// AUDIT_LOG menjadi reservasi idempotensi kekal sebelum item ditambah.
	// Jika append item gagal, retry membaca audit ini dan menambah item sahaja.
	// Susunan ini mengelakkan keadaan item berjaya tetapi audit tiada.
	await appendSheetRecord(
		env,
		env.AUDIT_LOG_SHEET,
		authorization.googleAccessToken,
		sheetHeaders(auditData),
		auditRecord,
	);
	await appendSheetRecord(
		env,
		env.MASTER_ITEM_SHEET,
		authorization.googleAccessToken,
		sheetHeaders(itemsData),
		itemRecord(result),
	);

	return Response.json(
		{
			success: true,
			replayed: false,
			item: publicItemResult(result),
		},
		{ status: 201 },
	);
}

async function updateItemRoute(request: Request, env: Env, itemIdInput: string): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!MANAGE_ITEM_ROLES.has(authorization.user.role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Peranan pengguna tidak dibenarkan mengemas kini item.");
	}
	const itemId = normalizedItemId(itemIdInput);
	const payload = validateItemMetadataUpdate(await readJsonBody(request));
	const [itemsData, auditData] = await Promise.all([
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
	]);
	const headers = sheetHeaders(itemsData);
	const records = rowsToRecords(itemsData);
	const recordIndex = records.findIndex((record) => record.ITEM_ID === itemId);
	if (recordIndex < 0) throw new ApiError(404, "ITEM_NOT_FOUND", "Item tidak ditemui.");
	const beforeRecord = records[recordIndex];
	const target = { ...beforeRecord };
	if (payload.provided.has("namaItem")) target.NAMA_ITEM = payload.namaItem!;
	if (payload.provided.has("unit")) target.UNIT = payload.unit!;
	if (payload.provided.has("kosSeunit")) target.KOS_SEUNIT = String(payload.kosSeunit);
	if (payload.provided.has("stokMinimum")) target.STOK_MINIMUM = String(payload.stokMinimum);

	const duplicate = records.find((record, index) => index !== recordIndex &&
		normalizeSpaces(record.KATEGORI).toLocaleUpperCase("ms") === normalizeSpaces(target.KATEGORI).toLocaleUpperCase("ms") &&
		normalizedLookupText(record.NAMA_ITEM) === normalizedLookupText(target.NAMA_ITEM) &&
		normalizeSpaces(record.UNIT).toLocaleUpperCase("ms") === normalizeSpaces(target.UNIT).toLocaleUpperCase("ms"));
	if (duplicate) {
		throw new ApiError(409, "ITEM_ALREADY_EXISTS", "Item yang sepadan telah wujud.", { existingItem: existingItemSummary(duplicate) });
	}

	const changedHeaders = [...payload.provided].filter((field) => {
		const header = ({ namaItem: "NAMA_ITEM", unit: "UNIT", kosSeunit: "KOS_SEUNIT", stokMinimum: "STOK_MINIMUM" } as const)[field];
		return String(beforeRecord[header] ?? "") !== String(target[header] ?? "");
	}).map((field) => ({ namaItem: "NAMA_ITEM", unit: "UNIT", kosSeunit: "KOS_SEUNIT", stokMinimum: "STOK_MINIMUM" } as const)[field]);
	let verifiedRecord = beforeRecord;
	let replayed = changedHeaders.length === 0;
	if (changedHeaders.length > 0) {
		const timestamp = malaysiaTimestamp();
		target.UPDATED_AT = timestamp;
		await updateSheetCells(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken, [
			...changedHeaders.map((header) => ({ columnIndex: headers.indexOf(header), rowNumber: recordIndex + 2, value: target[header] })),
			{ columnIndex: headers.indexOf("UPDATED_AT"), rowNumber: recordIndex + 2, value: timestamp },
		]);
		const verifiedData = await getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken);
		verifiedRecord = rowsToRecords(verifiedData).find((record) => record.ITEM_ID === itemId) ?? {};
		const allowed = new Set([...changedHeaders, "UPDATED_AT"]);
		if (!verifiedRecord.ITEM_ID || !sameRecordExcept(beforeRecord, verifiedRecord, headers, allowed) ||
			[...allowed].some((header) => String(verifiedRecord[header] ?? "") !== String(target[header] ?? ""))) {
			throw new ApiError(500, "WRITE_FAILED", "Kemas kini item tidak dapat disahkan.");
		}
	}

	const auditId = await stableId("AUD", `ITEM:UPDATE:${itemId}:${verifiedRecord.UPDATED_AT}`);
	let audit = rowsToRecords(auditData).find((candidate) => candidate.AUDIT_ID === auditId && candidate.ACTION === "UPDATE" && candidate.MODULE === "ITEM");
	if (!audit) {
		const latestAuditData = changedHeaders.length > 0
			? await getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken)
			: auditData;
		audit = rowsToRecords(latestAuditData).find((candidate) => candidate.AUDIT_ID === auditId && candidate.ACTION === "UPDATE" && candidate.MODULE === "ITEM");
		if (!audit) {
			const auditRecord = itemAuditRecord(auditId, "UPDATE", itemId, authorization.user,
				managedItemSummary(beforeRecord), managedItemSummary(verifiedRecord), "Kemas kini maklumat item");
			await appendSheetRecord(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken, sheetHeaders(latestAuditData), auditRecord);
		}
	} else {
		replayed = true;
	}
	return Response.json({ success: true, replayed, item: managedItemSummary(verifiedRecord) });
}

async function updateItemStatusRoute(request: Request, env: Env, itemIdInput: string): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!MANAGE_ITEM_ROLES.has(authorization.user.role)) {
		throw new ApiError(403, "ROLE_NOT_ALLOWED", "Peranan pengguna tidak dibenarkan mengubah status item.");
	}
	const itemId = normalizedItemId(itemIdInput);
	const payload = validateItemStatusUpdate(await readJsonBody(request));
	const [itemsData, auditData] = await Promise.all([
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
	]);
	const headers = sheetHeaders(itemsData);
	const records = rowsToRecords(itemsData);
	const recordIndex = records.findIndex((record) => record.ITEM_ID === itemId);
	if (recordIndex < 0) throw new ApiError(404, "ITEM_NOT_FOUND", "Item tidak ditemui.");
	const beforeRecord = records[recordIndex];
	const currentStatus = String(beforeRecord.STATUS ?? "").trim().toUpperCase();
	if (!new Set(["AKTIF", "TIDAK_AKTIF"]).has(currentStatus)) {
		throw new ApiError(409, "ITEM_STATUS_CONFLICT", "Status item tidak boleh diubah melalui tindakan ini.");
	}
	const action = payload.status === "AKTIF" ? "REACTIVATE" : "DEACTIVATE";
	let verifiedRecord = beforeRecord;
	let replayed = currentStatus === payload.status;
	if (!replayed) {
		const timestamp = malaysiaTimestamp();
		await updateSheetCells(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken, [
			{ columnIndex: headers.indexOf("STATUS"), rowNumber: recordIndex + 2, value: payload.status },
			{ columnIndex: headers.indexOf("UPDATED_AT"), rowNumber: recordIndex + 2, value: timestamp },
		]);
		const verifiedData = await getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken);
		verifiedRecord = rowsToRecords(verifiedData).find((record) => record.ITEM_ID === itemId) ?? {};
		if (!verifiedRecord.ITEM_ID || verifiedRecord.STATUS !== payload.status || verifiedRecord.UPDATED_AT !== timestamp ||
			!sameRecordExcept(beforeRecord, verifiedRecord, headers, new Set(["STATUS", "UPDATED_AT"]))) {
			throw new ApiError(409, "ITEM_STATUS_CONFLICT", "Status item berubah semasa kemas kini diproses.");
		}
	}
	const auditId = await stableId("AUD", `ITEM:${action}:${itemId}:${verifiedRecord.UPDATED_AT}`);
	let audit = rowsToRecords(auditData).find((candidate) => candidate.AUDIT_ID === auditId && candidate.ACTION === action && candidate.MODULE === "ITEM");
	if (audit) {
		if (audit.CATATAN !== payload.sebab) throw new ApiError(409, "ITEM_STATUS_CONFLICT", "Status item telah diproses dengan sebab berbeza.");
		replayed = true;
	} else {
		const latestAuditData = replayed ? auditData : await getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken);
		audit = rowsToRecords(latestAuditData).find((candidate) => candidate.AUDIT_ID === auditId && candidate.ACTION === action && candidate.MODULE === "ITEM");
		if (audit && audit.CATATAN !== payload.sebab) throw new ApiError(409, "ITEM_STATUS_CONFLICT", "Status item telah diproses dengan sebab berbeza.");
		if (!audit) {
			const beforeSummary = managedItemSummary(beforeRecord);
			if (replayed) beforeSummary.status = payload.status === "AKTIF" ? "TIDAK_AKTIF" : "AKTIF";
			const auditRecord = itemAuditRecord(auditId, action, itemId, authorization.user, beforeSummary, managedItemSummary(verifiedRecord), payload.sebab);
			await appendSheetRecord(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken, sheetHeaders(latestAuditData), auditRecord);
		}
	}
	return Response.json({ success: true, replayed, item: { itemId, status: verifiedRecord.STATUS, updatedAt: verifiedRecord.UPDATED_AT } });
}

async function incomingTransactionRoute(
	request: Request,
	env: Env,
): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!WRITE_ROLES.has(authorization.user.role)) {
		throw new ApiError(
			403,
			"ROLE_NOT_ALLOWED",
			"Peranan pengguna tidak dibenarkan merekod Barang Masuk.",
		);
	}

	const key = idempotencyKey(request);
	const payload = validateIncomingTransaction(await readJsonBody(request));
	const [itemsData, transactionsData, auditData] = await Promise.all([
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.TRANSACTIONS_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
	]);
	const item = rowsToRecords(itemsData).find(
		(candidate) => String(candidate.ITEM_ID ?? "").trim() === payload.itemId,
	);
	if (!item) {
		throw new ApiError(404, "ITEM_NOT_FOUND", "Item tidak ditemui.");
	}
	if (String(item.STATUS ?? "").trim().toUpperCase() !== "AKTIF") {
		throw new ApiError(409, "ITEM_INACTIVE", "Item tidak aktif.");
	}

	const transactionId = await stableId("TXN", key);
	const auditId = await stableId("AUD", key);
	const jumlahNilai = Math.round(payload.kuantiti * payload.kosSeunit * 100) / 100;
	if (!Number.isFinite(jumlahNilai) || jumlahNilai > 1_000_000_000_000) {
		throw new ApiError(400, "VALIDATION_ERROR", "Jumlah nilai tidak sah.");
	}

	const existingTransaction = rowsToRecords(transactionsData).find(
		(record) => record.TRANSACTION_ID === transactionId,
	);
	const result: TransactionResult = {
		transactionId,
		timestamp: existingTransaction?.TIMESTAMP || malaysiaTimestamp(),
		itemId: payload.itemId,
		jenis: "MASUK",
		kuantiti: payload.kuantiti,
		kosSeunit: payload.kosSeunit,
		jumlahNilai,
		pihakTerlibat: payload.pihakTerlibat,
		bahagian: payload.bahagian,
		tujuan: payload.tujuan,
		catatan: payload.catatan,
		createdByName: authorization.user.nama || authorization.user.email,
		createdByEmail: authorization.user.email,
		status: "SAH",
	};

	if (existingTransaction && !matchesExistingTransaction(existingTransaction, result)) {
		throw new ApiError(
			409,
			"IDEMPOTENCY_CONFLICT",
			"Kunci idempotensi telah digunakan untuk permintaan lain.",
		);
	}

	const auditRecords = rowsToRecords(auditData);
	const existingAudit = auditRecords.find((record) => record.AUDIT_ID === auditId);
	const auditRecord: Record<string, string | number> = {
		AUDIT_ID: auditId,
		TIMESTAMP: result.timestamp,
		USER_EMAIL: authorization.user.email,
		USER_NAME: authorization.user.nama || authorization.user.email,
		ACTION: "CREATE",
		MODULE: "TRANSACTION",
		RECORD_ID: transactionId,
		BEFORE_JSON: "",
		AFTER_JSON: JSON.stringify(transactionRecord(result)),
		CATATAN: `Rekod Barang Masuk ${transactionId}`,
	};

	if (!existingTransaction) {
		await appendSheetRecord(
			env,
			env.TRANSACTIONS_SHEET,
			authorization.googleAccessToken,
			sheetHeaders(transactionsData),
			transactionRecord(result),
		);
	}

	if (!existingAudit) {
		await appendSheetRecord(
			env,
			env.AUDIT_LOG_SHEET,
			authorization.googleAccessToken,
			sheetHeaders(auditData),
			auditRecord,
		);
	}

	return Response.json(
		{
			success: true,
			replayed: Boolean(existingTransaction),
			transaction: result,
		},
		{ status: existingTransaction ? 200 : 201 },
	);
}

async function outgoingTransactionRoute(
	request: Request,
	env: Env,
): Promise<Response> {
	const authorization = await authorizeRequest(request, env);
	if (!WRITE_ROLES.has(authorization.user.role)) {
		throw new ApiError(
			403,
			"ROLE_NOT_ALLOWED",
			"Peranan pengguna tidak dibenarkan merekod Barang Keluar.",
		);
	}

	const key = idempotencyKey(request);
	const payload = validateOutgoingTransaction(await readJsonBody(request));
	const { result, replayed } = await recordOutgoingTransaction(env, authorization, payload, key);
	return Response.json(
		{ success: true, replayed, transaction: result },
		{ status: replayed ? 200 : 201 },
	);
}

/** Teras Barang Keluar (idempotens melalui kunci). Digunakan juga oleh penyerahan permohonan. */
async function recordOutgoingTransaction(
	env: Env,
	authorization: { user: AuthorizedUser; googleAccessToken: string },
	payload: OutgoingTransactionPayload,
	key: string,
	auditNote?: string,
): Promise<{ result: TransactionResult; replayed: boolean }> {
	const [itemsData, transactionsData, auditData] = await Promise.all([
		getSheetValues(env, env.MASTER_ITEM_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.TRANSACTIONS_SHEET, authorization.googleAccessToken),
		getSheetValues(env, env.AUDIT_LOG_SHEET, authorization.googleAccessToken),
	]);
	const transactionId = await stableId("TXN", key);
	const auditId = await stableId("AUD", key);
	const existingTransaction = rowsToRecords(transactionsData).find(
		(record) => record.TRANSACTION_ID === transactionId,
	);

	let result: TransactionResult;
	if (existingTransaction) {
		const storedQuantity = sheetNumber(existingTransaction.KUANTITI);
		const storedCost = sheetNumber(existingTransaction.KOS_SEUNIT);
		const storedTotal = sheetNumber(existingTransaction.JUMLAH_NILAI);
		if (storedQuantity === null || storedCost === null || storedTotal === null) {
			throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "Kunci idempotensi telah digunakan untuk permintaan lain.");
		}
		result = {
			transactionId,
			timestamp: existingTransaction.TIMESTAMP,
			itemId: payload.itemId,
			jenis: "KELUAR",
			kuantiti: payload.kuantiti,
			kosSeunit: storedCost,
			jumlahNilai: storedTotal,
			pihakTerlibat: payload.pihakTerlibat,
			bahagian: payload.bahagian,
			tujuan: payload.tujuan,
			catatan: payload.catatan,
			createdByName: existingTransaction.CREATED_BY_NAME,
			createdByEmail: authorization.user.email,
			status: "SAH",
		};
		if (storedQuantity !== payload.kuantiti || !matchesExistingTransaction(existingTransaction, result)) {
			throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "Kunci idempotensi telah digunakan untuk permintaan lain.");
		}
	} else {
		const item = rowsToRecords(itemsData).find(
			(candidate) => String(candidate.ITEM_ID ?? "").trim() === payload.itemId,
		);
		if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "Item tidak ditemui.");
		if (String(item.STATUS ?? "").trim().toUpperCase() !== "AKTIF") {
			throw new ApiError(409, "ITEM_INACTIVE", "Item tidak aktif.");
		}

		const kosSeunit = sheetNumber(item.KOS_SEUNIT);
		if (kosSeunit === null || kosSeunit < 0) {
			throw new ApiError(500, "WRITE_FAILED", "Kos item tidak dapat disahkan.");
		}
		const stokSemasa = currentStockForItem(item, transactionsData);
		if (stokSemasa <= 0 || payload.kuantiti > stokSemasa) {
			throw new ApiError(
				409,
				"INSUFFICIENT_STOCK",
				"Kuantiti Barang Keluar melebihi baki stok semasa.",
				{ stokSemasa, kuantitiDiminta: payload.kuantiti },
			);
		}
		const jumlahNilai = roundMoney(payload.kuantiti * kosSeunit);
		if (!Number.isFinite(jumlahNilai) || jumlahNilai > 1_000_000_000_000) {
			throw new ApiError(400, "VALIDATION_ERROR", "Jumlah nilai tidak sah.");
		}
		result = {
			transactionId,
			timestamp: malaysiaTimestamp(),
			itemId: payload.itemId,
			jenis: "KELUAR",
			kuantiti: payload.kuantiti,
			kosSeunit,
			jumlahNilai,
			pihakTerlibat: payload.pihakTerlibat,
			bahagian: payload.bahagian,
			tujuan: payload.tujuan,
			catatan: payload.catatan,
			createdByName: authorization.user.nama || authorization.user.email,
			createdByEmail: authorization.user.email,
			status: "SAH",
		};
	}

	const existingAudit = rowsToRecords(auditData).find((record) => record.AUDIT_ID === auditId);
	const auditRecord: Record<string, string | number> = {
		AUDIT_ID: auditId,
		TIMESTAMP: result.timestamp,
		USER_EMAIL: authorization.user.email,
		USER_NAME: result.createdByName,
		ACTION: "CREATE",
		MODULE: "TRANSACTION",
		RECORD_ID: transactionId,
		BEFORE_JSON: "",
		AFTER_JSON: JSON.stringify(transactionRecord(result)),
		CATATAN: auditNote ?? `Rekod Barang Keluar ${transactionId}`,
	};

	if (!existingTransaction) {
		await appendSheetRecord(
			env,
			env.TRANSACTIONS_SHEET,
			authorization.googleAccessToken,
			sheetHeaders(transactionsData),
			transactionRecord(result),
		);
	}
	if (!existingAudit) {
		await appendSheetRecord(
			env,
			env.AUDIT_LOG_SHEET,
			authorization.googleAccessToken,
			sheetHeaders(auditData),
			auditRecord,
		);
	}

	return { result, replayed: Boolean(existingTransaction) };
}

/** Ralat selamat: ApiError <500 dipulangkan; ralat lain disembunyikan sebagai 500. */
function safeRouteError(error: unknown, fallback: string, path: string): ApiError {
	const apiError = error instanceof ApiError ? error : new ApiError(500, "INTERNAL_ERROR", fallback);
	const safe = apiError.status >= 500 && !["AUTH_CONFIG_ERROR", "AUTH_SERVICE_ERROR", "REQUESTS_SHEET_MISSING"].includes(apiError.code)
		? new ApiError(500, "WRITE_FAILED", fallback)
		: apiError;
	if (safe.status >= 500) console.error(JSON.stringify({ message: "route failed", code: safe.code, path, status: safe.status }));
	return safe;
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
	const origin = allowedOrigin(request, env);

	if (request.method === "OPTIONS") {
		if (!origin) {
			return Response.json(
				{
					error: "CORS_ORIGIN_DENIED",
					message: "Origin tidak dibenarkan.",
				},
				{
					status: 403,
					headers: {
						Vary: "Origin",
					},
				},
			);
		}

		return new Response(null, {
			status: 204,
			headers: getCorsHeaders(origin),
		});
	}

	const url = new URL(request.url);

	if (await rateLimited(request, env, url.pathname)) {
		const limited = Response.json(
			{
				success: false,
				error: "RATE_LIMITED",
				message: "Terlalu banyak permintaan. Cuba lagi sebentar.",
			},
			{ status: 429, headers: { "Retry-After": "60" } },
		);
		return addCorsHeaders(limited, origin);
	}

	if (request.method === "POST" && url.pathname === "/auth/google") {
		try {
			return addCorsHeaders(await googleSignInRoute(request, env), origin);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(500, "INTERNAL_ERROR", "Log masuk tidak dapat diproses.");
			if (apiError.status >= 500) console.error(JSON.stringify({
				message: "google sign-in failed",
				code: apiError.code,
				path: url.pathname,
				status: apiError.status,
			}));
			return addCorsHeaders(errorResponse(apiError), origin);
		}
	}

	if (request.method === "GET" && url.pathname === "/health") {
		return addCorsHeaders(Response.json({
			service: "ITU eSTOR API",
			status: "running",
			environment: env.APP_ENV,
			timestamp: new Date().toISOString(),
		}), origin);
	}

	if (
		request.method === "GET" &&
		(url.pathname === "/api/me" || url.pathname === "/api/items")
	) {
		try {
			return addCorsHeaders(
				url.pathname === "/api/me"
					? await meRoute(request, env)
					: await protectedRoute(request, env, url.pathname),
				origin,
			);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(
					500,
					"INTERNAL_ERROR",
					"Ralat dalaman berlaku.",
				);

			if (apiError.status >= 500) {
				console.error(JSON.stringify({
					message: "protected route failed",
					code: apiError.code,
					path: url.pathname,
					status: apiError.status,
				}));
			}
			return addCorsHeaders(errorResponse(apiError), origin);
		}
	}

	if (request.method === "POST" && url.pathname === "/api/sessions/revoke") {
		try {
			return addCorsHeaders(await revokeOwnSessionsRoute(request, env), origin);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(500, "INTERNAL_ERROR", "Sesi tidak dapat dibatalkan.");
			if (apiError.status >= 500) console.error(JSON.stringify({
				message: "session revoke failed",
				code: apiError.code,
				path: url.pathname,
				status: apiError.status,
			}));
			return addCorsHeaders(errorResponse(apiError), origin);
		}
	}

	if (request.method === "GET" && url.pathname === "/api/users") {
		try {
			return addCorsHeaders(await userListRoute(request, env), origin);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(500, "INTERNAL_ERROR", "Pengguna tidak dapat dimuatkan.");
			if (apiError.status >= 500) console.error(JSON.stringify({
				message: "user list route failed",
				code: apiError.code,
				path: url.pathname,
				status: apiError.status,
			}));
			return addCorsHeaders(errorResponse(apiError), origin);
		}
	}

	if (request.method === "POST" && url.pathname === "/api/users") {
		try {
			return addCorsHeaders(await createUserRoute(request, env), origin);
		} catch (error) {
			return addCorsHeaders(errorResponse(safeRouteError(error, "Pengguna tidak dapat ditambah.", url.pathname)), origin);
		}
	}

	const userRemoveMatch = url.pathname.match(/^\/api\/users\/([^/]+)\/remove$/);
	if (request.method === "POST" && userRemoveMatch) {
		try {
			return addCorsHeaders(await removeUserRoute(request, env, userRemoveMatch[1]), origin);
		} catch (error) {
			return addCorsHeaders(errorResponse(safeRouteError(error, "Pengguna tidak dapat dibuang.", url.pathname)), origin);
		}
	}

	const accessDecisionMatch = url.pathname.match(/^\/api\/users\/([^/]+)\/(approve|reject)$/);
	if (request.method === "POST" && accessDecisionMatch) {
		try {
			return addCorsHeaders(
				await decideAccessRoute(
					request,
					env,
					accessDecisionMatch[1],
					accessDecisionMatch[2] as "approve" | "reject",
				),
				origin,
			);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(500, "WRITE_FAILED", "Keputusan akses tidak dapat disimpan.");
			const safeError = apiError.status >= 500 && !["AUTH_CONFIG_ERROR", "AUTH_SERVICE_ERROR"].includes(apiError.code)
				? new ApiError(500, "WRITE_FAILED", "Keputusan akses tidak dapat disimpan.")
				: apiError;
			if (safeError.status >= 500) console.error(JSON.stringify({
				message: "access decision route failed",
				code: safeError.code,
				path: url.pathname,
				status: safeError.status,
			}));
			return addCorsHeaders(errorResponse(safeError), origin);
		}
	}

	const userUpdateMatch = url.pathname.match(/^\/api\/users\/([^/]+)$/);
	if (request.method === "PATCH" && userUpdateMatch) {
		try {
			return addCorsHeaders(await updateUserRoute(request, env, userUpdateMatch[1]), origin);
		} catch (error) {
			const apiError = error instanceof ApiError ? error : new ApiError(500, "WRITE_FAILED", "Pengguna tidak dapat dikemas kini.");
			const safeError = apiError.status >= 500 && !["AUTH_CONFIG_ERROR", "AUTH_SERVICE_ERROR"].includes(apiError.code)
				? new ApiError(500, "WRITE_FAILED", "Pengguna tidak dapat dikemas kini.")
				: apiError;
			if (safeError.status >= 500) console.error(JSON.stringify({ message: "user update route failed", code: safeError.code, path: url.pathname, status: safeError.status }));
			return addCorsHeaders(errorResponse(safeError), origin);
		}
	}

	if (url.pathname === "/api/requests" && (request.method === "GET" || request.method === "POST")) {
		try {
			return addCorsHeaders(
				request.method === "GET" ? await requestListRoute(request, env, url) : await createRequestRoute(request, env),
				origin,
			);
		} catch (error) {
			return addCorsHeaders(errorResponse(safeRouteError(error, "Permohonan tidak dapat diproses.", url.pathname)), origin);
		}
	}

	const requestActionMatch = url.pathname.match(/^\/api\/requests\/([^/]+)\/([a-z]+)$/);
	if (request.method === "POST" && requestActionMatch && REQUEST_ACTIONS.has(requestActionMatch[2])) {
		try {
			return addCorsHeaders(await requestActionRoute(request, env, requestActionMatch[1], requestActionMatch[2]), origin);
		} catch (error) {
			return addCorsHeaders(errorResponse(safeRouteError(error, "Permohonan tidak dapat diproses.", url.pathname)), origin);
		}
	}

	if (request.method === "GET" && url.pathname === "/api/audit") {
		try {
			return addCorsHeaders(await auditListRoute(request, env, url), origin);
		} catch (error) {
			return addCorsHeaders(errorResponse(safeRouteError(error, "Log audit tidak dapat dimuatkan.", url.pathname)), origin);
		}
	}

	if (request.method === "GET" && url.pathname === "/api/transactions") {
		try {
			return addCorsHeaders(
				await transactionListRoute(request, env, url),
				origin,
			);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(500, "INTERNAL_ERROR", "Transaksi tidak dapat dimuatkan.");
			if (apiError.status >= 500) {
				console.error(JSON.stringify({
					message: "transaction list route failed",
					code: apiError.code,
					path: url.pathname,
					status: apiError.status,
				}));
			}
			return addCorsHeaders(errorResponse(apiError), origin);
		}
	}

	if (
		request.method === "POST" &&
		url.pathname === "/api/items"
	) {
		try {
			return addCorsHeaders(
				await createItemRoute(request, env),
				origin,
			);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(
					500,
					"WRITE_FAILED",
					"Item tidak dapat disimpan.",
				);
			const safeError = apiError.status >= 500 &&
					!["AUTH_CONFIG_ERROR", "AUTH_SERVICE_ERROR"].includes(apiError.code)
				? new ApiError(500, "WRITE_FAILED", "Item tidak dapat disimpan.")
				: apiError;

			if (safeError.status >= 500) {
				console.error(JSON.stringify({
					message: "create item route failed",
					code: safeError.code,
					path: url.pathname,
					status: safeError.status,
				}));
			}
			return addCorsHeaders(errorResponse(safeError), origin);
		}
	}

	const itemStatusMatch = url.pathname.match(/^\/api\/items\/([^/]+)\/status$/);
	const itemUpdateMatch = url.pathname.match(/^\/api\/items\/([^/]+)$/);
	if ((request.method === "PATCH" && itemUpdateMatch) || (request.method === "POST" && itemStatusMatch)) {
		try {
			return addCorsHeaders(
				request.method === "PATCH"
					? await updateItemRoute(request, env, itemUpdateMatch![1])
					: await updateItemStatusRoute(request, env, itemStatusMatch![1]),
				origin,
			);
		} catch (error) {
			const apiError = error instanceof ApiError ? error : new ApiError(500, "WRITE_FAILED", "Item tidak dapat dikemas kini.");
			const safeError = apiError.status >= 500 && !["AUTH_CONFIG_ERROR", "AUTH_SERVICE_ERROR"].includes(apiError.code)
				? new ApiError(500, "WRITE_FAILED", "Item tidak dapat dikemas kini.") : apiError;
			if (safeError.status >= 500) console.error(JSON.stringify({ message: "manage item route failed", code: safeError.code, path: url.pathname, status: safeError.status }));
			return addCorsHeaders(errorResponse(safeError), origin);
		}
	}

	if (
		request.method === "POST" &&
		(url.pathname === "/api/transactions/in" || url.pathname === "/api/transactions/out")
	) {
		try {
			return addCorsHeaders(
				url.pathname.endsWith("/out")
					? await outgoingTransactionRoute(request, env)
					: await incomingTransactionRoute(request, env),
				origin,
			);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(
					500,
					"WRITE_FAILED",
					"Transaksi tidak dapat disimpan.",
				);
			const safeError = apiError.status >= 500 &&
					!["AUTH_CONFIG_ERROR", "AUTH_SERVICE_ERROR"].includes(apiError.code)
				? new ApiError(500, "WRITE_FAILED", "Transaksi tidak dapat disimpan.")
				: apiError;

			if (safeError.status >= 500) {
				console.error(JSON.stringify({
					message: "inventory transaction route failed",
					code: safeError.code,
					path: url.pathname,
					status: safeError.status,
				}));
			}
			return addCorsHeaders(errorResponse(safeError), origin);
		}
	}

	const cancellationMatch = url.pathname.match(/^\/api\/transactions\/([^/]+)\/cancel$/);
	if (request.method === "POST" && cancellationMatch) {
		try {
			return addCorsHeaders(
				await cancelTransactionRoute(request, env, cancellationMatch[1]),
				origin,
			);
		} catch (error) {
			const apiError = error instanceof ApiError
				? error
				: new ApiError(500, "WRITE_FAILED", "Transaksi tidak dapat dibatalkan.");
			const safeError = apiError.status >= 500 &&
					!["AUTH_CONFIG_ERROR", "AUTH_SERVICE_ERROR"].includes(apiError.code)
				? new ApiError(500, "WRITE_FAILED", "Transaksi tidak dapat dibatalkan.")
				: apiError;
			if (safeError.status >= 500) {
				console.error(JSON.stringify({
					message: "cancel transaction route failed",
					code: safeError.code,
					path: url.pathname,
					status: safeError.status,
				}));
			}
			return addCorsHeaders(errorResponse(safeError), origin);
		}
	}

	return addCorsHeaders(Response.json(
		{
			error: "NOT_FOUND",
			message: "Endpoint tidak ditemui.",
		},
		{ status: 404 },
	), origin);
}

export default {
	async fetch(request, env): Promise<Response> {
		return withSecurityHeaders(await handleRequest(request, env));
	},
} satisfies ExportedHandler<Env>;
