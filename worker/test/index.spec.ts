import {
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import {
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import worker from "../src/index";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const TEST_SERVICE_ACCOUNT_EMAIL = "worker-test@example.invalid";
const TEST_PRIVATE_KEY_ID = "test-key-id";
const TEST_GOOGLE_ACCESS_TOKEN = "test-google-access-token";
const TEST_GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
const TEST_SESSION_SECRET = "test-session-secret-that-is-long-enough-123";
const TEST_GOOGLE_KID = "test-google-kid";
const TEST_USER_EMAIL = "itumelaka@gmail.com";
const PRODUCTION_ORIGIN = "https://itumelaka.github.io";
const LOCAL_ORIGIN = "http://localhost:5173";
const DISALLOWED_ORIGIN = "https://example.com";

let testPrivateKey: string;
let TEST_SESSION_TOKEN: string;
let testGoogleKeyPair: CryptoKeyPair;
let testGoogleJwk: JsonWebKey;

function testBase64Url(input: string | ArrayBuffer): string {
	const bytes = typeof input === "string"
		? new TextEncoder().encode(input)
		: new Uint8Array(input);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function mintSessionToken(
	email = TEST_USER_EMAIL,
	overrides: Record<string, unknown> = {},
	secret = TEST_SESSION_SECRET,
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const header = testBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
	const payload = testBase64Url(JSON.stringify({
		iss: "ituestor-api",
		sub: email,
		name: "Pengguna Google",
		iat: now,
		exp: now + 3600,
		...overrides,
	}));
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${payload}`));
	return `${header}.${payload}.${testBase64Url(signature)}`;
}

async function mintGoogleIdToken(
	overrides: Record<string, unknown> = {},
	kid = TEST_GOOGLE_KID,
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const header = testBase64Url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
	const payload = testBase64Url(JSON.stringify({
		iss: "https://accounts.google.com",
		aud: TEST_GOOGLE_CLIENT_ID,
		sub: "1234567890",
		email: "Pegawai@Example.com",
		email_verified: true,
		name: "Pegawai Stor",
		picture: "https://lh3.googleusercontent.com/a/test",
		iat: now,
		exp: now + 3600,
		...overrides,
	}));
	const signature = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		testGoogleKeyPair.privateKey,
		new TextEncoder().encode(`${header}.${payload}`),
	);
	return `${header}.${payload}.${testBase64Url(signature)}`;
}

function mockGoogleJwks() {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
		if (url === "https://www.googleapis.com/oauth2/v3/certs") {
			return Response.json(
				{ keys: [{ ...testGoogleJwk, kid: TEST_GOOGLE_KID, alg: "RS256", use: "sig" }] },
				{ headers: { "Cache-Control": "public, max-age=3600" } },
			);
		}
		throw new Error(`Unexpected fetch: ${url}`);
	});
}

async function createTestPrivateKey(): Promise<string> {
	const keyPair = (await crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	)) as CryptoKeyPair;

	const privateKey = await crypto.subtle.exportKey("pkcs8", keyPair.privateKey);
	const bytes = new Uint8Array(privateKey as ArrayBuffer);
	let binary = "";

	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}

	const base64 = btoa(binary);
	const lines = base64.match(/.{1,64}/g) ?? [];

	return [
		"-----BEGIN PRIVATE KEY-----",
		...lines,
		"-----END PRIVATE KEY-----",
	].join("\n");
}

const REQUEST_HEADERS = [
	"REQUEST_ID", "REQUESTED_AT", "REQUESTED_BY_EMAIL", "REQUESTED_BY_NAME", "ITEM_ID", "KUANTITI",
	"BAHAGIAN", "TUJUAN", "CATATAN", "STATUS", "APPROVED_BY_EMAIL", "APPROVED_BY_NAME", "APPROVED_AT",
	"FULFILLED_BY_EMAIL", "FULFILLED_BY_NAME", "FULFILLED_AT", "TRANSACTION_ID", "UPDATED_AT",
	"ASSET_APPROVAL_STATUS", "ASSET_APPROVED_BY_NAME", "ASSET_APPROVED_BY_EMAIL", "ASSET_APPROVED_AT",
	"MANUAL_FORM_NO", "MANUAL_FORM_URL",
];

function createTestEnv() {
	return {
		APP_ENV: "production",
		SPREADSHEET_ID: "test-spreadsheet-id",
		MASTER_ITEM_SHEET: "MASTER_ITEM",
		USERS_SHEET: "USERS",
		TRANSACTIONS_SHEET: "TRANSACTIONS",
		AUDIT_LOG_SHEET: "AUDIT_LOG",
		GOOGLE_CLIENT_ID: TEST_GOOGLE_CLIENT_ID,
		SESSION_SECRET: TEST_SESSION_SECRET,
		GOOGLE_SERVICE_ACCOUNT_EMAIL: TEST_SERVICE_ACCOUNT_EMAIL,
		GOOGLE_PRIVATE_KEY_ID: TEST_PRIVATE_KEY_ID,
		GOOGLE_PRIVATE_KEY: testPrivateKey,
	};
}

type TestUserRecord = {
	userId?: string;
	nama?: string;
	email?: string;
	role?: string;
	status?: string;
	sesiSahSelepas?: string;
};

type AuthenticatedFetchOptions = {
	user?: TestUserRecord | null;
	users?: TestUserRecord[];
	inventoryRows?: string[][];
	googleAuthFailure?: boolean;
	transactionRows?: string[][];
	auditRows?: string[][];
	failTransactionAppend?: boolean;
	failAuditAppend?: boolean;
	failAuditAppendOnce?: boolean;
	failItemAppend?: boolean;
	failItemAppendOnce?: boolean;
	itemHeaders?: string[];
	transactionHeaders?: string[];
	failTransactionRead?: boolean;
	failStatusUpdate?: boolean;
	failItemUpdate?: boolean;
	failUserAppend?: boolean;
	failUserUpdate?: boolean;
	withSessionColumn?: boolean;
	requestRows?: string[][] | null;
};

const USERS_HEADERS = [
	"USER_ID",
	"NAMA",
	"EMAIL",
	"ROLE",
	"STATUS",
	"CREATED_AT",
	"UPDATED_AT",
];

const ITEM_HEADERS = [
	"ITEM_ID",
	"KATEGORI",
	"NAMA_ITEM",
	"NAMA_ITEM_ASAL",
	"UNIT",
	"KOS_SEUNIT",
	"STOK_AWAL",
	"STOK_MINIMUM",
	"STATUS",
	"SUMBER_TAB",
	"SUMBER_BARIS",
	"CREATED_AT",
	"UPDATED_AT",
];
const TRANSACTION_HEADERS = [
	"TRANSACTION_ID", "TIMESTAMP", "ITEM_ID", "JENIS", "KUANTITI",
	"KOS_SEUNIT", "JUMLAH_NILAI", "PIHAK_TERLIBAT", "BAHAGIAN", "TUJUAN",
	"CATATAN", "CREATED_BY_EMAIL", "CREATED_BY_NAME", "STATUS",
];
const AUDIT_HEADERS = [
	"AUDIT_ID", "TIMESTAMP", "USER_EMAIL", "USER_NAME", "ACTION", "MODULE",
	"RECORD_ID", "BEFORE_JSON", "AFTER_JSON", "DEVICE_ID", "IP_HASH", "CATATAN",
];
const VALID_IDEMPOTENCY_KEY = "123e4567-e89b-42d3-a456-426614174000";

function bearerHeaders(token = TEST_SESSION_TOKEN): HeadersInit {
	return { Authorization: `Bearer ${token}` };
}

function activeUser(overrides: TestUserRecord = {}): TestUserRecord {
	return {
		userId: "USR-0001",
		nama: "ITU Melaka",
		email: TEST_USER_EMAIL,
		role: "SUPER_ADMIN",
		status: "AKTIF",
		...overrides,
	};
}

function userRow(user: TestUserRecord): string[] {
	return [
		user.userId ?? "",
		user.nama ?? "",
		user.email ?? "",
		user.role ?? "",
		user.status ?? "",
		"2026-07-29T09:00:00+08:00",
		"2026-07-29T09:00:00+08:00",
	];
}

function inventoryRows(count = 130): string[][] {
	return Array.from({ length: count }, (_, index) => {
		const itemNumber = index + 1;
		return [
			`AT-${String(itemNumber).padStart(4, "0")}`,
			"ALAT TULIS",
			index === 0 ? "Kertas A4 80gsm" : `Item Ujian ${itemNumber}`,
			index === 0 ? "KERTAS A4 80GSM" : `ITEM UJIAN ${itemNumber}`,
			"RIM",
			index === 0 ? "RM 1,234.50" : "1.00",
			index === 0 ? "12" : "1",
			index === 0 ? "2" : "0",
			"AKTIF",
			"ALAT TULIS",
			String(itemNumber + 1),
			"2026-07-29T09:00:00+08:00",
			"2026-07-29T09:00:00+08:00",
		];
	});
}

function mockAuthenticatedFetch(options: AuthenticatedFetchOptions = {}) {
	const user = options.user === undefined ? activeUser() : options.user;
	const users = (options.users ?? (user ? [user] : [])).map((record) =>
		options.withSessionColumn ? [...userRow(record), record.sesiSahSelepas ?? ""] : userRow(record));
	const usersHeaders = options.withSessionColumn ? [...USERS_HEADERS, "SESI_SAH_SELEPAS"] : USERS_HEADERS;
	const itemHeaders = options.itemHeaders ?? ITEM_HEADERS;
	const sourceRows = options.inventoryRows ?? inventoryRows();
	const rows = options.itemHeaders
		? sourceRows.map((row) => itemHeaders.map(
			(header) => row[ITEM_HEADERS.indexOf(header)] ?? "",
		))
		: sourceRows;
	const transactions = options.transactionRows ?? [];
	const transactionHeaders = options.transactionHeaders ?? TRANSACTION_HEADERS;
	const audits = options.auditRows ?? [];
	const requests = options.requestRows === undefined ? [] : options.requestRows;
	let auditAppendFailuresRemaining = options.failAuditAppendOnce ? 1 : 0;
	let itemAppendFailuresRemaining = options.failItemAppendOnce ? 1 : 0;

	return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url =
			typeof input === "string"
				? input
				: input instanceof URL
					? input.toString()
					: input.url;

		if (url.startsWith("https://script.google.com/macros/s/")) {
			return Response.json({ ok: true });
		}

		if (url === "https://oauth2.googleapis.com/token") {
			if (options.googleAuthFailure) {
				return Response.json({ error: "invalid_grant" }, { status: 401 });
			}
			return Response.json({
				access_token: TEST_GOOGLE_ACCESS_TOKEN,
				token_type: "Bearer",
				expires_in: 3600,
			});
		}

		if (url.startsWith("https://sheets.googleapis.com/v4/spreadsheets/")) {
			const headers = new Headers(init?.headers);
			expect(headers.get("Authorization")).toBe(
				`Bearer ${TEST_GOOGLE_ACCESS_TOKEN}`,
			);
			const decodedUrl = decodeURIComponent(url);

			if (init?.method === "POST" && decodedUrl.endsWith("/values:batchUpdate")) {
				if (options.failItemUpdate || options.failUserUpdate) {
					return Response.json({ error: "write failed" }, { status: 500 });
				}
				const body = JSON.parse(String(init?.body)) as {
					valueInputOption: string;
					data: Array<{ range: string; values: Array<Array<string | number>> }>;
				};
				expect(body.valueInputOption).toBe("RAW");
				for (const update of body.data) {
					const match = update.range.match(/^(MASTER_ITEM|USERS|REQUESTS)!([A-Z]+)(\d+)$/);
					if (!match) throw new Error(`Julat kemas kini tidak sah: ${update.range}`);
					const columnIndex = [...match[2]].reduce(
						(value, character) => value * 26 + character.charCodeAt(0) - 64,
						0,
					) - 1;
					const rowIndex = Number(match[3]) - 2;
					const targetRows = match[1] === "USERS" ? users : match[1] === "REQUESTS" ? (requests ?? []) : rows;
					if (!targetRows[rowIndex]) throw new Error("Baris tidak wujud.");
					targetRows[rowIndex][columnIndex] = String(update.values[0]?.[0] ?? "");
				}
				return Response.json({ totalUpdatedRows: 1, totalUpdatedCells: body.data.length });
			}

			if (init?.method === "PUT" && decodedUrl.includes("/values/TRANSACTIONS!")) {
				if (options.failStatusUpdate) {
					return Response.json({ error: "write failed" }, { status: 500 });
				}
				const match = decodedUrl.match(/TRANSACTIONS!([A-Z]+)(\d+)/);
				if (!match) throw new Error(`Julat kemas kini tidak sah: ${decodedUrl}`);
				const columnIndex = [...match[1]].reduce(
					(value, character) => value * 26 + character.charCodeAt(0) - 64,
					0,
				) - 1;
				const rowIndex = Number(match[2]) - 2;
				const body = JSON.parse(String(init?.body)) as { values: string[][] };
				if (!transactions[rowIndex]) throw new Error("Baris transaksi tidak wujud.");
				transactions[rowIndex][columnIndex] = String(body.values[0]?.[0] ?? "");
				return Response.json({ updatedRows: 1, updatedCells: 1 });
			}

			if (init?.method === "PUT" && decodedUrl.includes("/values/USERS!")) {
				const match = decodedUrl.match(/USERS!([A-Z]+)(\d+)/);
				if (!match) throw new Error(`Julat kemas kini tidak sah: ${decodedUrl}`);
				const columnIndex = [...match[1]].reduce(
					(value, character) => value * 26 + character.charCodeAt(0) - 64,
					0,
				) - 1;
				const rowIndex = Number(match[2]) - 2;
				const body = JSON.parse(String(init?.body)) as { values: string[][] };
				if (!users[rowIndex]) throw new Error("Baris pengguna tidak wujud.");
				users[rowIndex][columnIndex] = String(body.values[0]?.[0] ?? "");
				return Response.json({ updatedRows: 1, updatedCells: 1 });
			}

			if (decodedUrl.includes("/values/REQUESTS!A:Z")) {
				if (!requests) return Response.json({ error: "Unable to parse range" }, { status: 400 });
				if (decodedUrl.includes(":append")) {
					const body = JSON.parse(String(init?.body)) as { values: string[][] };
					requests.push(body.values[0] ?? []);
					return Response.json({ updates: { updatedRows: 1 } });
				}
				return Response.json({
					range: `REQUESTS!A1:X${requests.length + 1}`,
					majorDimension: "ROWS",
					values: [REQUEST_HEADERS, ...requests],
				});
			}

			if (decodedUrl.includes("/values/USERS!A:Z:append")) {
				if (options.failUserAppend) return Response.json({ error: "write failed" }, { status: 500 });
				const body = JSON.parse(String(init?.body)) as { values: string[][] };
				users.push(body.values[0] ?? []);
				return Response.json({ updates: { updatedRows: 1 } });
			}

			if (decodedUrl.includes("/values/USERS!A:Z")) {
				return Response.json({
					range: `USERS!A1:G${users.length + 1}`,
					majorDimension: "ROWS",
					values: [usersHeaders, ...users],
				});
			}

			if (decodedUrl.includes("/values/MASTER_ITEM!A:Z:append")) {
				if (options.failItemAppend || itemAppendFailuresRemaining > 0) {
					itemAppendFailuresRemaining -= 1;
					return Response.json({ error: "write failed" }, { status: 500 });
				}
				const body = JSON.parse(String(init?.body)) as { values: string[][] };
				rows.push(body.values[0] ?? []);
				return Response.json({ updates: { updatedRows: 1 } });
			}

			if (decodedUrl.includes("/values/MASTER_ITEM!A:Z")) {
				return Response.json({
					range: `MASTER_ITEM!A1:M${rows.length + 1}`,
					majorDimension: "ROWS",
					values: [itemHeaders, ...rows],
				});
			}

			if (decodedUrl.includes("/values/TRANSACTIONS!A:Z:append")) {
				if (options.failTransactionAppend) {
					return Response.json({ error: "write failed" }, { status: 500 });
				}
				const body = JSON.parse(String(init?.body)) as { values: string[][] };
				transactions.push(body.values[0] ?? []);
				return Response.json({ updates: { updatedRows: 1 } });
			}

			if (decodedUrl.includes("/values/AUDIT_LOG!A:Z:append")) {
				if (options.failAuditAppend || auditAppendFailuresRemaining > 0) {
					auditAppendFailuresRemaining -= 1;
					return Response.json({ error: "write failed" }, { status: 500 });
				}
				const body = JSON.parse(String(init?.body)) as { values: string[][] };
				audits.push(body.values[0] ?? []);
				return Response.json({ updates: { updatedRows: 1 } });
			}

			if (decodedUrl.includes("/values/TRANSACTIONS!A:Z")) {
				if (options.failTransactionRead) {
					return Response.json({ error: "read failed" }, { status: 500 });
				}
				return Response.json({
					range: `TRANSACTIONS!A1:N${transactions.length + 1}`,
					majorDimension: "ROWS",
					values: [transactionHeaders, ...transactions],
				});
			}

			if (decodedUrl.includes("/values/AUDIT_LOG!A:Z")) {
				return Response.json({
					range: `AUDIT_LOG!A1:J${audits.length + 1}`,
					majorDimension: "ROWS",
					values: [AUDIT_HEADERS, ...audits],
				});
			}
		}

		throw new Error(`Permintaan luar tidak dijangka: ${url}`);
	});
}

async function dispatch(
	path: string,
	method = "GET",
	headers?: HeadersInit,
	body?: string,
	envOverrides: Record<string, unknown> = {},
): Promise<Response> {
	const request = new IncomingRequest(`https://ituestor.test${path}`, {
		method,
		headers,
		body,
	});
	const context = createExecutionContext();
	const response = await worker.fetch(request, { ...createTestEnv(), ...envOverrides } as unknown as Env);

	await waitOnExecutionContext(context);
	return response;
}

function incomingHeaders(
	key = VALID_IDEMPOTENCY_KEY,
	token = TEST_SESSION_TOKEN,
): HeadersInit {
	return {
		...bearerHeaders(token),
		"Content-Type": "application/json",
		"Idempotency-Key": key,
	};
}

function cancellationHeaders(): HeadersInit {
	return {
		...bearerHeaders(),
		"Content-Type": "application/json",
	};
}

function cancellationBody(sebab = "Kesilapan penerimaan stok"): string {
	return JSON.stringify({ sebab });
}

function incomingBody(overrides: Record<string, unknown> = {}): string {
	return JSON.stringify({
		itemId: "AT-0001",
		kuantiti: 5,
		kosSeunit: 12.5,
		catatan: "Dokumen DO-001",
		...overrides,
	});
}

function outgoingBody(overrides: Record<string, unknown> = {}): string {
	return JSON.stringify({
		itemId: "AT-0001",
		kuantiti: 5,
		pihakTerlibat: "Pegawai Penerima",
		bahagian: "Pentadbiran",
		tujuan: "Kegunaan pejabat",
		catatan: "Borang keluar BK-001",
		...overrides,
	});
}

function createItemBody(overrides: Record<string, unknown> = {}): string {
	return JSON.stringify({
		kategori: "BAHAN KIMIA",
		namaItem: "Pencuci Makmal",
		unit: "BOTOL",
		kosSeunit: 12.5,
		stokMinimum: 3,
		...overrides,
	});
}

function transactionRow(overrides: Record<string, string | number> = {}): string[] {
	const record: Record<string, string | number> = {
		TRANSACTION_ID: crypto.randomUUID(),
		TIMESTAMP: "2026-08-03T10:00:00+08:00",
		ITEM_ID: "AT-0001",
		JENIS: "MASUK",
		KUANTITI: 1,
		KOS_SEUNIT: 1,
		JUMLAH_NILAI: 1,
		PIHAK_TERLIBAT: "Pembekal Ujian",
		BAHAGIAN: "Stor",
		TUJUAN: "Ujian",
		CATATAN: "",
		CREATED_BY_EMAIL: TEST_USER_EMAIL,
		CREATED_BY_NAME: "ITU Melaka",
		STATUS: "SAH",
		...overrides,
	};
	return TRANSACTION_HEADERS.map((header) => String(record[header] ?? ""));
}

beforeAll(async () => {
	testPrivateKey = await createTestPrivateKey();
	TEST_SESSION_TOKEN = await mintSessionToken();
	testGoogleKeyPair = (await crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	)) as CryptoKeyPair;
	testGoogleJwk = (await crypto.subtle.exportKey("jwk", testGoogleKeyPair.publicKey)) as JsonWebKey;
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ITU eSTOR Worker", () => {
	it("returns a safe production health response", async () => {
		const response = await dispatch("/health");
		const body = await response.json<{
			service: string;
			status: string;
			environment: string;
			timestamp: string;
		}>();
		const serializedBody = JSON.stringify(body);

		expect(response.status).toBe(200);
		expect(body).toMatchObject({
			service: "ITU eSTOR API",
			status: "running",
			environment: "production",
		});
		expect(body.timestamp).toBeTypeOf("string");
		expect(serializedBody).not.toContain("credentials");
		expect(serializedBody).not.toContain("PRIVATE KEY");
		expect(serializedBody).not.toContain(TEST_PRIVATE_KEY_ID);
		expect(serializedBody).not.toContain(TEST_SERVICE_ACCOUNT_EMAIL);
	});

	it("returns structured NOT_FOUND for the root route", async () => {
		const response = await dispatch("/");
		const body = await response.json<{
			error: string;
			message: string;
		}>();

		expect(response.status).toBe(404);
		expect(body).toEqual({
			error: "NOT_FOUND",
			message: "Endpoint tidak ditemui.",
		});
	});

	it("returns structured NOT_FOUND for an unknown route", async () => {
		const response = await dispatch("/api/tidak-wujud");
		const body = await response.json<{
			error: string;
			message: string;
		}>();

		expect(response.status).toBe(404);
		expect(body).toEqual({
			error: "NOT_FOUND",
			message: "Endpoint tidak ditemui.",
		});
	});

	it("requires authentication for GET /api/me", async () => {
		const response = await dispatch("/api/me");
		const body = await response.json<{
			success: boolean;
			error: string;
			message: string;
		}>();

		expect(response.status).toBe(401);
		expect(body).toEqual({
			success: false,
			error: "AUTH_REQUIRED",
			message: "Log masuk diperlukan.",
		});
	});

	it("requires authentication for GET /api/items", async () => {
		const response = await dispatch("/api/items");
		const body = await response.json<{
			success: boolean;
			error: string;
			message: string;
		}>();

		expect(response.status).toBe(401);
		expect(body).toEqual({
			success: false,
			error: "AUTH_REQUIRED",
			message: "Log masuk diperlukan.",
		});
	});

	it("rejects malformed, tampered and expired session tokens without network calls", async () => {
		const fetchMock = vi.spyOn(globalThis, "fetch");
		const expired = await mintSessionToken(TEST_USER_EMAIL, { exp: Math.floor(Date.now() / 1000) - 10 });
		const wrongSecret = await mintSessionToken(TEST_USER_EMAIL, {}, "another-secret-that-is-long-enough-000");
		const wrongIssuer = await mintSessionToken(TEST_USER_EMAIL, { iss: "someone-else" });
		const [h, p, sig] = TEST_SESSION_TOKEN.split(".");
		const tampered = `${h}.${btoa(JSON.stringify({ iss: "ituestor-api", sub: "attacker@example.com", exp: 9999999999 })).replace(/=+$/g, "")}.${sig}`;

		for (const token of ["invalid-test-token", expired, wrongSecret, wrongIssuer, tampered, `${h}.${p}`]) {
			const response = await dispatch("/api/me", "GET", bearerHeaders(token));
			const body = await response.json<{ error: string; message: string }>();
			expect(response.status).toBe(401);
			expect(body.error).toBe("INVALID_TOKEN");
			expect(body.message).toBe("Sesi tidak sah atau telah tamat.");
		}
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("returns AUTH_CONFIG_ERROR when SESSION_SECRET is missing or too short", async () => {
		const response = await dispatch("/api/me", "GET", bearerHeaders(), undefined, { SESSION_SECRET: "short" });
		const body = await response.json<{ error: string }>();
		expect(response.status).toBe(500);
		expect(body.error).toBe("AUTH_CONFIG_ERROR");
	});

	it("exchanges a valid Google ID token for an eSTOR session token", async () => {
		mockGoogleJwks();
		const credential = await mintGoogleIdToken();

		const response = await dispatch(
			"/auth/google",
			"POST",
			{ "Content-Type": "application/json", Origin: PRODUCTION_ORIGIN },
			JSON.stringify({ credential }),
		);
		const body = await response.json<{
			success: boolean;
			token: string;
			expiresAt: string;
			user: Record<string, string>;
		}>();

		expect(response.status).toBe(200);
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PRODUCTION_ORIGIN);
		expect(body.success).toBe(true);
		expect(body.user).toEqual({
			email: "pegawai@example.com",
			nama: "Pegawai Stor",
			picture: "https://lh3.googleusercontent.com/a/test",
		});
		expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.now() + 11 * 3600 * 1000);
		expect(body.token).not.toBe(credential);

		vi.restoreAllMocks();
		mockAuthenticatedFetch({ user: null });
		const me = await dispatch("/api/me", "GET", bearerHeaders(body.token));
		const meBody = await me.json<{ user: Record<string, string> }>();
		expect(me.status).toBe(202);
		expect(meBody.user.email).toBe("pegawai@example.com");
		expect(meBody.user.nama).toBe("Pegawai Stor");
	});

	it.each([
		["wrong audience", { aud: "other-client.apps.googleusercontent.com" }, 401, "INVALID_TOKEN"],
		["wrong issuer", { iss: "https://evil.example.com" }, 401, "INVALID_TOKEN"],
		["expired token", { exp: Math.floor(Date.now() / 1000) - 3600 }, 401, "INVALID_TOKEN"],
		["unverified email", { email_verified: false }, 403, "EMAIL_REQUIRED"],
		["missing email", { email: "" }, 403, "EMAIL_REQUIRED"],
	])("rejects a Google ID token with %s", async (_label, overrides, status, code) => {
		mockGoogleJwks();
		const credential = await mintGoogleIdToken(overrides);
		const response = await dispatch(
			"/auth/google",
			"POST",
			{ "Content-Type": "application/json" },
			JSON.stringify({ credential }),
		);
		const body = await response.json<{ error: string; token?: string }>();
		expect(response.status).toBe(status);
		expect(body.error).toBe(code);
		expect(body.token).toBeUndefined();
	});

	it("rejects a Google ID token signed by an unknown key", async () => {
		mockGoogleJwks();
		const credential = await mintGoogleIdToken({}, "unknown-kid");
		const response = await dispatch(
			"/auth/google",
			"POST",
			{ "Content-Type": "application/json" },
			JSON.stringify({ credential }),
		);
		expect(response.status).toBe(401);
		expect((await response.json<{ error: string }>()).error).toBe("INVALID_TOKEN");
	});

	it("rejects a forged Google ID token signature", async () => {
		mockGoogleJwks();
		const valid = await mintGoogleIdToken();
		const [h, , sig] = valid.split(".");
		const forgedPayload = btoa(JSON.stringify({
			iss: "https://accounts.google.com",
			aud: TEST_GOOGLE_CLIENT_ID,
			email: "itumelaka@gmail.com",
			email_verified: true,
			exp: Math.floor(Date.now() / 1000) + 3600,
		})).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
		const response = await dispatch(
			"/auth/google",
			"POST",
			{ "Content-Type": "application/json" },
			JSON.stringify({ credential: `${h}.${forgedPayload}.${sig}` }),
		);
		expect(response.status).toBe(401);
	});

	it("requires a credential when signing in with Google", async () => {
		const response = await dispatch(
			"/auth/google",
			"POST",
			{ "Content-Type": "application/json" },
			JSON.stringify({}),
		);
		expect(response.status).toBe(400);
		expect((await response.json<{ error: string }>()).error).toBe("VALIDATION_ERROR");
	});

	it("allows an authorized active user to access GET /api/me", async () => {
		const fetchMock = mockAuthenticatedFetch();

		const response = await dispatch("/api/me", "GET", bearerHeaders());
		const body = await response.json<{
			success: boolean;
			user: Record<string, string>;
		}>();

		expect(response.status).toBe(200);
		expect(body).toEqual({
			success: true,
			access: "active",
			user: {
				userId: "USR-0001",
				nama: "ITU Melaka",
				email: TEST_USER_EMAIL,
				role: "SUPER_ADMIN",
				status: "AKTIF",
			},
		});
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("allows an authorized active user to access 130 inventory items", async () => {
		const fetchMock = mockAuthenticatedFetch();

		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const body = await response.json<{
			success: boolean;
			sheet: string;
			count: number;
			items: Array<Record<string, unknown>>;
		}>();

		expect(response.status).toBe(200);
		expect(body.success).toBe(true);
		expect(body.sheet).toBe("MASTER_ITEM");
		expect(body.count).toBe(130);
		expect(body.items).toHaveLength(130);
		expect(body.items[0]).toEqual({
			itemId: "AT-0001",
			kategori: "ALAT TULIS",
			namaItem: "Kertas A4 80gsm",
			namaItemAsal: "KERTAS A4 80GSM",
			unit: "RIM",
			kosSeunit: 1234.5,
			stokAwal: 12,
			stokMinimum: 2,
			status: "AKTIF",
			sumberTab: "ALAT TULIS",
			sumberBaris: 2,
			createdAt: "2026-07-29T09:00:00+08:00",
			updatedAt: "2026-07-29T09:00:00+08:00",
			jumlahMasuk: 0,
			jumlahKeluar: 0,
			stokSemasa: 12,
			nilaiStokSemasa: 14814,
			statusStok: "TERSEDIA",
		});
		expect(typeof body.items[0]?.kosSeunit).toBe("number");
		expect(typeof body.items[0]?.stokAwal).toBe("number");
		expect(typeof body.items[0]?.stokMinimum).toBe("number");
		expect(fetchMock).toHaveBeenCalledTimes(4);
	});

	it("uses STOK_AWAL as the current-stock baseline when there are no transactions", async () => {
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: inventoryRows(1) });
		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const body = await response.json<{ items: Array<Record<string, unknown>> }>();

		expect(response.status).toBe(200);
		expect(body.items[0]).toMatchObject({
			itemId: "AT-0001",
			stokAwal: 12,
			jumlahMasuk: 0,
			jumlahKeluar: 0,
			stokSemasa: 12,
			nilaiStokSemasa: 14814,
			statusStok: "TERSEDIA",
		});
		const sheetsWrites = fetchMock.mock.calls.filter(([input, init]) =>
			String(input).includes("sheets.googleapis.com") && init?.method === "POST"
		);
		expect(sheetsWrites).toHaveLength(0);
	});

	it("aggregates all six supported SAH transaction types using dynamic headers", async () => {
		const shuffledHeaders = [
			"STATUS", "KUANTITI", "ITEM_ID", "JENIS", "TRANSACTION_ID",
			"TIMESTAMP", "KOS_SEUNIT", "JUMLAH_NILAI", "TUJUAN", "CATATAN",
			"PIHAK_TERLIBAT", "BAHAGIAN", "CREATED_BY_NAME", "CREATED_BY_EMAIL",
		];
		const effects = [
			["MASUK", 1.25],
			["PELARASAN_TAMBAH", 2.5],
			["PULANGAN", 3.75],
			["KELUAR", 0.5],
			["PELARASAN_TOLAK", 1],
			["ROSAK_LUPUS", 2],
		] as const;
		const rows = effects.map(([JENIS, KUANTITI]) => {
			const standardRow = transactionRow({ JENIS, KUANTITI });
			return shuffledHeaders.map((header) =>
				standardRow[TRANSACTION_HEADERS.indexOf(header)] ?? ""
			);
		});
		mockAuthenticatedFetch({
			inventoryRows: inventoryRows(1),
			transactionRows: rows,
			transactionHeaders: shuffledHeaders,
		});

		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const item = (await response.json<{
			items: Array<Record<string, unknown>>;
		}>()).items[0];
		expect(response.status).toBe(200);
		expect(item).toMatchObject({
			jumlahMasuk: 7.5,
			jumlahKeluar: 3.5,
			stokSemasa: 16,
			nilaiStokSemasa: 19752,
			statusStok: "TERSEDIA",
		});
	});

	it("counts only valid SAH movements for known items", async () => {
		const rows = [
			transactionRow({ JENIS: "MASUK", KUANTITI: 2, STATUS: "SAH" }),
			transactionRow({ JENIS: "KELUAR", KUANTITI: 1, STATUS: "SAH" }),
			transactionRow({ JENIS: "MASUK", KUANTITI: 100, STATUS: "DRAF" }),
			transactionRow({ JENIS: "KELUAR", KUANTITI: 100, STATUS: "DIBATALKAN" }),
			transactionRow({ JENIS: "TIDAK_DIKENALI", KUANTITI: 100, STATUS: "SAH" }),
			transactionRow({ JENIS: "MASUK", KUANTITI: "bukan-nombor", STATUS: "SAH" }),
			transactionRow({ JENIS: "MASUK", KUANTITI: "Infinity", STATUS: "SAH" }),
			transactionRow({ JENIS: "MASUK", KUANTITI: -4, STATUS: "SAH" }),
			transactionRow({ ITEM_ID: "", JENIS: "MASUK", KUANTITI: 100, STATUS: "SAH" }),
			transactionRow({ ITEM_ID: "AT-9999", JENIS: "MASUK", KUANTITI: 100, STATUS: "SAH" }),
		];
		mockAuthenticatedFetch({ inventoryRows: inventoryRows(1), transactionRows: rows });

		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const item = (await response.json<{
			items: Array<Record<string, unknown>>;
		}>()).items[0];
		expect(response.status).toBe(200);
		expect(item).toMatchObject({
			jumlahMasuk: 2,
			jumlahKeluar: 1,
			stokSemasa: 13,
		});
	});

	it("supports decimal quantities without display noise and rounds money to two decimals", async () => {
		const items = inventoryRows(1);
		items[0]![5] = "0.11";
		items[0]![6] = "0";
		items[0]![7] = "0";
		mockAuthenticatedFetch({
			inventoryRows: items,
			transactionRows: [
				transactionRow({ KUANTITI: 0.1 }),
				transactionRow({ KUANTITI: 0.2 }),
			],
		});

		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const item = (await response.json<{
			items: Array<Record<string, unknown>>;
		}>()).items[0];
		expect(item).toMatchObject({
			jumlahMasuk: 0.3,
			jumlahKeluar: 0,
			stokSemasa: 0.3,
			nilaiStokSemasa: 0.03,
			statusStok: "TERSEDIA",
		});
	});

	it("derives HABIS, RENDAH and TERSEDIA while preserving negative stock", async () => {
		const items = inventoryRows(3);
		items[0]![5] = "2";
		items[0]![6] = "1";
		items[0]![7] = "0";
		items[1]![5] = "3";
		items[1]![6] = "1";
		items[1]![7] = "2";
		items[2]![5] = "4";
		items[2]![6] = "1";
		items[2]![7] = "0";
		mockAuthenticatedFetch({
			inventoryRows: items,
			transactionRows: [
				transactionRow({ ITEM_ID: "AT-0001", JENIS: "KELUAR", KUANTITI: 2.5 }),
			],
		});

		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const body = await response.json<{
			items: Array<Record<string, unknown>>;
		}>();
		expect(body.items[0]).toMatchObject({
			stokSemasa: -1.5,
			nilaiStokSemasa: -3,
			statusStok: "HABIS",
		});
		expect(body.items[1]).toMatchObject({ stokSemasa: 1, statusStok: "RENDAH" });
		expect(body.items[2]).toMatchObject({ stokSemasa: 1, statusStok: "TERSEDIA" });
		const dashboardFixtureTotal = body.items.reduce(
			(sum, item) => sum + Number(item.nilaiStokSemasa),
			0,
		);
		expect(dashboardFixtureTotal).toBe(4);
		expect(body.items.filter((item) => item.statusStok === "RENDAH")).toHaveLength(1);
		expect(body.items.filter((item) => item.statusStok === "HABIS")).toHaveLength(1);
	});

	it("returns a controlled error when TRANSACTIONS cannot be read", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		mockAuthenticatedFetch({ failTransactionRead: true });
		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const body = await response.json<{ error: string; message: string }>();

		expect(response.status).toBe(500);
		expect(body).toEqual({
			success: false,
			error: "GOOGLE_SHEETS_ERROR",
			message: "Data aplikasi tidak dapat dibaca.",
		});
		expect(JSON.stringify(body)).not.toContain(TEST_GOOGLE_ACCESS_TOKEN);
	});

	it("rejects an inactive registered user", async () => {
		mockAuthenticatedFetch({
			user: activeUser({ status: "TIDAK_AKTIF" }),
		});

		const response = await dispatch("/api/me", "GET", bearerHeaders());
		const body = await response.json<{ error: string }>();

		expect(response.status).toBe(403);
		expect(body.error).toBe("USER_INACTIVE");
	});

	it("creates and safely replays a pending access request for an unregistered Google user", async () => {
		const fetchMock = mockAuthenticatedFetch({ user: null });
		const pegawaiToken = await mintSessionToken("pegawai@example.com");

		const first = await dispatch("/api/me", "GET", bearerHeaders(pegawaiToken));
		const firstBody = await first.json<{
			success: boolean;
			access: string;
			created: boolean;
			user: Record<string, string>;
		}>();
		expect(first.status).toBe(202);
		expect(firstBody).toMatchObject({
			success: true,
			access: "pending",
			created: true,
			user: {
				nama: "Pengguna Google",
				email: "pegawai@example.com",
				role: "",
				status: "MENUNGGU",
			},
		});
		expect(firstBody.user.userId).toMatch(/^USR-[A-F0-9]{24}$/);

		const second = await dispatch("/api/me", "GET", bearerHeaders(pegawaiToken));
		const secondBody = await second.json<{ created: boolean; access: string }>();
		expect(second.status).toBe(202);
		expect(secondBody).toMatchObject({ created: false, access: "pending" });
		const userAppends = fetchMock.mock.calls.filter(([input]) =>
			decodeURIComponent(String(input)).includes("/values/USERS!A:Z:append")
		);
		const auditAppends = fetchMock.mock.calls.filter(([input]) =>
			decodeURIComponent(String(input)).includes("/values/AUDIT_LOG!A:Z:append")
		);
		expect(userAppends).toHaveLength(1);
		expect(auditAppends).toHaveLength(1);
	});

	it("blocks pending users from inventory until approval", async () => {
		mockAuthenticatedFetch({ user: activeUser({ role: "", status: "MENUNGGU" }) });
		const response = await dispatch("/api/items", "GET", bearerHeaders());
		expect(response.status).toBe(403);
		expect((await response.json<{ error: string }>()).error).toBe("USER_PENDING");
	});

	it("rejects a registered user with an invalid role", async () => {
		mockAuthenticatedFetch({
			user: activeUser({ role: "ROLE_UJIAN_TIDAK_SAH" }),
		});

		const response = await dispatch("/api/me", "GET", bearerHeaders());
		const body = await response.json<{ error: string }>();

		expect(response.status).toBe(403);
		expect(body.error).toBe("ROLE_NOT_ALLOWED");
	});

	it("allows only SUPER_ADMIN to list users and prioritizes pending requests", async () => {
		mockAuthenticatedFetch({ users: [
			activeUser(),
			activeUser({ userId: "USR-PENDING", nama: "Pemohon", email: "pemohon@example.com", role: "", status: "MENUNGGU" }),
		] });
		const response = await dispatch("/api/users", "GET", bearerHeaders());
		const body = await response.json<{ pending: number; users: Array<Record<string, string>> }>();
		expect(response.status).toBe(200);
		expect(body.pending).toBe(1);
		expect(body.users[0]).toMatchObject({ userId: "USR-PENDING", status: "MENUNGGU" });

		vi.restoreAllMocks();
		mockAuthenticatedFetch({ user: activeUser({ role: "ADMIN_STOR" }) });
		const denied = await dispatch("/api/users", "GET", bearerHeaders());
		expect(denied.status).toBe(403);
		expect((await denied.json<{ error: string }>()).error).toBe("ROLE_NOT_ALLOWED");
	});

	it("approves a pending user with a selected role and audit", async () => {
		const audits: string[][] = [];
		mockAuthenticatedFetch({
			users: [
				activeUser(),
				activeUser({ userId: "USR-PENDING", nama: "Pemohon", email: "pemohon@example.com", role: "", status: "MENUNGGU" }),
			],
			auditRows: audits,
		});
		const response = await dispatch(
			"/api/users/USR-PENDING/approve",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			JSON.stringify({ role: "PEMBANTU_STOR" }),
		);
		const body = await response.json<{
			user: Record<string, string>;
			notification: { sent: boolean; reason: string };
		}>();
		expect(response.status).toBe(200);
		expect(body.user).toMatchObject({ role: "PEMBANTU_STOR", status: "AKTIF" });
		expect(body.notification).toEqual({ sent: false, reason: "NOT_CONFIGURED" });
		expect(audits).toHaveLength(1);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("ACTION")]).toBe("APPROVE_ACCESS");
	});

	it("sends the approval email through the signed Apps Script webhook", async () => {
		mockAuthenticatedFetch({ users: [
			activeUser(),
			activeUser({ userId: "USR-PENDING", nama: "Pemohon", email: "pemohon@example.com", role: "", status: "MENUNGGU" }),
		] });
		const response = await dispatch(
			"/api/users/USR-PENDING/approve",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			JSON.stringify({ role: "VIEWER" }),
			{
				EMAIL_WEBHOOK_URL: "https://script.google.com/macros/s/test-deployment/exec",
				EMAIL_WEBHOOK_SECRET: "test-webhook-secret-with-sufficient-entropy",
				APP_URL: "https://itumelaka.github.io/ituestor/",
			},
		);
		expect(response.status).toBe(200);
		expect((await response.json<{ notification: { sent: boolean } }>()).notification.sent).toBe(true);
		const webhookCall = vi.mocked(fetch).mock.calls.find(([input]) =>
			String(input) === "https://script.google.com/macros/s/test-deployment/exec");
		expect(webhookCall).toBeDefined();
		const webhookBody = JSON.parse(String(webhookCall?.[1]?.body));
		expect(webhookBody).toMatchObject({
			version: "1",
			to: "pemohon@example.com",
			name: "Pemohon",
			role: "VIEWER",
			appUrl: "https://itumelaka.github.io/ituestor/",
		});
		expect(webhookBody.nonce).toMatch(/^[0-9a-f-]{36}$/);
		expect(webhookBody.signature).toMatch(/^[A-Za-z0-9_-]{43}$/);
	});

	it("does not resend an approval notification already recorded in the audit log", async () => {
		const audits: string[][] = [];
		mockAuthenticatedFetch({ users: [
			activeUser(),
			activeUser({ userId: "USR-PENDING", nama: "Pemohon", email: "pemohon@example.com", role: "", status: "MENUNGGU" }),
		], auditRows: audits });
		const environment = {
			EMAIL_WEBHOOK_URL: "https://script.google.com/macros/s/test-deployment/exec",
			EMAIL_WEBHOOK_SECRET: "test-webhook-secret-with-sufficient-entropy",
		};
		const first = await dispatch(
			"/api/users/USR-PENDING/approve",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			JSON.stringify({ role: "VIEWER" }),
			environment,
		);
		expect((await first.json<{ notification: { sent: boolean } }>()).notification.sent).toBe(true);
		expect(audits.filter((row) => row[AUDIT_HEADERS.indexOf("ACTION")] === "SEND_ACCESS_APPROVED_EMAIL")).toHaveLength(1);

		const replay = await dispatch(
			"/api/users/USR-PENDING/approve",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			JSON.stringify({ role: "VIEWER" }),
			environment,
		);
		const replayBody = await replay.json<{ replayed: boolean; notification: { sent: boolean; reason: string } }>();
		expect(replayBody.replayed).toBe(true);
		expect(replayBody.notification).toEqual({ sent: false, reason: "ALREADY_SENT" });
		expect(audits.filter((row) => row[AUDIT_HEADERS.indexOf("ACTION")] === "SEND_ACCESS_APPROVED_EMAIL")).toHaveLength(1);
	});

	it("rejects a pending access request without assigning a role", async () => {
		mockAuthenticatedFetch({ users: [
			activeUser(),
			activeUser({ userId: "USR-PENDING", nama: "Pemohon", email: "pemohon@example.com", role: "", status: "MENUNGGU" }),
		] });
		const response = await dispatch(
			"/api/users/USR-PENDING/reject",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			"{}",
		);
		expect(response.status).toBe(200);
		expect((await response.json<{ user: Record<string, string> }>()).user).toMatchObject({
			role: "",
			status: "DITOLAK",
		});
	});

	it("validates access approval roles", async () => {
		mockAuthenticatedFetch({ users: [
			activeUser(),
			activeUser({ userId: "USR-PENDING", email: "pemohon@example.com", role: "", status: "MENUNGGU" }),
		] });
		const response = await dispatch(
			"/api/users/USR-PENDING/approve",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			JSON.stringify({ role: "OWNER" }),
		);
		expect(response.status).toBe(400);
		expect((await response.json<{ error: string }>()).error).toBe("VALIDATION_ERROR");
	});

	it("returns a safe structured error when Google OAuth fails", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const fetchMock = mockAuthenticatedFetch({ googleAuthFailure: true });

		const response = await dispatch("/api/items", "GET", bearerHeaders());
		const body = await response.json<{
			success: boolean;
			error: string;
			message: string;
		}>();
		const serializedBody = JSON.stringify(body);

		expect(response.status).toBe(500);
		expect(body).toEqual({
			success: false,
			error: "GOOGLE_AUTH_ERROR",
			message: "Perkhidmatan data tidak dapat disahkan.",
		});
		expect(serializedBody).not.toContain(TEST_PRIVATE_KEY_ID);
		expect(serializedBody).not.toContain(TEST_SERVICE_ACCOUNT_EMAIL);
		expect(serializedBody).not.toContain(testPrivateKey);
		expect(serializedBody).not.toContain(TEST_SESSION_TOKEN);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("returns structured NOT_FOUND for an unsupported HTTP method", async () => {
		const response = await dispatch("/api/items", "PATCH");
		const body = await response.json<{
			error: string;
			message: string;
		}>();

		expect(response.status).toBe(404);
		expect(body).toEqual({
			error: "NOT_FOUND",
			message: "Endpoint tidak ditemui.",
		});
	});

	it("requires authentication for POST /api/items", async () => {
		const response = await dispatch(
			"/api/items",
			"POST",
			{
				"Content-Type": "application/json",
				"Idempotency-Key": VALID_IDEMPOTENCY_KEY,
			},
			createItemBody(),
		);
		expect(response.status).toBe(401);
		expect((await response.json<{ error: string }>()).error).toBe("AUTH_REQUIRED");
	});

	it("allows item creation only for SUPER_ADMIN and ADMIN_STOR", async () => {
		for (const role of ["SUPER_ADMIN", "ADMIN_STOR"]) {
			mockAuthenticatedFetch({ user: activeUser({ role }) });
			const response = await dispatch(
				"/api/items",
				"POST",
				incomingHeaders(crypto.randomUUID()),
				createItemBody({ namaItem: `Item ${role}` }),
			);
			expect(response.status).toBe(201);
			vi.restoreAllMocks();
		}

		for (const role of ["PEMBANTU_STOR", "VIEWER"]) {
			mockAuthenticatedFetch({ user: activeUser({ role }) });
			const response = await dispatch(
				"/api/items",
				"POST",
				incomingHeaders(crypto.randomUUID()),
				createItemBody(),
			);
			expect(response.status).toBe(403);
			expect((await response.json<{ error: string }>()).error).toBe("ROLE_NOT_ALLOWED");
			vi.restoreAllMocks();
		}
	});

	it("creates a protected item row and audit using dynamic headers", async () => {
		const shuffledHeaders = [
			"STATUS", "ITEM_ID", "NAMA_ITEM", "KATEGORI", "UNIT", "KOS_SEUNIT",
			"STOK_MINIMUM", "STOK_AWAL", "NAMA_ITEM_ASAL", "CREATED_AT",
			"SUMBER_TAB", "UPDATED_AT", "SUMBER_BARIS",
		];
		const audits: string[][] = [];
		const fetchMock = mockAuthenticatedFetch({
			auditRows: audits,
			itemHeaders: shuffledHeaders,
		});
		const response = await dispatch(
			"/api/items",
			"POST",
			incomingHeaders(),
			createItemBody({
				itemId: "ATTACKER-9999",
				status: "DIARKIBKAN",
				stokAwal: 999,
				sumberTab: "ALAT TULIS",
				sumberBaris: 88,
				createdAt: "1900-01-01",
				updatedAt: "1900-01-01",
				userEmail: "attacker@example.invalid",
			}),
		);
		const body = await response.json<{
			success: boolean;
			replayed: boolean;
			item: Record<string, unknown>;
		}>();

		expect(response.status).toBe(201);
		expect(body.success).toBe(true);
		expect(body.replayed).toBe(false);
		expect(body.item).toMatchObject({
			itemId: "BK-0001",
			kategori: "BAHAN KIMIA",
			namaItem: "Pencuci Makmal",
			unit: "BOTOL",
			kosSeunit: 12.5,
			stokAwal: 0,
			stokMinimum: 3,
			status: "AKTIF",
		});
		expect(String(body.item.createdAt)).toMatch(
			/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/,
		);
		expect(body.item.updatedAt).toBe(body.item.createdAt);

		const itemAppend = fetchMock.mock.calls.find(([input]) =>
			decodeURIComponent(String(input)).includes("MASTER_ITEM!A:Z:append")
		);
		const itemValues = (JSON.parse(String(itemAppend?.[1]?.body)) as {
			values: Array<Array<string | number>>;
		}).values[0] ?? [];
		const storedItem = Object.fromEntries(
			shuffledHeaders.map((header, index) => [header, itemValues[index]]),
		);
		expect(storedItem).toMatchObject({
			ITEM_ID: "BK-0001",
			KATEGORI: "BAHAN KIMIA",
			NAMA_ITEM: "Pencuci Makmal",
			NAMA_ITEM_ASAL: "Pencuci Makmal",
			UNIT: "BOTOL",
			KOS_SEUNIT: 12.5,
			STOK_AWAL: 0,
			STOK_MINIMUM: 3,
			STATUS: "AKTIF",
			SUMBER_TAB: "NEW_ITEM",
			SUMBER_BARIS: 0,
		});
		expect(storedItem.CREATED_AT).toBe(body.item.createdAt);
		expect(storedItem.UPDATED_AT).toBe(body.item.updatedAt);

		expect(audits).toHaveLength(1);
		const storedAudit = Object.fromEntries(
			AUDIT_HEADERS.map((header, index) => [header, audits[0]?.[index]]),
		);
		expect(storedAudit).toMatchObject({
			USER_EMAIL: TEST_USER_EMAIL,
			USER_NAME: "ITU Melaka",
			ACTION: "CREATE",
			MODULE: "ITEM",
			RECORD_ID: "BK-0001",
		});
		const after = JSON.parse(String(storedAudit.AFTER_JSON));
		expect(after).toMatchObject({
			itemId: "BK-0001",
			stokAwal: 0,
			status: "AKTIF",
		});
		expect(String(storedAudit.AFTER_JSON)).not.toContain(TEST_SESSION_TOKEN);
	});

	it.each([
		["ALAT TULIS", "AT-0131"],
		["BAHAN KIMIA", "BK-0001"],
		["HOUSE HOLD", "HH-0001"],
		["LAIN-LAIN", "LL-0001"],
	])("maps category %s to generated prefix", async (kategori, expectedId) => {
		mockAuthenticatedFetch();
		const response = await dispatch(
			"/api/items",
			"POST",
			incomingHeaders(),
			createItemBody({ kategori, namaItem: `Item ${kategori}` }),
		);
		expect(response.status).toBe(201);
		expect((await response.json<{ item: { itemId: string } }>()).item.itemId).toBe(expectedId);
	});

	it("chooses the next safe numeric sequence rather than row count", async () => {
		const rows = inventoryRows(2);
		rows.push([
			"BK-0016", "BAHAN KIMIA", "Item Lama", "ITEM LAMA", "BOTOL",
			"1", "0", "0", "AKTIF", "BAHAN KIMIA", "20",
			"2026-07-29T09:00:00+08:00", "2026-07-29T09:00:00+08:00",
		]);
		rows.push([
			"BK-0099", "BAHAN KIMIA", "Item Terkini", "ITEM TERKINI", "BOTOL",
			"1", "0", "0", "AKTIF", "BAHAN KIMIA", "21",
			"2026-07-29T09:00:00+08:00", "2026-07-29T09:00:00+08:00",
		]);
		rows.push([
			"BK-TIDAK-SAH", "BAHAN KIMIA", "Item Aneh", "ITEM ANEH", "BOTOL",
			"1", "0", "0", "AKTIF", "BAHAN KIMIA", "22",
			"2026-07-29T09:00:00+08:00", "2026-07-29T09:00:00+08:00",
		]);
		mockAuthenticatedFetch({ inventoryRows: rows });
		const response = await dispatch(
			"/api/items", "POST", incomingHeaders(), createItemBody(),
		);
		expect(response.status).toBe(201);
		expect((await response.json<{ item: { itemId: string } }>()).item.itemId)
			.toBe("BK-0100");
	});

	it.each([
		["invalid JSON", "{", "INVALID_JSON"],
		["invalid category", createItemBody({ kategori: "MAKANAN" }), "VALIDATION_ERROR"],
		["blank name", createItemBody({ namaItem: "   " }), "VALIDATION_ERROR"],
		["excessive name", createItemBody({ namaItem: "A".repeat(161) }), "VALIDATION_ERROR"],
		["blank unit", createItemBody({ unit: "  " }), "VALIDATION_ERROR"],
		["excessive unit", createItemBody({ unit: "U".repeat(41) }), "VALIDATION_ERROR"],
		["negative cost", createItemBody({ kosSeunit: -1 }), "VALIDATION_ERROR"],
		["mixed-format cost", createItemBody({ kosSeunit: "RM 12.50" }), "VALIDATION_ERROR"],
		["excess cost decimals", createItemBody({ kosSeunit: 1.234 }), "VALIDATION_ERROR"],
		["negative minimum", createItemBody({ stokMinimum: -1 }), "VALIDATION_ERROR"],
		["mixed-format minimum", createItemBody({ stokMinimum: "1 unit" }), "VALIDATION_ERROR"],
	])("rejects create-item %s", async (_label, requestBody, expectedError) => {
		mockAuthenticatedFetch();
		const response = await dispatch(
			"/api/items", "POST", incomingHeaders(), requestBody,
		);
		expect(response.status).toBe(400);
		expect((await response.json<{ error: string }>()).error).toBe(expectedError);
	});

	it("requires a valid create-item Idempotency-Key", async () => {
		mockAuthenticatedFetch();
		const missing = await dispatch(
			"/api/items",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			createItemBody(),
		);
		expect(missing.status).toBe(400);
		expect((await missing.json<{ error: string }>()).error)
			.toBe("INVALID_IDEMPOTENCY_KEY");
		vi.restoreAllMocks();

		mockAuthenticatedFetch();
		const malformed = await dispatch(
			"/api/items", "POST", incomingHeaders("not-a-uuid"), createItemBody(),
		);
		expect(malformed.status).toBe(400);
		expect((await malformed.json<{ error: string }>()).error)
			.toBe("INVALID_IDEMPOTENCY_KEY");
	});

	it("rejects a normalized duplicate and returns its safe summary", async () => {
		const rows = inventoryRows();
		mockAuthenticatedFetch({ inventoryRows: rows });
		const response = await dispatch(
			"/api/items",
			"POST",
			incomingHeaders(),
			createItemBody({
				kategori: "  alat   tulis ",
				namaItem: "  KERTAS   a4 80GSM ",
				unit: " rim ",
			}),
		);
		const body = await response.json<{
			error: string;
			existingItem: Record<string, unknown>;
		}>();
		expect(response.status).toBe(409);
		expect(body.error).toBe("ITEM_ALREADY_EXISTS");
		expect(body.existingItem).toMatchObject({
			itemId: "AT-0001",
			kategori: "ALAT TULIS",
			unit: "RIM",
		});
		expect(rows).toHaveLength(130);
	});

	it("allows the same normalized name in a materially different unit", async () => {
		mockAuthenticatedFetch();
		const response = await dispatch(
			"/api/items",
			"POST",
			incomingHeaders(),
			createItemBody({
				kategori: "ALAT TULIS",
				namaItem: "Kertas A4 80gsm",
				unit: "KOTAK",
			}),
		);
		expect(response.status).toBe(201);
		expect((await response.json<{ item: { itemId: string } }>()).item.itemId)
			.toBe("AT-0131");
	});

	it("replays create-item idempotently without duplicate item or audit", async () => {
		const rows = inventoryRows();
		const audits: string[][] = [];
		mockAuthenticatedFetch({ inventoryRows: rows, auditRows: audits });
		const first = await dispatch(
			"/api/items", "POST", incomingHeaders(), createItemBody(),
		);
		const second = await dispatch(
			"/api/items", "POST", incomingHeaders(), createItemBody(),
		);
		expect(first.status).toBe(201);
		expect(second.status).toBe(200);
		expect((await second.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(rows).toHaveLength(131);
		expect(audits).toHaveLength(1);
	});

	it("rejects create-item idempotency key reuse with different payload", async () => {
		const rows = inventoryRows();
		const audits: string[][] = [];
		mockAuthenticatedFetch({ inventoryRows: rows, auditRows: audits });
		await dispatch("/api/items", "POST", incomingHeaders(), createItemBody());
		const conflict = await dispatch(
			"/api/items",
			"POST",
			incomingHeaders(),
			createItemBody({ kosSeunit: 13 }),
		);
		expect(conflict.status).toBe(409);
		expect((await conflict.json<{ error: string }>()).error)
			.toBe("IDEMPOTENCY_CONFLICT");
		expect(rows).toHaveLength(131);
		expect(audits).toHaveLength(1);
	});

	it("recovers an item append failure from the audit reservation", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const rows = inventoryRows();
		const audits: string[][] = [];
		mockAuthenticatedFetch({
			inventoryRows: rows,
			auditRows: audits,
			failItemAppendOnce: true,
		});
		const first = await dispatch(
			"/api/items", "POST", incomingHeaders(), createItemBody(),
		);
		expect(first.status).toBe(500);
		expect((await first.json<{ error: string }>()).error).toBe("WRITE_FAILED");
		expect(rows).toHaveLength(130);
		expect(audits).toHaveLength(1);

		const retry = await dispatch(
			"/api/items", "POST", incomingHeaders(), createItemBody(),
		);
		expect(retry.status).toBe(200);
		expect((await retry.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(rows).toHaveLength(131);
		expect(audits).toHaveLength(1);
	});

	it("retries an audit failure without creating a duplicate item", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const rows = inventoryRows();
		const audits: string[][] = [];
		mockAuthenticatedFetch({
			inventoryRows: rows,
			auditRows: audits,
			failAuditAppendOnce: true,
		});
		const first = await dispatch(
			"/api/items", "POST", incomingHeaders(), createItemBody(),
		);
		expect(first.status).toBe(500);
		expect(rows).toHaveLength(130);
		expect(audits).toHaveLength(0);

		const retry = await dispatch(
			"/api/items", "POST", incomingHeaders(), createItemBody(),
		);
		expect(retry.status).toBe(201);
		expect(rows).toHaveLength(131);
		expect(audits).toHaveLength(1);
	});

	it.each(["SUPER_ADMIN", "ADMIN_STOR"])("allows %s to update item metadata", async (role) => {
		const rows = inventoryRows();
		const audits: string[][] = [];
		const fetchMock = mockAuthenticatedFetch({ user: activeUser({ role }), inventoryRows: rows, auditRows: audits });
		const response = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), JSON.stringify({
			namaItem: "  Kertas A4 Premium  ", unit: " pek ", kosSeunit: 22.5, stokMinimum: 4,
			itemId: "PALSU", kategori: "LAIN-LAIN", stokAwal: 999, status: "TIDAK_AKTIF",
		}));
		const body = await response.json<{ success: boolean; item: Record<string, unknown> }>();
		expect(response.status).toBe(200);
		expect(body.item).toMatchObject({ itemId: "AT-0001", kategori: "ALAT TULIS", namaItem: "Kertas A4 Premium", unit: "PEK", kosSeunit: 22.5, stokAwal: 12, stokMinimum: 4, status: "AKTIF" });
		expect(body.item.updatedAt).not.toBe("2026-07-29T09:00:00+08:00");
		const updateCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/values:batchUpdate"));
		const updateBody = JSON.parse(String(updateCall?.[1]?.body)) as { data: Array<{ range: string }> };
		expect(updateBody.data.map((entry) => entry.range).sort()).toEqual(["MASTER_ITEM!C2", "MASTER_ITEM!E2", "MASTER_ITEM!F2", "MASTER_ITEM!H2", "MASTER_ITEM!M2"].sort());
		expect(rows[0]?.[ITEM_HEADERS.indexOf("NAMA_ITEM_ASAL")]).toBe("KERTAS A4 80GSM");
		expect(rows[0]?.[ITEM_HEADERS.indexOf("STOK_AWAL")]).toBe("12");
		expect(rows[0]?.[ITEM_HEADERS.indexOf("STATUS")]).toBe("AKTIF");
		expect(audits).toHaveLength(1);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("ACTION")]).toBe("UPDATE");
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("MODULE")]).toBe("ITEM");
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("RECORD_ID")]).toBe("AT-0001");
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("BEFORE_JSON")]).not.toContain(TEST_SESSION_TOKEN);
	});

	it.each(["PEMBANTU_STOR", "VIEWER"])("rejects %s metadata and lifecycle management", async (role) => {
		mockAuthenticatedFetch({ user: activeUser({ role }) });
		const edit = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), JSON.stringify({ namaItem: "Nama Baru" }));
		expect(edit.status).toBe(403);
		expect((await edit.json<{ error: string }>()).error).toBe("ROLE_NOT_ALLOWED");
		const lifecycle = await dispatch("/api/items/AT-0001/status", "POST", cancellationHeaders(), JSON.stringify({ status: "TIDAK_AKTIF", sebab: "Tidak digunakan" }));
		expect(lifecycle.status).toBe(403);
		expect((await lifecycle.json<{ error: string }>()).error).toBe("ROLE_NOT_ALLOWED");
	});

	it("updates only a partial metadata field and preserves every other cell", async () => {
		const rows = inventoryRows(1);
		const before = rows[0]?.slice() ?? [];
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: rows });
		const response = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), JSON.stringify({ stokMinimum: 7 }));
		expect(response.status).toBe(200);
		ITEM_HEADERS.forEach((header, index) => {
			if (!["STOK_MINIMUM", "UPDATED_AT"].includes(header)) expect(rows[0]?.[index]).toBe(before[index]);
		});
		const updateCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/values:batchUpdate"));
		const updateBody = JSON.parse(String(updateCall?.[1]?.body)) as { data: Array<{ range: string }> };
		expect(updateBody.data.map((entry) => entry.range).sort()).toEqual(["MASTER_ITEM!H2", "MASTER_ITEM!M2"]);
	});

	it("maps metadata update cells from dynamic MASTER_ITEM headers", async () => {
		const shuffledHeaders = [
			"STATUS", "ITEM_ID", "UPDATED_AT", "UNIT", "NAMA_ITEM", "KATEGORI",
			"STOK_MINIMUM", "KOS_SEUNIT", "STOK_AWAL", "NAMA_ITEM_ASAL", "SUMBER_TAB",
			"SUMBER_BARIS", "CREATED_AT",
		];
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: inventoryRows(1), itemHeaders: shuffledHeaders });
		const response = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), JSON.stringify({ unit: "PAKET" }));
		expect(response.status).toBe(200);
		const updateCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/values:batchUpdate"));
		const updateBody = JSON.parse(String(updateCall?.[1]?.body)) as { data: Array<{ range: string }> };
		expect(updateBody.data.map((entry) => entry.range).sort()).toEqual(["MASTER_ITEM!C2", "MASTER_ITEM!D2"]);
	});

	it.each([
		["invalid JSON", "{", "INVALID_JSON"],
		["no editable fields", JSON.stringify({ status: "AKTIF", stokAwal: 5 }), "VALIDATION_ERROR"],
		["blank name", JSON.stringify({ namaItem: "  " }), "VALIDATION_ERROR"],
		["invalid unit", JSON.stringify({ unit: "  " }), "VALIDATION_ERROR"],
		["negative cost", JSON.stringify({ kosSeunit: -1 }), "VALIDATION_ERROR"],
		["excess cost decimals", JSON.stringify({ kosSeunit: 1.234 }), "VALIDATION_ERROR"],
		["negative minimum", JSON.stringify({ stokMinimum: -1 }), "VALIDATION_ERROR"],
	])("rejects metadata update with %s", async (_label, requestBody, expectedError) => {
		mockAuthenticatedFetch();
		const response = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), requestBody);
		expect(response.status).toBe(400);
		expect((await response.json<{ error: string }>()).error).toBe(expectedError);
	});

	it("rejects missing and duplicate-normalized item metadata", async () => {
		const rows = inventoryRows(2);
		rows[1]![ITEM_HEADERS.indexOf("KATEGORI")] = "ALAT TULIS";
		rows[1]![ITEM_HEADERS.indexOf("NAMA_ITEM")] = "Pensel 2B";
		rows[1]![ITEM_HEADERS.indexOf("UNIT")] = "KOTAK";
		mockAuthenticatedFetch({ inventoryRows: rows });
		const missing = await dispatch("/api/items/TIADA", "PATCH", cancellationHeaders(), JSON.stringify({ namaItem: "Baru" }));
		expect(missing.status).toBe(404);
		const duplicate = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), JSON.stringify({ namaItem: " pensel   2b ", unit: " kotak " }));
		expect(duplicate.status).toBe(409);
		expect((await duplicate.json<{ error: string }>()).error).toBe("ITEM_ALREADY_EXISTS");
	});

	it("recovers a missing UPDATE audit without a second item mutation", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const rows = inventoryRows(1);
		const audits: string[][] = [];
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: rows, auditRows: audits, failAuditAppendOnce: true });
		const first = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), JSON.stringify({ namaItem: "Nama Pulih" }));
		expect(first.status).toBe(500);
		expect(rows[0]?.[ITEM_HEADERS.indexOf("NAMA_ITEM")]).toBe("Nama Pulih");
		const retry = await dispatch("/api/items/AT-0001", "PATCH", cancellationHeaders(), JSON.stringify({ namaItem: "Nama Pulih" }));
		expect(retry.status).toBe(200);
		expect((await retry.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(audits).toHaveLength(1);
		expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/values:batchUpdate"))).toHaveLength(1);
	});

	it.each([
		["AKTIF", "TIDAK_AKTIF", "DEACTIVATE"],
		["TIDAK_AKTIF", "AKTIF", "REACTIVATE"],
	])("changes lifecycle %s to %s with audit %s", async (initial, target, action) => {
		const rows = inventoryRows(1);
		rows[0]![ITEM_HEADERS.indexOf("STATUS")] = initial;
		const before = rows[0]!.slice();
		const audits: string[][] = [];
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: rows, auditRows: audits });
		const response = await dispatch("/api/items/AT-0001/status", "POST", cancellationHeaders(), JSON.stringify({ status: target, sebab: "Perubahan operasi stor" }));
		expect(response.status).toBe(200);
		expect((await response.json<{ item: { status: string } }>()).item.status).toBe(target);
		ITEM_HEADERS.forEach((header, index) => {
			if (!["STATUS", "UPDATED_AT"].includes(header)) expect(rows[0]?.[index]).toBe(before[index]);
		});
		const updateCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/values:batchUpdate"));
		const updateBody = JSON.parse(String(updateCall?.[1]?.body)) as { data: Array<{ range: string }> };
		expect(updateBody.data.map((entry) => entry.range).sort()).toEqual(["MASTER_ITEM!I2", "MASTER_ITEM!M2"]);
		expect(audits).toHaveLength(1);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("ACTION")]).toBe(action);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("CATATAN")]).toBe("Perubahan operasi stor");
	});

	it("replays a same-status lifecycle request without physical mutation", async () => {
		const rows = inventoryRows(1);
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: rows });
		const response = await dispatch("/api/items/AT-0001/status", "POST", cancellationHeaders(), JSON.stringify({ status: "AKTIF", sebab: "Kekal untuk operasi" }));
		expect(response.status).toBe(200);
		expect((await response.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/values:batchUpdate"))).toBe(false);
		expect(rows).toHaveLength(1);
	});

	it("recovers a missing lifecycle audit without repeating the status update", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const rows = inventoryRows(1);
		const audits: string[][] = [];
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: rows, auditRows: audits, failAuditAppendOnce: true });
		const requestBody = JSON.stringify({ status: "TIDAK_AKTIF", sebab: "Tidak digunakan sementara" });
		const first = await dispatch("/api/items/AT-0001/status", "POST", cancellationHeaders(), requestBody);
		expect(first.status).toBe(500);
		expect(rows[0]?.[ITEM_HEADERS.indexOf("STATUS")]).toBe("TIDAK_AKTIF");
		const retry = await dispatch("/api/items/AT-0001/status", "POST", cancellationHeaders(), requestBody);
		expect(retry.status).toBe(200);
		expect((await retry.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(audits).toHaveLength(1);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("ACTION")]).toBe("DEACTIVATE");
		expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/values:batchUpdate"))).toHaveLength(1);
		expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
	});

	it.each([
		[JSON.stringify({ status: "DIARKIBKAN", sebab: "Arkib item ini" }), "VALIDATION_ERROR"],
		[JSON.stringify({ status: "TIDAK_AKTIF", sebab: "  " }), "VALIDATION_ERROR"],
		[JSON.stringify({ status: "TIDAK_AKTIF", sebab: "abc" }), "VALIDATION_ERROR"],
	])("rejects invalid lifecycle input", async (requestBody, expectedError) => {
		mockAuthenticatedFetch();
		const response = await dispatch("/api/items/AT-0001/status", "POST", cancellationHeaders(), requestBody);
		expect(response.status).toBe(400);
		expect((await response.json<{ error: string }>()).error).toBe(expectedError);
	});

	it("rejects lifecycle changes for archived items", async () => {
		const rows = inventoryRows(1);
		rows[0]![ITEM_HEADERS.indexOf("STATUS")] = "DIARKIBKAN";
		mockAuthenticatedFetch({ inventoryRows: rows });
		const response = await dispatch("/api/items/AT-0001/status", "POST", cancellationHeaders(), JSON.stringify({ status: "AKTIF", sebab: "Cuba aktif semula" }));
		expect(response.status).toBe(409);
		expect((await response.json<{ error: string }>()).error).toBe("ITEM_STATUS_CONFLICT");
	});

	it("requires authentication for POST /api/transactions/in", async () => {
		const response = await dispatch(
			"/api/transactions/in",
			"POST",
			{ "Content-Type": "application/json", "Idempotency-Key": VALID_IDEMPOTENCY_KEY },
			incomingBody(),
		);
		const body = await response.json<{ error: string }>();

		expect(response.status).toBe(401);
		expect(body.error).toBe("AUTH_REQUIRED");
	});

	it("allows every write role and rejects VIEWER", async () => {
		for (const role of ["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"]) {
			mockAuthenticatedFetch({ user: activeUser({ role }) });
			const response = await dispatch(
				"/api/transactions/in",
				"POST",
				incomingHeaders(crypto.randomUUID()),
				incomingBody(),
			);
			expect(response.status).toBe(201);
			vi.restoreAllMocks();
		}

		mockAuthenticatedFetch({ user: activeUser({ role: "VIEWER" }) });
		const viewerResponse = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			incomingBody(),
		);
		expect(viewerResponse.status).toBe(403);
		expect((await viewerResponse.json<{ error: string }>()).error).toBe("ROLE_NOT_ALLOWED");
	});

	it("creates a validated MASUK transaction and matching audit record", async () => {
		const transactions: string[][] = [];
		const audits: string[][] = [];
		const fetchMock = mockAuthenticatedFetch({ transactionRows: transactions, auditRows: audits });

		const response = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			incomingBody({
				createdBy: "Penyamar",
				createdByName: "Penyamar",
				createdByEmail: "attacker@example.invalid",
				status: "BATAL",
				jenis: "KELUAR",
				jumlahNilai: 999999,
			}),
		);
		const body = await response.json<{
			success: boolean;
			replayed: boolean;
			transaction: Record<string, unknown>;
		}>();

		expect(response.status).toBe(201);
		expect(body.success).toBe(true);
		expect(body.replayed).toBe(false);
		expect(body.transaction).toMatchObject({
			itemId: "AT-0001",
			jenis: "MASUK",
			kuantiti: 5,
			kosSeunit: 12.5,
			jumlahNilai: 62.5,
			pihakTerlibat: "",
			bahagian: "",
			tujuan: "",
			catatan: "Dokumen DO-001",
			createdByEmail: TEST_USER_EMAIL,
			createdByName: "ITU Melaka",
			status: "SAH",
		});
		expect(String(body.transaction.transactionId)).toMatch(/^TXN-[A-F0-9]{24}$/);
		expect(String(body.transaction.timestamp)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/);
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
		const storedTransaction = Object.fromEntries(
			TRANSACTION_HEADERS.map((header, index) => [header, transactions[0]?.[index]]),
		);
		expect(storedTransaction).toMatchObject({
			ITEM_ID: "AT-0001",
			JENIS: "MASUK",
			KUANTITI: 5,
			KOS_SEUNIT: 12.5,
			JUMLAH_NILAI: 62.5,
			PIHAK_TERLIBAT: "",
			BAHAGIAN: "",
			TUJUAN: "",
			CATATAN: "Dokumen DO-001",
			CREATED_BY_EMAIL: TEST_USER_EMAIL,
			CREATED_BY_NAME: "ITU Melaka",
			STATUS: "SAH",
		});
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("AUDIT_ID")]).toMatch(/^AUD-[A-F0-9]{24}$/);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("RECORD_ID")]).toBe(body.transaction.transactionId);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("USER_EMAIL")]).toBe(TEST_USER_EMAIL);
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("USER_NAME")]).toBe("ITU Melaka");
		expect(fetchMock.mock.calls.some(([input]) => decodeURIComponent(String(input)).includes("TRANSACTIONS!A:Z:append"))).toBe(true);

		const oauthCall = fetchMock.mock.calls.find(([input]) => String(input) === "https://oauth2.googleapis.com/token");
		const assertion = new URLSearchParams(String(oauthCall?.[1]?.body)).get("assertion") ?? "";
		const claimSegment = assertion.split(".")[1] ?? "";
		const claims = JSON.parse(atob(claimSegment.replace(/-/g, "+").replace(/_/g, "/")));
		expect(claims.scope).toBe("https://www.googleapis.com/auth/spreadsheets");
	});

	it("accepts the minimal payload when catatan is omitted", async () => {
		const transactions: string[][] = [];
		mockAuthenticatedFetch({ transactionRows: transactions });

		const response = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			incomingBody({ catatan: undefined }),
		);
		const body = await response.json<{
			transaction: Record<string, unknown>;
		}>();

		expect(response.status).toBe(201);
		expect(body.transaction).toMatchObject({
			itemId: "AT-0001",
			kuantiti: 5,
			kosSeunit: 12.5,
			pihakTerlibat: "",
			bahagian: "",
			tujuan: "",
			catatan: "",
		});
		const stored = Object.fromEntries(
			TRANSACTION_HEADERS.map((header, index) => [header, transactions[0]?.[index]]),
		);
		expect(stored).toMatchObject({
			PIHAK_TERLIBAT: "",
			BAHAGIAN: "",
			TUJUAN: "",
			CATATAN: "",
		});
	});

	it("accepts and safely normalizes fields from an older client", async () => {
		const transactions: string[][] = [];
		mockAuthenticatedFetch({ transactionRows: transactions });

		const response = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			incomingBody({
				pihakTerlibat: "  Pembekal Lama  ",
				bahagian: "  Stor Utama  ",
				tujuan: "  Bekalan operasi  ",
			}),
		);
		const body = await response.json<{
			transaction: Record<string, unknown>;
		}>();

		expect(response.status).toBe(201);
		expect(body.transaction).toMatchObject({
			pihakTerlibat: "Pembekal Lama",
			bahagian: "Stor Utama",
			tujuan: "Bekalan operasi",
		});
		const stored = Object.fromEntries(
			TRANSACTION_HEADERS.map((header, index) => [header, transactions[0]?.[index]]),
		);
		expect(stored).toMatchObject({
			PIHAK_TERLIBAT: "Pembekal Lama",
			BAHAGIAN: "Stor Utama",
			TUJUAN: "Bekalan operasi",
		});
	});

	it("treats omitted legacy fields and explicit empty strings as the same idempotent payload", async () => {
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({ transactionRows: transactions, auditRows: audits });

		const first = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			incomingBody(),
		);
		const replay = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			incomingBody({ pihakTerlibat: "", bahagian: "", tujuan: "" }),
		);

		expect(first.status).toBe(201);
		expect(replay.status).toBe(200);
		expect((await replay.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
	});

	it.each([
		["invalid JSON", "{", "INVALID_JSON"],
		["missing required field", incomingBody({ itemId: "" }), "VALIDATION_ERROR"],
		["zero quantity", incomingBody({ kuantiti: 0 }), "VALIDATION_ERROR"],
		["negative cost", incomingBody({ kosSeunit: -1 }), "VALIDATION_ERROR"],
		["excess cost decimals", incomingBody({ kosSeunit: 1.234 }), "VALIDATION_ERROR"],
	])("rejects %s", async (_label, requestBody, expectedError) => {
		mockAuthenticatedFetch();
		const response = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			requestBody,
		);
		expect(response.status).toBe(400);
		expect((await response.json<{ error: string }>()).error).toBe(expectedError);
	});

	it("requires a valid UUID Idempotency-Key", async () => {
		mockAuthenticatedFetch();
		const missing = await dispatch(
			"/api/transactions/in",
			"POST",
			{ ...bearerHeaders(), "Content-Type": "application/json" },
			incomingBody(),
		);
		expect(missing.status).toBe(400);
		expect((await missing.json<{ error: string }>()).error).toBe("INVALID_IDEMPOTENCY_KEY");
		vi.restoreAllMocks();

		mockAuthenticatedFetch();
		const malformed = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders("not-a-uuid"),
			incomingBody(),
		);
		expect(malformed.status).toBe(400);
		expect((await malformed.json<{ error: string }>()).error).toBe("INVALID_IDEMPOTENCY_KEY");
	});

	it("rejects missing and inactive inventory items", async () => {
		mockAuthenticatedFetch();
		const missing = await dispatch(
			"/api/transactions/in", "POST", incomingHeaders(), incomingBody({ itemId: "TIADA" }),
		);
		expect(missing.status).toBe(404);
		expect((await missing.json<{ error: string }>()).error).toBe("ITEM_NOT_FOUND");
		vi.restoreAllMocks();

		const inactiveRows = inventoryRows(1);
		inactiveRows[0]![8] = "TIDAK_AKTIF";
		mockAuthenticatedFetch({ inventoryRows: inactiveRows });
		const inactive = await dispatch(
			"/api/transactions/in", "POST", incomingHeaders(), incomingBody(),
		);
		expect(inactive.status).toBe(409);
		expect((await inactive.json<{ error: string }>()).error).toBe("ITEM_INACTIVE");
	});

	it("replays the same key and payload without duplicate rows", async () => {
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({ transactionRows: transactions, auditRows: audits });

		const first = await dispatch(
			"/api/transactions/in", "POST", incomingHeaders(), incomingBody(),
		);
		const second = await dispatch(
			"/api/transactions/in", "POST", incomingHeaders(), incomingBody(),
		);
		expect(first.status).toBe(201);
		expect(second.status).toBe(200);
		expect((await second.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
	});

	it("rejects a conflicting payload that reuses an idempotency key", async () => {
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({ transactionRows: transactions, auditRows: audits });
		await dispatch("/api/transactions/in", "POST", incomingHeaders(), incomingBody());

		const conflict = await dispatch(
			"/api/transactions/in",
			"POST",
			incomingHeaders(),
			incomingBody({ kuantiti: 6 }),
		);
		expect(conflict.status).toBe(409);
		expect((await conflict.json<{ error: string }>()).error).toBe("IDEMPOTENCY_CONFLICT");
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
	});

	it("recovers an audit append failure without duplicating the transaction", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({
			transactionRows: transactions,
			auditRows: audits,
			failAuditAppendOnce: true,
		});

		const first = await dispatch(
			"/api/transactions/in", "POST", incomingHeaders(), incomingBody(),
		);
		expect(first.status).toBe(500);
		expect((await first.json<{ error: string }>()).error).toBe("WRITE_FAILED");
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(0);

		const retry = await dispatch(
			"/api/transactions/in", "POST", incomingHeaders(), incomingBody(),
		);
		expect(retry.status).toBe(200);
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
	});

	it("returns WRITE_FAILED safely when the transaction append fails", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({
			transactionRows: transactions,
			auditRows: audits,
			failTransactionAppend: true,
		});
		const response = await dispatch(
			"/api/transactions/in", "POST", incomingHeaders(), incomingBody(),
		);
		const serialized = await response.text();
		expect(response.status).toBe(500);
		expect(JSON.parse(serialized).error).toBe("WRITE_FAILED");
		expect(transactions).toHaveLength(0);
		expect(audits).toHaveLength(0);
		expect(serialized).not.toContain(TEST_SESSION_TOKEN);
		expect(serialized).not.toContain(testPrivateKey);
	});

	it("requires authentication for POST /api/transactions/out", async () => {
		const response = await dispatch(
			"/api/transactions/out",
			"POST",
			{ "Content-Type": "application/json", "Idempotency-Key": VALID_IDEMPOTENCY_KEY },
			outgoingBody(),
		);
		expect(response.status).toBe(401);
		expect((await response.json<{ error: string }>()).error).toBe("AUTH_REQUIRED");
	});

	it("allows write roles and rejects VIEWER for Barang Keluar", async () => {
		for (const role of ["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"]) {
			mockAuthenticatedFetch({ user: activeUser({ role }) });
			const response = await dispatch(
				"/api/transactions/out", "POST", incomingHeaders(crypto.randomUUID()), outgoingBody(),
			);
			expect(response.status).toBe(201);
			vi.restoreAllMocks();
		}
		mockAuthenticatedFetch({ user: activeUser({ role: "VIEWER" }) });
		const response = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody(),
		);
		expect(response.status).toBe(403);
		expect((await response.json<{ error: string }>()).error).toBe("ROLE_NOT_ALLOWED");
	});

	it("creates KELUAR using server stock, cost, identity and full audit data", async () => {
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({ inventoryRows: inventoryRows(1), transactionRows: transactions, auditRows: audits });
		const response = await dispatch(
			"/api/transactions/out",
			"POST",
			incomingHeaders(),
			outgoingBody({
				kosSeunit: 0.01,
				jumlahNilai: 0.05,
				jenis: "MASUK",
				status: "BATAL",
				createdByEmail: "attacker@example.invalid",
			}),
		);
		const body = await response.json<{ transaction: Record<string, unknown> }>();
		expect(response.status).toBe(201);
		expect(body.transaction).toMatchObject({
			itemId: "AT-0001",
			jenis: "KELUAR",
			kuantiti: 5,
			kosSeunit: 1234.5,
			jumlahNilai: 6172.5,
			pihakTerlibat: "Pegawai Penerima",
			bahagian: "Pentadbiran",
			tujuan: "Kegunaan pejabat",
			catatan: "Borang keluar BK-001",
			createdByEmail: TEST_USER_EMAIL,
			createdByName: "ITU Melaka",
			status: "SAH",
		});
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
		const stored = Object.fromEntries(
			TRANSACTION_HEADERS.map((header, index) => [header, transactions[0]?.[index]]),
		);
		expect(stored).toMatchObject({
			JENIS: "KELUAR",
			KOS_SEUNIT: 1234.5,
			JUMLAH_NILAI: 6172.5,
			PIHAK_TERLIBAT: "Pegawai Penerima",
			BAHAGIAN: "Pentadbiran",
			TUJUAN: "Kegunaan pejabat",
			STATUS: "SAH",
		});
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("AFTER_JSON")]).toContain('"JENIS":"KELUAR"');
		expect(audits[0]?.[AUDIT_HEADERS.indexOf("CATATAN")]).toContain("Barang Keluar");
	});

	it.each([
		["invalid JSON", "{", "INVALID_JSON"],
		["missing item", outgoingBody({ itemId: "" }), "VALIDATION_ERROR"],
		["zero quantity", outgoingBody({ kuantiti: 0 }), "VALIDATION_ERROR"],
		["missing recipient", outgoingBody({ pihakTerlibat: "" }), "VALIDATION_ERROR"],
		["missing department", outgoingBody({ bahagian: "" }), "VALIDATION_ERROR"],
		["missing purpose", outgoingBody({ tujuan: "" }), "VALIDATION_ERROR"],
	])("rejects Barang Keluar %s", async (_label, requestBody, expectedError) => {
		mockAuthenticatedFetch();
		const response = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), requestBody,
		);
		expect(response.status).toBe(400);
		expect((await response.json<{ error: string }>()).error).toBe(expectedError);
	});

	it("rejects missing, inactive and insufficient-stock Barang Keluar items", async () => {
		mockAuthenticatedFetch();
		const missing = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ itemId: "TIADA" }),
		);
		expect(missing.status).toBe(404);
		expect((await missing.json<{ error: string }>()).error).toBe("ITEM_NOT_FOUND");
		vi.restoreAllMocks();

		const inactiveRows = inventoryRows(1);
		inactiveRows[0]![ITEM_HEADERS.indexOf("STATUS")] = "TIDAK_AKTIF";
		mockAuthenticatedFetch({ inventoryRows: inactiveRows });
		const inactive = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody(),
		);
		expect(inactive.status).toBe(409);
		expect((await inactive.json<{ error: string }>()).error).toBe("ITEM_INACTIVE");
		vi.restoreAllMocks();

		mockAuthenticatedFetch({
			inventoryRows: inventoryRows(1),
			transactionRows: [transactionRow({ JENIS: "KELUAR", KUANTITI: 10, STATUS: "SAH" })],
		});
		const insufficient = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ kuantiti: 3 }),
		);
		const body = await insufficient.json<{ error: string; stokSemasa: number; kuantitiDiminta: number }>();
		expect(insufficient.status).toBe(409);
		expect(body).toMatchObject({ error: "INSUFFICIENT_STOCK", stokSemasa: 2, kuantitiDiminta: 3 });
	});

	it("allows exact available stock and reflects KELUAR in inventory", async () => {
		const transactions: string[][] = [];
		mockAuthenticatedFetch({ inventoryRows: inventoryRows(1), transactionRows: transactions });
		const created = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ kuantiti: 12 }),
		);
		expect(created.status).toBe(201);
		const inventory = await dispatch("/api/items", "GET", bearerHeaders());
		const item = (await inventory.json<{ items: Array<{ stokSemasa: number; jumlahKeluar: number; statusStok: string }> }>()).items[0];
		expect(item).toMatchObject({ stokSemasa: 0, jumlahKeluar: 12, statusStok: "HABIS" });
	});

	it("replays Barang Keluar without a second stock deduction and detects conflicts", async () => {
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({ inventoryRows: inventoryRows(1), transactionRows: transactions, auditRows: audits });
		const first = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ kuantiti: 10 }),
		);
		const replay = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ kuantiti: 10 }),
		);
		expect(first.status).toBe(201);
		expect(replay.status).toBe(200);
		expect((await replay.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
		const conflict = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ kuantiti: 9 }),
		);
		expect(conflict.status).toBe(409);
		expect((await conflict.json<{ error: string }>()).error).toBe("IDEMPOTENCY_CONFLICT");
	});

	it("recovers a Barang Keluar audit failure without duplicating the transaction", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({
			inventoryRows: inventoryRows(1), transactionRows: transactions, auditRows: audits,
			failAuditAppendOnce: true,
		});
		const first = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ kuantiti: 10 }),
		);
		expect(first.status).toBe(500);
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(0);
		const retry = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody({ kuantiti: 10 }),
		);
		expect(retry.status).toBe(200);
		expect(transactions).toHaveLength(1);
		expect(audits).toHaveLength(1);
	});

	it("returns WRITE_FAILED safely when Barang Keluar append fails", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const transactions: string[][] = [];
		const audits: string[][] = [];
		mockAuthenticatedFetch({
			inventoryRows: inventoryRows(1), transactionRows: transactions, auditRows: audits,
			failTransactionAppend: true,
		});
		const response = await dispatch(
			"/api/transactions/out", "POST", incomingHeaders(), outgoingBody(),
		);
		const serialized = await response.text();
		expect(response.status).toBe(500);
		expect(JSON.parse(serialized).error).toBe("WRITE_FAILED");
		expect(transactions).toHaveLength(0);
		expect(audits).toHaveLength(0);
		expect(serialized).not.toContain(TEST_SESSION_TOKEN);
		expect(serialized).not.toContain(testPrivateKey);
	});

	it("requires authentication for GET /api/transactions", async () => {
		const response = await dispatch("/api/transactions");
		const body = await response.json<{ error: string }>();
		expect(response.status).toBe(401);
		expect(body.error).toBe("AUTH_REQUIRED");
	});

	it("gives VIEWER stock balances without costs, and no transactions", async () => {
		mockAuthenticatedFetch({ user: activeUser({ role: "VIEWER" }), inventoryRows: inventoryRows(1), transactionRows: [transactionRow({ KUANTITI: 3 })] });
		const items = await (await dispatch("/api/items", "GET", bearerHeaders())).json<{ items: Array<Record<string, unknown>> }>();
		expect(items.items[0]).toMatchObject({ stokSemasa: 15, statusStok: "TERSEDIA", kosSeunit: null, nilaiStokSemasa: null });
		expect((await dispatch("/api/transactions", "GET", bearerHeaders())).status).toBe(403);
		vi.restoreAllMocks();
		mockAuthenticatedFetch({ user: activeUser({ role: "ADMIN_STOR" }), inventoryRows: inventoryRows(1) });
		const full = await (await dispatch("/api/items", "GET", bearerHeaders())).json<{ items: Array<Record<string, unknown>> }>();
		expect(full.items[0].kosSeunit).toBe(1234.5);
	});

	it("allows every store role to read transactions", async () => {
		for (const role of ["SUPER_ADMIN", "ADMIN_STOR", "PEMBANTU_STOR"]) {
			mockAuthenticatedFetch({
				user: activeUser({ role }),
				inventoryRows: inventoryRows(1),
				transactionRows: [transactionRow({ TRANSACTION_ID: `TXN-${role}` })],
			});
			const response = await dispatch("/api/transactions", "GET", bearerHeaders());
			const body = await response.json<{ transactions: Array<Record<string, unknown>> }>();
			expect(response.status).toBe(200);
			expect(body.transactions).toHaveLength(1);
			vi.restoreAllMocks();
		}
	});

	it("returns transactions newest first with item enrichment and safe unknown-item fallback", async () => {
		mockAuthenticatedFetch({
			inventoryRows: inventoryRows(1),
			transactionRows: [
				transactionRow({ TRANSACTION_ID: "TXN-OLD", TIMESTAMP: "2026-08-01T08:00:00+08:00" }),
				transactionRow({ TRANSACTION_ID: "TXN-NEW", TIMESTAMP: "2026-08-03T12:00:00+08:00" }),
				transactionRow({ TRANSACTION_ID: "TXN-UNKNOWN", TIMESTAMP: "2026-08-02T09:00:00+08:00", ITEM_ID: "AT-9999" }),
			],
		});
		const response = await dispatch("/api/transactions", "GET", bearerHeaders());
		const body = await response.json<{ transactions: Array<Record<string, unknown>> }>();
		expect(response.status).toBe(200);
		expect(body.transactions.map((record) => record.transactionId)).toEqual(["TXN-NEW", "TXN-UNKNOWN", "TXN-OLD"]);
		expect(body.transactions[0]).toMatchObject({ itemName: "Kertas A4 80gsm", kategori: "ALAT TULIS", unit: "RIM" });
		expect(body.transactions[1]).toMatchObject({ itemId: "AT-9999", itemName: "Item tidak tersedia", kategori: "—", unit: "—" });
	});

	it("supports transaction search and exact status, type and item filters", async () => {
		mockAuthenticatedFetch({
			inventoryRows: inventoryRows(2),
			transactionRows: [
				transactionRow({ TRANSACTION_ID: "TXN-MASUK", ITEM_ID: "AT-0001", JENIS: "MASUK", STATUS: "SAH", CREATED_BY_NAME: "Pencipta Satu" }),
				transactionRow({ TRANSACTION_ID: "TXN-KELUAR", ITEM_ID: "AT-0002", JENIS: "KELUAR", STATUS: "DIBATALKAN", CREATED_BY_NAME: "Pencipta Dua" }),
			],
		});
		for (const [query, expected] of [
			["search=kertas", ["TXN-MASUK"]],
			["status=DIBATALKAN", ["TXN-KELUAR"]],
			["jenis=MASUK", ["TXN-MASUK"]],
			["itemId=AT-0002", ["TXN-KELUAR"]],
		] as const) {
			const response = await dispatch(`/api/transactions?${query}`, "GET", bearerHeaders());
			const body = await response.json<{ transactions: Array<{ transactionId: string }> }>();
			expect(response.status).toBe(200);
			expect(body.transactions.map((record) => record.transactionId)).toEqual(expected);
		}
	});

	it("enforces the safe transaction limit", async () => {
		mockAuthenticatedFetch({
			inventoryRows: inventoryRows(1),
			transactionRows: Array.from({ length: 550 }, (_, index) => transactionRow({ TRANSACTION_ID: `TXN-${String(index).padStart(4, "0")}` })),
		});
		const response = await dispatch("/api/transactions?limit=99999", "GET", bearerHeaders());
		const body = await response.json<{ count: number; matched: number; limit: number; transactions: unknown[] }>();
		expect(response.status).toBe(200);
		expect(body.limit).toBe(500);
		expect(body.count).toBe(500);
		expect(body.matched).toBe(550);
		expect(body.transactions).toHaveLength(500);
	});

	it("allows SUPER_ADMIN and ADMIN_STOR to cancel a SAH transaction", async () => {
		for (const role of ["SUPER_ADMIN", "ADMIN_STOR"]) {
			const transactions = [transactionRow({ TRANSACTION_ID: `TXN-CANCEL-${role}` })];
			const audits: string[][] = [];
			mockAuthenticatedFetch({ user: activeUser({ role }), transactionRows: transactions, auditRows: audits });
			const response = await dispatch(`/api/transactions/TXN-CANCEL-${role}/cancel`, "POST", cancellationHeaders(), cancellationBody());
			const body = await response.json<{ success: boolean; replayed: boolean; transaction: Record<string, unknown> }>();
			expect(response.status).toBe(200);
			expect(body).toMatchObject({ success: true, replayed: false, transaction: { status: "DIBATALKAN", cancelledByEmail: TEST_USER_EMAIL } });
			expect(transactions[0][TRANSACTION_HEADERS.indexOf("STATUS")]).toBe("DIBATALKAN");
			expect(audits).toHaveLength(1);
			vi.restoreAllMocks();
		}
	});

	it("rejects PEMBANTU_STOR and VIEWER cancellation without a Sheets update", async () => {
		for (const role of ["PEMBANTU_STOR", "VIEWER"]) {
			const fetchMock = mockAuthenticatedFetch({ user: activeUser({ role }), transactionRows: [transactionRow({ TRANSACTION_ID: "TXN-LOCKED" })] });
			const response = await dispatch("/api/transactions/TXN-LOCKED/cancel", "POST", cancellationHeaders(), cancellationBody());
			const body = await response.json<{ error: string }>();
			expect(response.status).toBe(403);
			expect(body.error).toBe("ROLE_NOT_ALLOWED");
			expect(fetchMock.mock.calls.some(([input, init]) => String(input).includes("sheets.googleapis.com") && init?.method === "PUT")).toBe(false);
			vi.restoreAllMocks();
		}
	});

	it("rejects missing and DRAF transactions safely", async () => {
		const cases = [
			["TXN-MISSING", [], 404, "TRANSACTION_NOT_FOUND"],
			["TXN-DRAF", [transactionRow({ TRANSACTION_ID: "TXN-DRAF", STATUS: "DRAF" })], 409, "TRANSACTION_NOT_CANCELLABLE"],
		] as const;
		for (const [id, transactionRows, status, code] of cases) {
			mockAuthenticatedFetch({ transactionRows: [...transactionRows] });
			const response = await dispatch(`/api/transactions/${id}/cancel`, "POST", cancellationHeaders(), cancellationBody());
			const body = await response.json<{ error: string }>();
			expect(response.status).toBe(status);
			expect(body.error).toBe(code);
			vi.restoreAllMocks();
		}
	});

	it("validates blank, short and overlong cancellation reasons", async () => {
		for (const reason of ["", "abc", "x".repeat(501)]) {
			mockAuthenticatedFetch({ transactionRows: [transactionRow({ TRANSACTION_ID: "TXN-REASON" })] });
			const response = await dispatch("/api/transactions/TXN-REASON/cancel", "POST", cancellationHeaders(), cancellationBody(reason));
			const body = await response.json<{ error: string }>();
			expect(response.status).toBe(400);
			expect(body.error).toBe("VALIDATION_ERROR");
			vi.restoreAllMocks();
		}
	});

	it("updates only the STATUS cell, preserves the row and appends a safe CANCEL audit", async () => {
		const original = transactionRow({ TRANSACTION_ID: "TXN-ONE-CELL", CATATAN: "Nilai asal", KUANTITI: 7, KOS_SEUNIT: 2.5, JUMLAH_NILAI: 17.5 });
		const transactions = [original.slice()];
		const audits: string[][] = [];
		const fetchMock = mockAuthenticatedFetch({ transactionRows: transactions, auditRows: audits });
		const response = await dispatch("/api/transactions/TXN-ONE-CELL/cancel", "POST", cancellationHeaders(), cancellationBody("Dokumen penerimaan berganda"));
		expect(response.status).toBe(200);
		const statusIndex = TRANSACTION_HEADERS.indexOf("STATUS");
		expect(transactions[0].filter((_, index) => index !== statusIndex)).toEqual(original.filter((_, index) => index !== statusIndex));
		expect(transactions[0][statusIndex]).toBe("DIBATALKAN");
		const updateCalls = fetchMock.mock.calls.filter(([input, init]) => String(input).includes("sheets.googleapis.com") && init?.method === "PUT");
		expect(updateCalls).toHaveLength(1);
		expect(decodeURIComponent(String(updateCalls[0][0]))).toContain("TRANSACTIONS!N2");
		expect(JSON.parse(String(updateCalls[0][1]?.body))).toEqual({ majorDimension: "ROWS", values: [["DIBATALKAN"]] });
		expect(audits).toHaveLength(1);
		const audit = Object.fromEntries(AUDIT_HEADERS.map((header, index) => [header, audits[0][index]]));
		expect(audit).toMatchObject({ ACTION: "CANCEL", MODULE: "TRANSACTION", RECORD_ID: "TXN-ONE-CELL", USER_EMAIL: TEST_USER_EMAIL, CATATAN: "Dokumen penerimaan berganda" });
		expect(JSON.parse(audit.BEFORE_JSON)).toMatchObject({ status: "SAH", transactionId: "TXN-ONE-CELL" });
		expect(JSON.parse(audit.AFTER_JSON)).toMatchObject({ status: "DIBATALKAN", transactionId: "TXN-ONE-CELL" });
		expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
	});

	it("replays a completed cancellation without duplicate audit and rejects a different reason", async () => {
		const transactions = [transactionRow({ TRANSACTION_ID: "TXN-REPLAY" })];
		const audits: string[][] = [];
		mockAuthenticatedFetch({ transactionRows: transactions, auditRows: audits });
		const first = await dispatch("/api/transactions/TXN-REPLAY/cancel", "POST", cancellationHeaders(), cancellationBody("Rekod penerimaan berganda"));
		const replay = await dispatch("/api/transactions/TXN-REPLAY/cancel", "POST", cancellationHeaders(), cancellationBody("Rekod penerimaan berganda"));
		const conflict = await dispatch("/api/transactions/TXN-REPLAY/cancel", "POST", cancellationHeaders(), cancellationBody("Sebab lain yang berbeza"));
		expect(first.status).toBe(200);
		expect(replay.status).toBe(200);
		expect((await replay.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(conflict.status).toBe(409);
		expect((await conflict.json<{ error: string }>()).error).toBe("TRANSACTION_ALREADY_CANCELLED");
		expect(audits).toHaveLength(1);
	});

	it("recovers the deterministic audit after status update succeeds but audit append fails", async () => {
		const transactions = [transactionRow({ TRANSACTION_ID: "TXN-RECOVERY", KUANTITI: 5 })];
		const audits: string[][] = [];
		mockAuthenticatedFetch({ transactionRows: transactions, auditRows: audits, failAuditAppendOnce: true });
		const first = await dispatch("/api/transactions/TXN-RECOVERY/cancel", "POST", cancellationHeaders(), cancellationBody("Pembatalan untuk pemulihan audit"));
		expect(first.status).toBe(500);
		expect((await first.json<{ error: string }>()).error).toBe("WRITE_FAILED");
		expect(transactions[0][TRANSACTION_HEADERS.indexOf("STATUS")]).toBe("DIBATALKAN");
		expect(audits).toHaveLength(0);
		const retry = await dispatch("/api/transactions/TXN-RECOVERY/cancel", "POST", cancellationHeaders(), cancellationBody("Pembatalan untuk pemulihan audit"));
		expect(retry.status).toBe(200);
		expect((await retry.json<{ replayed: boolean }>()).replayed).toBe(true);
		expect(audits).toHaveLength(1);
	});

	it("removes a cancelled MASUK effect from current stock without editing MASTER_ITEM", async () => {
		const transactions = [transactionRow({ TRANSACTION_ID: "TXN-STOCK-CANCEL", ITEM_ID: "AT-0001", JENIS: "MASUK", KUANTITI: 5, STATUS: "SAH" })];
		const fetchMock = mockAuthenticatedFetch({ inventoryRows: inventoryRows(1), transactionRows: transactions });
		const before = await dispatch("/api/items", "GET", bearerHeaders());
		expect((await before.json<{ items: Array<{ stokSemasa: number }> }>()).items[0].stokSemasa).toBe(17);
		const cancelled = await dispatch("/api/transactions/TXN-STOCK-CANCEL/cancel", "POST", cancellationHeaders(), cancellationBody());
		expect(cancelled.status).toBe(200);
		const after = await dispatch("/api/items", "GET", bearerHeaders());
		expect((await after.json<{ items: Array<{ stokSemasa: number; jumlahMasuk: number }> }>()).items[0]).toMatchObject({ stokSemasa: 12, jumlahMasuk: 0 });
		expect(fetchMock.mock.calls.some(([input, init]) => String(input).includes("MASTER_ITEM") && ["POST", "PUT", "DELETE"].includes(String(init?.method)))).toBe(false);
	});

	it("refuses to cancel a MASUK whose stock was already issued, but allows it when enough remains", async () => {
		const audits: string[][] = [];
		const transactions = [
			transactionRow({ TRANSACTION_ID: "TXN-IN", KUANTITI: 10 }),
			transactionRow({ TRANSACTION_ID: "TXN-OUT", JENIS: "KELUAR", KUANTITI: 20 }),
		];
		mockAuthenticatedFetch({ inventoryRows: inventoryRows(1), transactionRows: transactions, auditRows: audits });
		const status = TRANSACTION_HEADERS.indexOf("STATUS");
		const refused = await dispatch("/api/transactions/TXN-IN/cancel", "POST", cancellationHeaders(), cancellationBody());
		expect(refused.status).toBe(409);
		expect(await refused.json()).toMatchObject({ error: "INSUFFICIENT_STOCK", stokSemasa: 2, kuantitiBatal: 10 });
		expect(transactions[0][status]).toBe("SAH");
		expect(audits).toHaveLength(0);
		expect((await dispatch("/api/transactions/TXN-OUT/cancel", "POST", cancellationHeaders(), cancellationBody())).status).toBe(200);
		expect((await dispatch("/api/transactions/TXN-IN/cancel", "POST", cancellationHeaders(), cancellationBody())).status).toBe(200);
	});

	it("counts quantities shown with a thousand separator", async () => {
		const rows = inventoryRows(1);
		rows[0][ITEM_HEADERS.indexOf("STOK_AWAL")] = "1,200";
		mockAuthenticatedFetch({ inventoryRows: rows, transactionRows: [transactionRow({ KUANTITI: "1,000" })] });
		const body = await (await dispatch("/api/items", "GET", bearerHeaders())).json<{ items: Array<{ stokSemasa: number }> }>();
		expect(body.items[0].stokSemasa).toBe(2200);
	});

	it("excludes cancelled transactions from the dashboard today summary", async () => {
		const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
		mockAuthenticatedFetch({ transactionRows: [
			transactionRow({ TRANSACTION_ID: "TXN-TODAY-SAH", TIMESTAMP: `${today}T09:00:00+08:00`, STATUS: "SAH" }),
			transactionRow({ TRANSACTION_ID: "TXN-TODAY-CANCELLED", TIMESTAMP: `${today}T10:00:00+08:00`, STATUS: "DIBATALKAN" }),
		] });
		const response = await dispatch("/api/transactions", "GET", bearerHeaders());
		const body = await response.json<{ summary: { todaySah: number } }>();
		expect(response.status).toBe(200);
		expect(body.summary.todaySah).toBe(1);
	});

	it("adds CORS headers for the production frontend on GET /health", async () => {
		const response = await dispatch("/health", "GET", {
			Origin: PRODUCTION_ORIGIN,
		});

		expect(response.status).toBe(200);
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
			PRODUCTION_ORIGIN,
		);
		expect(response.headers.get("Access-Control-Allow-Methods")).toBe(
			"GET, POST, PATCH, OPTIONS",
		);
		expect(response.headers.get("Access-Control-Allow-Headers")).toBe(
			"Content-Type, Authorization, Idempotency-Key",
		);
		expect(response.headers.get("Access-Control-Max-Age")).toBe("86400");
	});

	it("allows a localhost origin outside production", async () => {
		const response = await dispatch("/health", "GET", {
			Origin: LOCAL_ORIGIN,
		}, undefined, { APP_ENV: "development" });

		expect(response.status).toBe(200);
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
			LOCAL_ORIGIN,
		);
	});

	it("does not add an allow-origin header for a disallowed origin", async () => {
		const response = await dispatch("/health", "GET", {
			Origin: DISALLOWED_ORIGIN,
		});

		expect(response.status).toBe(200);
		expect(response.headers.has("Access-Control-Allow-Origin")).toBe(false);
	});

	it("handles a Daftar Item POST preflight with Idempotency-Key", async () => {
		const response = await dispatch("/api/items", "OPTIONS", {
			Origin: PRODUCTION_ORIGIN,
			"Access-Control-Request-Method": "POST",
			"Access-Control-Request-Headers": "Content-Type, Authorization, Idempotency-Key",
		});

		expect(response.status).toBe(204);
		expect(await response.text()).toBe("");
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
			PRODUCTION_ORIGIN,
		);
		expect(response.headers.get("Access-Control-Allow-Methods")).toBe(
			"GET, POST, PATCH, OPTIONS",
		);
		expect(response.headers.get("Access-Control-Allow-Headers")).toBe(
			"Content-Type, Authorization, Idempotency-Key",
		);
		expect(response.headers.get("Access-Control-Max-Age")).toBe("86400");
	});

	it("rejects a disallowed OPTIONS preflight safely", async () => {
		const response = await dispatch("/api/items", "OPTIONS", {
			Origin: DISALLOWED_ORIGIN,
			"Access-Control-Request-Method": "GET",
		});
		const body = await response.json<{
			error: string;
			message: string;
		}>();
		const serializedBody = JSON.stringify(body);

		expect(response.status).toBe(403);
		expect(body).toEqual({
			error: "CORS_ORIGIN_DENIED",
			message: "Origin tidak dibenarkan.",
		});
		expect(response.headers.has("Access-Control-Allow-Origin")).toBe(false);
		expect(serializedBody).not.toContain("PRIVATE KEY");
		expect(serializedBody).not.toContain(TEST_SERVICE_ACCOUNT_EMAIL);
	});

	it("sets Vary: Origin for allowed cross-origin responses", async () => {
		const response = await dispatch("/health", "GET", {
			Origin: PRODUCTION_ORIGIN,
		});

		expect(response.headers.get("Vary")).toBe("Origin");
	});
	describe("security hardening", () => {
		it("denies localhost origins in production", async () => {
			const response = await dispatch("/api/items", "OPTIONS", {
				Origin: LOCAL_ORIGIN,
				"Access-Control-Request-Method": "GET",
			});
			expect(response.status).toBe(403);
			expect(response.headers.has("Access-Control-Allow-Origin")).toBe(false);
		});

		it("allows the APP_URL origin", async () => {
			const response = await dispatch("/health", "GET", {
				Origin: "https://estor.example.org",
			}, undefined, { APP_URL: "https://estor.example.org/app/" });
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://estor.example.org");
		});

		it("adds security headers to every response", async () => {
			for (const response of [
				await dispatch("/health", "GET", { Origin: PRODUCTION_ORIGIN }),
				await dispatch("/tiada", "GET"),
				await dispatch("/api/items", "OPTIONS", { Origin: DISALLOWED_ORIGIN }),
				await dispatch("/api/items", "GET"),
			]) {
				expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
				expect(response.headers.get("Cache-Control")).toBe("no-store");
				expect(response.headers.get("X-Frame-Options")).toBe("DENY");
				expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
				expect(response.headers.get("Strict-Transport-Security")).toContain("max-age=");
				expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
			}
		});

		it("rate limits sign-in per client IP", async () => {
			const keys: string[] = [];
			const limiter = { limit: vi.fn(async ({ key }: { key: string }) => { keys.push(key); return { success: false }; }) };
			const response = await dispatch("/auth/google", "POST", {
				"Content-Type": "application/json",
				Origin: PRODUCTION_ORIGIN,
				"CF-Connecting-IP": "203.0.113.7",
			}, JSON.stringify({ credential: "x" }), { RATE_LIMIT_AUTH: limiter });
			expect(response.status).toBe(429);
			expect(response.headers.get("Retry-After")).toBe("60");
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PRODUCTION_ORIGIN);
			expect(await response.json()).toMatchObject({ error: "RATE_LIMITED" });
			expect(keys).toEqual(["auth:203.0.113.7"]);
		});

		it("rate limits API requests with the API limiter", async () => {
			const authLimiter = { limit: vi.fn(async () => ({ success: true })) };
			const apiLimiter = { limit: vi.fn(async () => ({ success: false })) };
			const response = await dispatch("/api/items", "GET", bearerHeaders(), undefined, {
				RATE_LIMIT_AUTH: authLimiter,
				RATE_LIMIT_API: apiLimiter,
			});
			expect(response.status).toBe(429);
			expect(apiLimiter.limit).toHaveBeenCalledOnce();
			expect(authLimiter.limit).not.toHaveBeenCalled();
		});

		it("fails open when the limiter errors", async () => {
			mockAuthenticatedFetch();
			const limiter = { limit: vi.fn(async () => { throw new Error("down"); }) };
			const response = await dispatch("/api/me", "GET", bearerHeaders(), undefined, { RATE_LIMIT_API: limiter });
			expect(response.status).toBe(200);
		});

		it("rejects session tokens without a valid iat or with an oversized lifetime", async () => {
			mockAuthenticatedFetch();
			const now = Math.floor(Date.now() / 1000);
			for (const overrides of [
				{ iat: undefined },
				{ iat: now + 3600 },
				{ iat: now - 60, exp: now + 7 * 24 * 3600 },
			]) {
				const token = await mintSessionToken(TEST_USER_EMAIL, overrides);
				const response = await dispatch("/api/me", "GET", bearerHeaders(token));
				expect(response.status).toBe(401);
			}
		});

		it("rejects tokens issued before SESSION_NOT_BEFORE", async () => {
			mockAuthenticatedFetch();
			const token = await mintSessionToken(TEST_USER_EMAIL, { iat: Math.floor(Date.now() / 1000) - 600 });
			const notBefore = new Date(Date.now() - 60_000).toISOString();
			const revoked = await dispatch("/api/me", "GET", bearerHeaders(token), undefined, { SESSION_NOT_BEFORE: notBefore });
			expect(revoked.status).toBe(401);
			const fresh = await dispatch("/api/me", "GET", bearerHeaders(), undefined, { SESSION_NOT_BEFORE: "1" });
			expect(fresh.status).toBe(200);
		});

		it("rejects tokens issued before the user's SESI_SAH_SELEPAS", async () => {
			mockAuthenticatedFetch({
				withSessionColumn: true,
				user: activeUser({ sesiSahSelepas: new Date(Date.now() + 60_000).toISOString() }),
			});
			const me = await dispatch("/api/me", "GET", bearerHeaders());
			expect(me.status).toBe(401);
			const items = await dispatch("/api/items", "GET", bearerHeaders());
			expect(items.status).toBe(401);
		});

		it("revokes all of the caller's sessions", async () => {
			mockAuthenticatedFetch({ withSessionColumn: true });
			const token = await mintSessionToken(TEST_USER_EMAIL, { iat: Math.floor(Date.now() / 1000) - 5 });
			const revoke = await dispatch("/api/sessions/revoke", "POST", { ...bearerHeaders(token), Origin: PRODUCTION_ORIGIN });
			expect(revoke.status).toBe(200);
			expect(await revoke.json()).toMatchObject({ success: true });
			const after = await dispatch("/api/me", "GET", bearerHeaders(token));
			expect(after.status).toBe(401);
		});

		it("reports when the revocation column is missing", async () => {
			mockAuthenticatedFetch();
			const revoke = await dispatch("/api/sessions/revoke", "POST", bearerHeaders());
			expect(revoke.status).toBe(409);
			expect(await revoke.json()).toMatchObject({ error: "SESSION_REVOCATION_UNAVAILABLE" });
		});

		it("requires a session to revoke", async () => {
			const revoke = await dispatch("/api/sessions/revoke", "POST");
			expect(revoke.status).toBe(401);
		});
	});
	describe("user management", () => {
		const staff = () => activeUser({ userId: "USR-STAFF", nama: "Staf", email: "staf@example.com", role: "PEMBANTU_STOR", status: "AKTIF" });
		const patch = (userId: string, body: unknown, token?: string) => dispatch(
			`/api/users/${userId}`,
			"PATCH",
			{ ...bearerHeaders(token), "Content-Type": "application/json", Origin: PRODUCTION_ORIGIN },
			JSON.stringify(body),
		);

		it("changes a user's role with an audit record", async () => {
			const audits: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), staff()], auditRows: audits });
			const response = await patch("USR-STAFF", { role: "ADMIN_STOR", status: "AKTIF", sebab: "Naik pangkat" });
			const body = await response.json<{ changed: boolean; user: Record<string, string> }>();
			expect(response.status).toBe(200);
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PRODUCTION_ORIGIN);
			expect(body.changed).toBe(true);
			expect(body.user).toMatchObject({ role: "ADMIN_STOR", status: "AKTIF" });
			expect(audits).toHaveLength(1);
			expect(audits[0]?.[AUDIT_HEADERS.indexOf("ACTION")]).toBe("UPDATE_USER");
		});

		it("suspends a user, blocks their access and revokes sessions", async () => {
			mockAuthenticatedFetch({ users: [activeUser(), staff()], withSessionColumn: true });
			const response = await patch("USR-STAFF", { role: "PEMBANTU_STOR", status: "DIGANTUNG", sebab: "Cuti panjang" });
			expect(response.status).toBe(200);
			const staffToken = await mintSessionToken("staf@example.com");
			const blocked = await dispatch("/api/items", "GET", bearerHeaders(staffToken));
			expect(blocked.status).toBe(401);
		});

		it("returns unchanged without writing when nothing changes", async () => {
			const audits: string[][] = [];
			const fetchMock = mockAuthenticatedFetch({ users: [activeUser(), staff()], auditRows: audits });
			const response = await patch("USR-STAFF", { role: "PEMBANTU_STOR", status: "AKTIF", sebab: "Tiada" });
			expect(response.status).toBe(200);
			expect((await response.json<{ changed: boolean }>()).changed).toBe(false);
			expect(audits).toHaveLength(0);
			expect(fetchMock.mock.calls.some(([input, init]) => String(input).includes("sheets.googleapis.com") && ["POST", "PUT"].includes(String(init?.method)))).toBe(false);
		});

		it("refuses self changes", async () => {
			mockAuthenticatedFetch({ users: [activeUser(), staff()] });
			const response = await patch("USR-0001", { role: "VIEWER", status: "AKTIF", sebab: "Ujian" });
			expect(response.status).toBe(409);
			expect(await response.json()).toMatchObject({ error: "SELF_UPDATE_NOT_ALLOWED" });
		});

		it("lets a SUPER_ADMIN demote another SUPER_ADMIN", async () => {
			const otherAdmin = activeUser({ userId: "USR-ADMIN2", email: "admin2@example.com", role: "SUPER_ADMIN", status: "DIGANTUNG" });
			const target = activeUser({ userId: "USR-ADMIN3", email: "admin3@example.com", role: "SUPER_ADMIN", status: "AKTIF" });
			mockAuthenticatedFetch({ users: [activeUser(), otherAdmin, target] });
			const ok = await patch("USR-ADMIN3", { role: "VIEWER", status: "AKTIF", sebab: "Tukar tugas" });
			expect(ok.status).toBe(200);
		});

		it("refuses non SUPER_ADMIN callers", async () => {
			mockAuthenticatedFetch({ users: [activeUser({ role: "ADMIN_STOR" }), staff()] });
			const response = await patch("USR-STAFF", { role: "VIEWER", status: "AKTIF", sebab: "Ujian" });
			expect(response.status).toBe(403);
		});

		it("validates role, status and reason", async () => {
			mockAuthenticatedFetch({ users: [activeUser(), staff()] });
			for (const body of [
				{ role: "ROOT", status: "AKTIF", sebab: "Ujian" },
				{ role: "VIEWER", status: "DITOLAK", sebab: "Ujian" },
				{ role: "VIEWER", status: "AKTIF", sebab: "" },
				[],
			]) {
				expect((await patch("USR-STAFF", body)).status).toBe(400);
			}
		});

		it("refuses pending users and unknown ids", async () => {
			mockAuthenticatedFetch({ users: [activeUser(), activeUser({ userId: "USR-PENDING", email: "p@example.com", role: "", status: "MENUNGGU" })] });
			expect((await patch("USR-PENDING", { role: "VIEWER", status: "AKTIF", sebab: "Ujian" })).status).toBe(409);
			expect((await patch("USR-TIADA", { role: "VIEWER", status: "AKTIF", sebab: "Ujian" })).status).toBe(404);
			expect((await patch("bukan-id", { role: "VIEWER", status: "AKTIF", sebab: "Ujian" })).status).toBe(404);
		});
	});
	describe("add and remove users", () => {
		const NEW_EMAIL = "pegawai.stor@example.com";
		const post = (path: string, body: unknown, token?: string) => dispatch(path, "POST",
			{ ...bearerHeaders(token), "Content-Type": "application/json", Origin: PRODUCTION_ORIGIN }, JSON.stringify(body));
		const actions = (audits: string[][]) => audits.map((row) => row[AUDIT_HEADERS.indexOf("ACTION")]);

		it("adds a user who can sign in straight away, removes them, then adds them back", async () => {
			const audits: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser()], auditRows: audits, withSessionColumn: true });
			const added = await post("/api/users", { nama: "Pegawai Stor", email: ` ${NEW_EMAIL.toUpperCase()} `, role: "ADMIN_STOR" });
			expect(added.status).toBe(201);
			const { user } = await added.json<{ user: { userId: string } }>();
			expect(user).toMatchObject({ email: NEW_EMAIL, role: "ADMIN_STOR", status: "AKTIF" });
			const token = await mintSessionToken(NEW_EMAIL);
			expect((await dispatch("/api/items", "GET", bearerHeaders(token))).status).toBe(200);
			expect((await post("/api/users", { nama: "Pegawai Stor", email: NEW_EMAIL, role: "VIEWER" })).status).toBe(409);

			expect((await post(`/api/users/${user.userId}/remove`, {})).status).toBe(200);
			expect((await dispatch("/api/items", "GET", bearerHeaders(token))).status).toBe(401);
			const later = await mintSessionToken(NEW_EMAIL, { iat: Math.floor(Date.now() / 1000) + 5 });
			expect((await dispatch("/api/me", "GET", bearerHeaders(later))).status).toBe(403);
			const list = await (await dispatch("/api/users", "GET", bearerHeaders())).json<{ users: Array<{ email: string }> }>();
			expect(list.users.map((entry) => entry.email)).toEqual([TEST_USER_EMAIL]);
			expect(await (await post(`/api/users/${user.userId}/remove`, {})).json()).toMatchObject({ replayed: true });

			const back = await post("/api/users", { nama: "Pegawai Stor", email: NEW_EMAIL, role: "VIEWER" });
			expect(await back.json()).toMatchObject({ user: { userId: user.userId, role: "VIEWER", status: "AKTIF" } });
			expect((await dispatch("/api/items", "GET", bearerHeaders(later))).status).toBe(200);
			expect(actions(audits)).toEqual(["CREATE_USER", "REMOVE_USER", "CREATE_USER"]);
		});

		it("refuses other roles, self removal, bad input and unknown ids", async () => {
			const audits: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), activeUser({ userId: "USR-ADMIN", email: "stor@example.com", role: "ADMIN_STOR" })], auditRows: audits });
			const stor = await mintSessionToken("stor@example.com");
			expect((await post("/api/users", { nama: "Baru", email: NEW_EMAIL, role: "SUPER_ADMIN" }, stor)).status).toBe(403);
			expect((await post("/api/users/USR-0001/remove", {}, stor)).status).toBe(403);
			expect((await post("/api/users/USR-0001/remove", {})).status).toBe(409);
			expect((await post("/api/users/USR-TIADA/remove", {})).status).toBe(404);
			for (const body of [{ nama: "", email: NEW_EMAIL, role: "VIEWER" }, { nama: "Baru", email: "bukan emel", role: "VIEWER" }, { nama: "Baru", email: NEW_EMAIL, role: "ROOT" }, []]) {
				expect((await post("/api/users", body)).status).toBe(400);
			}
			expect(audits).toHaveLength(0);
		});
	});

	describe("transaction date range", () => {
		const rows = () => [
			transactionRow({ TRANSACTION_ID: "TXN-NOV", TIMESTAMP: "2026-11-30T23:30:00+08:00" }),
			transactionRow({ TRANSACTION_ID: "TXN-DEC1", TIMESTAMP: "2026-12-01T00:10:00+08:00" }),
			transactionRow({ TRANSACTION_ID: "TXN-DEC31", TIMESTAMP: "2026-12-31T23:59:00+08:00" }),
			transactionRow({ TRANSACTION_ID: "TXN-JAN", TIMESTAMP: "2027-01-01T00:00:00+08:00" }),
		];

		it("filters by Malaysia calendar date, inclusive", async () => {
			mockAuthenticatedFetch({ transactionRows: rows() });
			const response = await dispatch("/api/transactions?from=2026-12-01&to=2026-12-31", "GET", bearerHeaders());
			const body = await response.json<{ transactions: Array<{ transactionId: string }>; matched: number }>();
			expect(response.status).toBe(200);
			expect(body.transactions.map((t) => t.transactionId).sort()).toEqual(["TXN-DEC1", "TXN-DEC31"]);
			expect(body.matched).toBe(2);
		});

		it("allows a higher limit for ranged queries only", async () => {
			mockAuthenticatedFetch({ transactionRows: rows() });
			const ranged = await dispatch("/api/transactions?from=2026-01-01&limit=5000", "GET", bearerHeaders());
			expect((await ranged.json<{ limit: number }>()).limit).toBe(5000);
			const plain = await dispatch("/api/transactions?limit=5000", "GET", bearerHeaders());
			expect((await plain.json<{ limit: number }>()).limit).toBe(500);
		});

		it("rejects invalid or reversed dates", async () => {
			mockAuthenticatedFetch({ transactionRows: rows() });
			for (const query of ["from=2026-13-45", "to=09/12/2026", "from=2026-12-31&to=2026-12-01"]) {
				expect((await dispatch(`/api/transactions?${query}`, "GET", bearerHeaders())).status).toBe(400);
			}
		});
	});
	describe("permohonan barang", () => {
		const STAFF_EMAIL = "staf@example.com";
		const staff = () => activeUser({ userId: "USR-STAFF", nama: "Staf", email: STAFF_EMAIL, role: "VIEWER" });
		const requestHeaders = (token?: string, key: string = crypto.randomUUID()) => ({
			...bearerHeaders(token), "Content-Type": "application/json", "Idempotency-Key": key, Origin: PRODUCTION_ORIGIN,
		});
		const json = (token?: string) => ({ ...bearerHeaders(token), "Content-Type": "application/json" });
		const create = async (token: string, body: Record<string, unknown> = {}, key?: string) => dispatch("/api/requests", "POST",
			requestHeaders(token, key), JSON.stringify({ itemId: "AT-0001", kuantiti: 3, bahagian: "Unit Ayam", tujuan: "Kegunaan pejabat", ...body }));
		const col = (row: string[] | undefined, name: string) => row?.[REQUEST_HEADERS.indexOf(name)];

		it("lets any active user create a request, idempotently, with audit", async () => {
			const requests: string[][] = [];
			const audits: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), staff()], requestRows: requests, auditRows: audits });
			const token = await mintSessionToken(STAFF_EMAIL);
			const key = crypto.randomUUID();
			const first = await create(token, {}, key);
			expect(first.status).toBe(201);
			const body = await first.json<{ request: { requestId: string; status: string; pemohonEmail: string } }>();
			expect(body.request).toMatchObject({ status: "MENUNGGU", pemohonEmail: STAFF_EMAIL });
			expect(body.request.requestId).toMatch(/^REQ-[A-F0-9]{24}$/);
			const replay = await create(token, {}, key);
			expect(replay.status).toBe(200);
			expect(requests).toHaveLength(1);
			expect(audits.filter((row) => row[AUDIT_HEADERS.indexOf("MODULE")] === "REQUEST")).toHaveLength(1);
			const conflict = await create(token, { kuantiti: 9 }, key);
			expect(conflict.status).toBe(409);
		});

		it("validates the request body and idempotency key", async () => {
			mockAuthenticatedFetch({ requestRows: [] });
			expect((await create(TEST_SESSION_TOKEN, { kuantiti: 0 })).status).toBe(400);
			expect((await create(TEST_SESSION_TOKEN, { bahagian: "" })).status).toBe(400);
			expect((await create(TEST_SESSION_TOKEN, { itemId: "TIADA" })).status).toBe(404);
			const noKey = await dispatch("/api/requests", "POST", json(), JSON.stringify({ itemId: "AT-0001", kuantiti: 1, bahagian: "A", tujuan: "B" }));
			expect(noKey.status).toBe(400);
		});

		it("reports a missing REQUESTS tab clearly", async () => {
			mockAuthenticatedFetch({ requestRows: null });
			const response = await dispatch("/api/requests", "GET", bearerHeaders());
			expect(response.status).toBe(503);
			expect(await response.json()).toMatchObject({ error: "REQUESTS_SHEET_MISSING" });
		});

		it("shows requesters only their own requests", async () => {
			const requests: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), staff()], requestRows: requests });
			const staffToken = await mintSessionToken(STAFF_EMAIL);
			await create(staffToken);
			await create(TEST_SESSION_TOKEN);
			const mine = await (await dispatch("/api/requests", "GET", bearerHeaders(staffToken))).json<{ scope: string; count: number }>();
			expect(mine).toMatchObject({ scope: "mine", count: 1 });
			const all = await (await dispatch("/api/requests", "GET", bearerHeaders())).json<{ scope: string; count: number; pending: number }>();
			expect(all).toMatchObject({ scope: "all", count: 2, pending: 2 });
		});

		it("approves, then issues stock as a KELUAR transaction linked to the request", async () => {
			const requests: string[][] = [];
			const transactions: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), staff()], requestRows: requests, transactionRows: transactions });
			const staffToken = await mintSessionToken(STAFF_EMAIL);
			const created = await (await create(staffToken, { kuantiti: 5 })).json<{ request: { requestId: string } }>();
			const id = created.request.requestId;

			const forbidden = await dispatch(`/api/requests/${id}/approve`, "POST", json(staffToken), "{}");
			expect(forbidden.status).toBe(403);
			const issueEarly = await dispatch(`/api/requests/${id}/issue`, "POST", json(), "{}");
			expect(issueEarly.status).toBe(409);

			const approved = await dispatch(`/api/requests/${id}/approve`, "POST", json(), JSON.stringify({ catatan: "Ambil di stor" }));
			expect(approved.status).toBe(200);
			expect(col(requests[0], "STATUS")).toBe("DILULUSKAN");
			expect(col(requests[0], "APPROVED_BY_EMAIL")).toBe(TEST_USER_EMAIL);
			expect(col(requests[0], "CATATAN")).toBe("Lulus: Ambil di stor");

			const issued = await dispatch(`/api/requests/${id}/issue`, "POST", json(), "{}");
			const issuedBody = await issued.json<{ request: { status: string; transactionId: string } }>();
			expect(issued.status).toBe(200);
			expect(issuedBody.request.status).toBe("DISERAHKAN");
			expect(transactions).toHaveLength(1);
			expect(transactions[0][TRANSACTION_HEADERS.indexOf("JENIS")]).toBe("KELUAR");
			expect(transactions[0][TRANSACTION_HEADERS.indexOf("KUANTITI")]).toBe(5);
			expect(col(requests[0], "FULFILLED_BY_EMAIL")).toBe(TEST_USER_EMAIL);
			expect(col(requests[0], "TRANSACTION_ID")).toBe(issuedBody.request.transactionId);
			expect(transactions[0][TRANSACTION_HEADERS.indexOf("TRANSACTION_ID")]).toBe(issuedBody.request.transactionId);

			const again = await dispatch(`/api/requests/${id}/issue`, "POST", json(), "{}");
			expect(again.status).toBe(200);
			expect(transactions).toHaveLength(1);
		});

		it("refuses to issue more than current stock", async () => {
			const requests: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), staff()], requestRows: requests });
			const staffToken = await mintSessionToken(STAFF_EMAIL);
			const created = await (await create(staffToken, { kuantiti: 999 })).json<{ request: { requestId: string } }>();
			const id = created.request.requestId;
			await dispatch(`/api/requests/${id}/approve`, "POST", json(), "{}");
			const issued = await dispatch(`/api/requests/${id}/issue`, "POST", json(), "{}");
			expect(issued.status).toBe(409);
			expect(await issued.json()).toMatchObject({ error: "INSUFFICIENT_STOCK" });
			expect(col(requests[0], "STATUS")).toBe("DILULUSKAN");
		});

		it("requires a reason to reject and lets the requester cancel while pending", async () => {
			const requests: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), staff()], requestRows: requests });
			const staffToken = await mintSessionToken(STAFF_EMAIL);
			const a = (await (await create(staffToken)).json<{ request: { requestId: string } }>()).request.requestId;
			const b = (await (await create(staffToken)).json<{ request: { requestId: string } }>()).request.requestId;
			expect((await dispatch(`/api/requests/${a}/reject`, "POST", json(), "{}")).status).toBe(400);
			expect((await dispatch(`/api/requests/${a}/reject`, "POST", json(), JSON.stringify({ catatan: "Tiada bajet" }))).status).toBe(200);
			expect((await dispatch(`/api/requests/${b}/cancel`, "POST", json(staffToken), "{}")).status).toBe(200);
			expect(requests.map((row) => col(row, "STATUS"))).toEqual(["DITOLAK", "DIBATALKAN"]);
			expect((await dispatch(`/api/requests/${a}/approve`, "POST", json(), "{}")).status).toBe(409);
		});

		it("lets an approved request be cancelled, unless its goods were already issued", async () => {
			const requests: string[][] = [];
			const transactions: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser(), staff()], requestRows: requests, transactionRows: transactions });
			const staffToken = await mintSessionToken(STAFF_EMAIL);
			const a = (await (await create(staffToken, { kuantiti: 999 })).json<{ request: { requestId: string } }>()).request.requestId;
			await dispatch(`/api/requests/${a}/approve`, "POST", json(), "{}");
			expect((await dispatch(`/api/requests/${a}/cancel`, "POST", json(staffToken), "{}")).status).toBe(200);
			expect(col(requests[0], "STATUS")).toBe("DIBATALKAN");

			const b = (await (await create(staffToken)).json<{ request: { requestId: string } }>()).request.requestId;
			await dispatch(`/api/requests/${b}/approve`, "POST", json(), "{}");
			await dispatch(`/api/requests/${b}/issue`, "POST", json(), "{}");
			requests[1][REQUEST_HEADERS.indexOf("STATUS")] = "DILULUSKAN";
			expect((await dispatch(`/api/requests/${b}/cancel`, "POST", json(), "{}")).status).toBe(409);
			expect(col(requests[1], "STATUS")).toBe("DILULUSKAN");
		});

		it("blocks ADMIN_STOR from approving their own request", async () => {
			const requests: string[][] = [];
			mockAuthenticatedFetch({ users: [activeUser({ role: "ADMIN_STOR" })], requestRows: requests });
			const id = (await (await create(TEST_SESSION_TOKEN)).json<{ request: { requestId: string } }>()).request.requestId;
			const response = await dispatch(`/api/requests/${id}/approve`, "POST", json(), "{}");
			expect(response.status).toBe(403);
			expect(await response.json()).toMatchObject({ error: "SELF_APPROVAL_NOT_ALLOWED" });
		});

		it("returns 404 for malformed or unknown request ids", async () => {
			mockAuthenticatedFetch({ requestRows: [] });
			expect((await dispatch("/api/requests/abc/approve", "POST", json(), "{}")).status).toBe(404);
			expect((await dispatch(`/api/requests/REQ-${"A".repeat(24)}/approve`, "POST", json(), "{}")).status).toBe(404);
			expect((await dispatch(`/api/requests/REQ-${"A".repeat(24)}/delete`, "POST", json(), "{}")).status).toBe(404);
		});
	});
	describe("audit log", () => {
		const auditRow = (overrides: Record<string, string>) => AUDIT_HEADERS.map((header) => overrides[header] ?? "");
		const rows = () => [
			auditRow({ AUDIT_ID: "AUD-1", TIMESTAMP: "2026-12-01T09:00:00+08:00", USER_EMAIL: "A@example.com", ACTION: "CREATE", MODULE: "ITEM", RECORD_ID: "AT-0001", CATATAN: "Daftar item" }),
			auditRow({ AUDIT_ID: "AUD-2", TIMESTAMP: "2026-12-05T09:00:00+08:00", USER_EMAIL: "b@example.com", ACTION: "UPDATE_USER", MODULE: "USER", RECORD_ID: "USR-1", CATATAN: "Naik pangkat" }),
			auditRow({ AUDIT_ID: "AUD-3", TIMESTAMP: "2026-12-09T09:00:00+08:00", USER_EMAIL: "b@example.com", ACTION: "CANCEL", MODULE: "TRANSACTION", RECORD_ID: "TXN-1", BEFORE_JSON: "x".repeat(9000) }),
		];

		it("lists newest first with filters for admins", async () => {
			mockAuthenticatedFetch({ auditRows: rows() });
			const response = await dispatch("/api/audit?from=2026-12-02", "GET", bearerHeaders());
			const body = await response.json<{ audits: Array<{ auditId: string; before: string }>; modules: string[] }>();
			expect(response.status).toBe(200);
			expect(body.audits.map((audit) => audit.auditId)).toEqual(["AUD-3", "AUD-2"]);
			expect(body.audits[0].before.length).toBe(4000);
			expect(body.modules).toEqual(["ITEM", "TRANSACTION", "USER"]);
			const filtered = await (await dispatch("/api/audit?module=user&search=pangkat", "GET", bearerHeaders())).json<{ audits: Array<{ auditId: string }> }>();
			expect(filtered.audits.map((audit) => audit.auditId)).toEqual(["AUD-2"]);
		});

		it("is hidden from PEMBANTU_STOR and VIEWER", async () => {
			for (const role of ["PEMBANTU_STOR", "VIEWER"]) {
				vi.restoreAllMocks();
				mockAuthenticatedFetch({ user: activeUser({ role }), auditRows: rows() });
				expect((await dispatch("/api/audit", "GET", bearerHeaders())).status).toBe(403);
			}
		});
	});
});
