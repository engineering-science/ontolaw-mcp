#!/usr/bin/env node
/**
 * Public Ontolaw MCP connector.
 * Speaks MCP only to https://legalarbitrage.win/mcp.
 * Sign-in is OAuth 2.1 + PKCE. The browser returns to this app.
 * MCP revision 2026-07-28 (per-request _meta, server/discover); earlier clients that send initialize still work.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { timingSafeEqual, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createPkcePair } from "./pkce.mjs";

export const VERSION = "0.1.1";
export const LATEST_PROTOCOL = "2026-07-28";
export const CLIENT_ID = "ontolaw-mcp";
export const MCP_ENDPOINT = "https://legalarbitrage.win/mcp";
export const AUTHORIZE_ENDPOINT = "https://legalarbitrage.win/mcp/oauth/authorize";
export const TOKEN_ENDPOINT = "https://legalarbitrage.win/mcp/oauth/token";

const MAX_RESPONSE_BYTES = 1_000_000;
const SESSION_FILE = join(homedir(), ".ontolaw-mcp", "session.json");

class PublicError extends Error {}
class AuthRejected extends Error {}

export function buildAuthorizeUrl({ redirectUri, state, challenge }) {
  const url = new URL(AUTHORIZE_ENDPOINT);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("scope", "mcp");
  url.searchParams.set("resource", MCP_ENDPOINT);
  return url;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function openBrowser(url) {
  if (!url.startsWith(`${AUTHORIZE_ENDPOINT}?`)) {
    throw new PublicError("Refusing to open an unexpected sign-in page.");
  }
  const child = process.platform === "win32"
    ? spawn("rundll32", ["url.dll,FileProtocolHandler", url], { windowsHide: true, stdio: "ignore" })
    : process.platform === "darwin"
      ? spawn("open", [url], { stdio: "ignore" })
      : spawn("xdg-open", [url], { stdio: "ignore" });
  child.unref();
  child.on("error", () => {});
}

function waitForAuthorization({ state, challenge }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let redirectUri = "";
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      fn(value);
    };
    const server = createServer((req, res) => {
      const remote = req.socket.remoteAddress;
      if (remote !== "127.0.0.1" && remote !== "::ffff:127.0.0.1") {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      let url;
      try {
        url = new URL(req.url || "/", "http://127.0.0.1");
      } catch {
        res.writeHead(400);
        res.end("Bad request");
        return;
      }
      if (url.pathname !== "/callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const sentState = url.searchParams.get("state") || "";
      const code = url.searchParams.get("code") || "";
      const oauthError = url.searchParams.get("error") || "";
      if (!safeEqual(sentState, state)) {
        res.writeHead(400, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
        res.end("Sign-in could not be completed.");
        return;
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end("<!doctype html><meta charset=utf-8><title>Ontolaw</title><p>You are signed in. Return to the app that opened this window.</p>", () => {
        if (!redirectUri.startsWith("http://127.0.0.1:") || oauthError || !code) {
          finish(reject, new PublicError("Google sign-in was not completed."));
          return;
        }
        finish(resolve, { code, redirectUri });
      });
    });
    const timer = setTimeout(() => {
      finish(reject, new PublicError("Google sign-in timed out. Try again."));
    }, 300_000);
    server.on("connection", (socket) => {
      if (socket.remoteAddress !== "127.0.0.1" && socket.remoteAddress !== "::ffff:127.0.0.1") socket.destroy();
    });
    server.on("error", () => finish(reject, new PublicError("Could not wait for the sign-in return.")));
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        finish(reject, new PublicError("Could not wait for the sign-in return."));
        return;
      }
      redirectUri = `http://127.0.0.1:${address.port}/callback`;
      const authorize = buildAuthorizeUrl({ redirectUri, state, challenge });
      console.error("Opening your browser to sign in with Google. You will return to this app after login.");
      console.error(authorize.href);
      try {
        openBrowser(authorize.href);
      } catch {
        console.error("The browser did not open. Open the sign-in URL above.");
      }
    });
  });
}

async function login() {
  const { verifier, challenge } = createPkcePair();
  const state = randomBytes(32).toString("base64url");
  const { code, redirectUri } = await waitForAuthorization({ state, challenge });
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: CLIENT_ID,
    code_verifier: verifier,
    resource: MCP_ENDPOINT,
  });
  let response;
  try {
    response = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
        "user-agent": `ontolaw-mcp/${VERSION}`,
      },
      body,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new PublicError("Could not finish Google sign-in. Try again.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new PublicError("Google sign-in was not accepted. Try again.");
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new PublicError("Google sign-in was not accepted. Try again.");
  }
  const accessToken = payload && typeof payload.access_token === "string" ? payload.access_token : "";
  const refreshToken = payload && typeof payload.refresh_token === "string" ? payload.refresh_token : "";
  const expiresIn = payload && Number(payload.expires_in);
  if (!accessToken || payload.token_type !== "Bearer" || !Number.isFinite(expiresIn) || expiresIn < 60) {
    throw new PublicError("Google sign-in was not accepted. Try again.");
  }
  const expiresAt = Date.now() + expiresIn * 1000;
  await saveToken(accessToken, expiresAt, refreshToken);
  return { accessToken, expiresAt, refreshToken };
}

async function refreshSession(refreshToken) {
  if (!refreshToken || refreshToken.length < 20 || refreshToken.length > 4096) return null;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: CLIENT_ID,
    resource: MCP_ENDPOINT,
  });
  try {
    const response = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
        "user-agent": `ontolaw-mcp/${VERSION}`,
      },
      body,
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    const payload = await response.json();
    const accessToken = payload && typeof payload.access_token === "string" ? payload.access_token : "";
    const nextRefresh = payload && typeof payload.refresh_token === "string" ? payload.refresh_token : refreshToken;
    const expiresIn = payload && Number(payload.expires_in);
    if (!accessToken || payload.token_type !== "Bearer" || !Number.isFinite(expiresIn) || expiresIn < 60) {
      return null;
    }
    const expiresAt = Date.now() + expiresIn * 1000;
    await saveToken(accessToken, expiresAt, nextRefresh);
    return { accessToken, expiresAt, refreshToken: nextRefresh };
  } catch {
    return null;
  }
}

async function saveToken(accessToken, expiresAt, refreshToken = "") {
  const dir = join(homedir(), ".ontolaw-mcp");
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `session.${process.pid}.tmp`);
  const data = refreshToken
    ? { access_token: accessToken, expires_at: expiresAt, refresh_token: refreshToken }
    : { access_token: accessToken, expires_at: expiresAt };
  await writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
  await rename(tmp, SESSION_FILE);
  await chmod(SESSION_FILE, 0o600).catch(() => {});
}

async function loadToken() {
  try {
    const parsed = JSON.parse(await readFile(SESSION_FILE, "utf8"));
    if (typeof parsed.access_token !== "string" || typeof parsed.expires_at !== "number") return null;
    if (parsed.access_token.length < 20 || parsed.access_token.length > 4096) return null;
    const refreshToken = typeof parsed.refresh_token === "string" && parsed.refresh_token.length >= 20 && parsed.refresh_token.length <= 4096
      ? parsed.refresh_token
      : "";
    if (parsed.expires_at < Date.now() + 30_000) {
      return refreshToken ? { accessToken: "", expiresAt: 0, refreshToken } : null;
    }
    return { accessToken: parsed.access_token, expiresAt: parsed.expires_at, refreshToken };
  } catch {
    return null;
  }
}

async function clearToken() {
  memoryToken = null;
  await unlink(SESSION_FILE).catch(() => {});
}

let memoryToken = null;
let loginPromise = null;

async function ensureToken(force) {
  if (!force && memoryToken && memoryToken.accessToken && memoryToken.expiresAt > Date.now() + 30_000) {
    return memoryToken.accessToken;
  }
  if (!force) {
    const candidate = memoryToken || await loadToken();
    if (candidate) {
      if (candidate.accessToken && candidate.expiresAt > Date.now() + 30_000) {
        memoryToken = candidate;
        return candidate.accessToken;
      }
      if (candidate.refreshToken) {
        const refreshed = await refreshSession(candidate.refreshToken);
        if (refreshed) {
          memoryToken = refreshed;
          return refreshed.accessToken;
        }
      }
    }
  }
  if (!loginPromise) loginPromise = login().finally(() => { loginPromise = null; });
  const fresh = await loginPromise;
  memoryToken = fresh;
  return fresh.accessToken;
}

let protocolVersion = "";
let sessionId = "";

const META_PROTOCOL = "io.modelcontextprotocol/protocolVersion";
const VERSION_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Header-safe value, or the =?base64?...?= sentinel form from the 2026-07-28 Streamable HTTP binding. */
export function encodeHeaderValue(value) {
  const text = String(value);
  const plain = /^[\x21-\x7E](?:[\x20-\x7E\t]*[\x21-\x7E])?$/.test(text) && !(text.startsWith("=?base64?") && text.endsWith("?="));
  return plain ? text : `=?base64?${Buffer.from(text, "utf8").toString("base64")}?=`;
}

/** The protocol revision a request uses: its own _meta value, else the revision negotiated by initialize. */
export function requestProtocol(message, negotiated = "") {
  const meta = message && message.params && typeof message.params === "object" ? message.params._meta : null;
  const fromMeta = meta && typeof meta === "object" && typeof meta[META_PROTOCOL] === "string" ? meta[META_PROTOCOL].trim() : "";
  if (fromMeta && VERSION_RE.test(fromMeta)) return fromMeta;
  return VERSION_RE.test(negotiated) ? negotiated : "";
}

/** MCP-Protocol-Version, Mcp-Method and Mcp-Name mirror the request body on Streamable HTTP. */
export function mcpHeaders(message, negotiated = "") {
  const headers = {};
  const protocol = requestProtocol(message, negotiated);
  if (protocol) headers["mcp-protocol-version"] = protocol;
  if (typeof message.method === "string") headers["mcp-method"] = encodeHeaderValue(message.method);
  const params = message.params && typeof message.params === "object" ? message.params : {};
  const named = message.method === "tools/call" || message.method === "prompts/get"
    ? params.name
    : message.method === "resources/read" ? params.uri : undefined;
  if (typeof named === "string") headers["mcp-name"] = encodeHeaderValue(named);
  return headers;
}

/** A modern server answers some failures with HTTP 400/404 and a JSON-RPC error body; pass that error through. */
export function rpcErrorFromBody(text, id) {
  try {
    const parsed = JSON.parse(text);
    if (parsed && parsed.jsonrpc === "2.0" && parsed.error && typeof parsed.error.code === "number" && typeof parsed.error.message === "string") {
      return { jsonrpc: "2.0", id: id ?? null, error: { code: parsed.error.code, message: parsed.error.message.slice(0, 500), ...(parsed.error.data !== undefined ? { data: parsed.error.data } : {}) } };
    }
  } catch {
    /* not a JSON-RPC error */
  }
  return null;
}

async function readLimited(response) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => {});
    throw new PublicError("Ontolaw returned a response that is too large.");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new PublicError("Ontolaw returned an unreadable response.");
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => {});
        throw new PublicError("Ontolaw returned a response that is too large.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size).toString("utf8");
}

function jsonFromBody(text, contentType) {
  if ((contentType || "").includes("text/event-stream")) {
    let last = null;
    for (const line of text.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        last = JSON.parse(data);
      } catch {
        /* skip keep-alives */
      }
    }
    return last;
  }
  return JSON.parse(text);
}

async function postMcp(message, token) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    authorization: `Bearer ${token}`,
    "user-agent": `ontolaw-mcp/${VERSION}`,
  };
  Object.assign(headers, mcpHeaders(message, protocolVersion));
  // Sessions exist only in revisions before 2026-07-28.
  if (sessionId && headers["mcp-protocol-version"] !== LATEST_PROTOCOL) headers["mcp-session-id"] = sessionId;
  let response;
  try {
    response = await fetch(MCP_ENDPOINT, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers,
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(180_000),
    });
  } catch {
    throw new PublicError("Could not reach Ontolaw. Check your connection and try again.");
  }
  const nextSession = response.headers.get("mcp-session-id");
  if (nextSession && /^[A-Za-z0-9_-]{1,128}$/.test(nextSession)) sessionId = nextSession;
  if (response.status === 401) {
    await response.body?.cancel().catch(() => {});
    throw new AuthRejected();
  }
  if (response.status === 202) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const text = await readLimited(response);
  if (token && text.includes(token)) {
    throw new PublicError("Ontolaw returned an unreadable response.");
  }
  if (!response.ok) {
    const passed = (response.status === 400 || response.status === 404) && "id" in message ? rpcErrorFromBody(text, message.id) : null;
    if (passed) return passed;
    throw new PublicError(`Ontolaw could not complete this request (HTTP ${response.status}). Try again later.`);
  }
  try {
    return jsonFromBody(text, response.headers.get("content-type") || "");
  } catch {
    throw new PublicError("Ontolaw returned an unreadable response.");
  }
}

async function forwardAuthed(message) {
  const token = await ensureToken(false);
  try {
    return await postMcp(message, token);
  } catch (error) {
    if (!(error instanceof AuthRejected)) throw error;
    await clearToken();
    const next = await ensureToken(true);
    return await postMcp(message, next);
  }
}

async function handleMessage(message) {
  if (!message || typeof message !== "object" || Array.isArray(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    if (message && typeof message === "object" && "id" in message) {
      writeMessage({ jsonrpc: "2.0", id: message.id, error: { code: -32600, message: "Invalid request." } });
    }
    return;
  }
  const response = await forwardAuthed(message);
  if (message.method === "initialize" && response && response.result && typeof response.result.protocolVersion === "string") {
    if (VERSION_RE.test(response.result.protocolVersion)) protocolVersion = response.result.protocolVersion;
  }
  if (!("id" in message) || response == null) return;
  writeMessage(response);
}

class ReadBuffer {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  append(chunk) {
    const next = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    const combined = Buffer.concat([this.buffer, next]);
    if (combined.length > MAX_RESPONSE_BYTES) {
      this.buffer = Buffer.alloc(0);
      throw new PublicError("MCP message is too large.");
    }
    this.buffer = combined;
  }

  readMessage() {
    const index = this.buffer.indexOf(0x0a);
    if (index === -1) return undefined;
    const line = this.buffer.toString("utf8", 0, index).replace(/\r$/, "");
    this.buffer = this.buffer.subarray(index + 1);
    if (!line.trim()) return null;
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  }
}

let tail = Promise.resolve();

function enqueue(message) {
  tail = tail.then(() => handleMessage(message)).catch((error) => {
    const text = error instanceof PublicError
      ? error.message
      : "Ontolaw could not complete this request. Try again.";
    if (message && typeof message === "object" && "id" in message) {
      writeMessage({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: text } });
    } else {
      console.error(text);
    }
  });
}

function invokedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

export async function main() {
  const buffer = new ReadBuffer();
  process.stdin.on("data", (chunk) => {
    try {
      buffer.append(chunk);
    } catch (error) {
      console.error(error instanceof PublicError ? error.message : "MCP message is too large.");
      return;
    }
    while (true) {
      const message = buffer.readMessage();
      if (message === undefined) break;
      if (message) enqueue(message);
    }
  });
  process.stdin.on("end", () => {
    tail.finally(() => process.exit(0));
  });
  console.error(`ontolaw-mcp ${VERSION} connected to ${MCP_ENDPOINT}`);
}

if (invokedDirectly()) {
  main().catch((error) => {
    console.error(error instanceof PublicError ? error.message : "Ontolaw MCP connector stopped.");
    process.exit(1);
  });
}
