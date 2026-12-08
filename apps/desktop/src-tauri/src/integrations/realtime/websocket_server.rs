use super::{PresenceManager, RealtimeEvent};
use crate::integrations::native_messaging::manifest::{
    install_manifests, is_valid_chrome_extension_id,
};
use crate::integrations::native_messaging::{
    stage_selected_context_handoff, ConnectionState, NativeMessage,
};
use crate::sys::loopback_http::{self, LoopbackReadError};
use crate::ui::events::tool_stream::{emit_tool_completed, emit_tool_error, emit_tool_started};
use futures::{
    stream::{SplitSink, SplitStream},
    SinkExt, StreamExt,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;
use tauri::Emitter;
use tauri::Manager;
use tokio::io::AsyncWriteExt;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{Mutex as TokioMutex, RwLock as TokioRwLock, Semaphore};
use tokio_tungstenite::{
    accept_hdr_async_with_config,
    tungstenite::{
        handshake::server::{ErrorResponse, Request, Response},
        protocol::WebSocketConfig,
        Message,
    },
    WebSocketStream,
};

// Limits ─────────────────────────────────────────────────────────
//
// The realtime server binds 127.0.0.1 and accepts ws+http upgrades from
// the Chrome extension and VS Code extension. Without these caps, any local
// process running as the same user could open thousands of unauthenticated
// connections to exhaust file descriptors or heap.
//
// MAX_CONNECTIONS, total simultaneous accepted connections. Beyond this, the
//   accept loop drops new connections at the TCP level (no upgrade).
// PRE_AUTH_DEADLINE, how long a connection has, from accept, to show what it
//   is and authenticate: the first bytes, the WebSocket upgrade and its auth
//   message, or the whole /pair request. A failed sign-in closes only its own
//   connection. Every client reaches this listener from 127.0.0.1, so a
//   lockout keyed on the source address would shut the real clients out
//   along with whoever failed.
// MAX_WS_MESSAGE_SIZE, caps a single WS frame so a malicious / buggy peer
//   cannot force the server to buffer 64 MiB before validating.
const MAX_CONNECTIONS: usize = 32;
const PRE_AUTH_DEADLINE: Duration = Duration::from_secs(5);
const MAX_WS_MESSAGE_SIZE: usize = 4 * 1024 * 1024;
const MAX_PAIR_HEAD_BYTES: usize = 8 * 1024;
const MAX_PAIR_BODY_BYTES: usize = 4 * 1024;

#[derive(serde::Deserialize)]
struct PairRequestBody {
    #[serde(rename = "extensionId")]
    extension_id: Option<String>,
}

#[derive(serde::Deserialize)]
struct PairConfirmBody {
    #[serde(rename = "requestId")]
    request_id: Option<String>,
    code: Option<String>,
}

fn http_request_body(raw_request: &str) -> Result<&str, String> {
    let Some((headers, body)) = raw_request.split_once("\r\n\r\n") else {
        return Ok("");
    };

    let content_length = headers
        .lines()
        .find_map(|line| {
            let (name, value) = line.split_once(':')?;
            if name.eq_ignore_ascii_case("content-length") {
                value.trim().parse::<usize>().ok()
            } else {
                None
            }
        })
        .unwrap_or(0);

    if content_length == 0 || body.trim().is_empty() {
        return Ok("");
    }

    if body.len() < content_length {
        return Err("Pairing request body was truncated".to_string());
    }

    body.get(..content_length)
        .ok_or_else(|| "Pairing request body was not valid UTF-8".to_string())
}

fn parse_pair_extension_id(raw_request: &str) -> Result<Option<String>, String> {
    let body = http_request_body(raw_request)?;
    if body.is_empty() {
        return Ok(None);
    }

    let parsed: PairRequestBody =
        serde_json::from_str(body).map_err(|e| format!("Invalid pairing JSON: {}", e))?;

    let Some(extension_id) = parsed.extension_id.map(|value| value.trim().to_string()) else {
        return Ok(None);
    };

    if !is_valid_chrome_extension_id(&extension_id) {
        return Err("Invalid Chrome extension ID".to_string());
    }

    Ok(Some(extension_id))
}

// ── Pairing handshake: Desktop-displayed, user-confirmed short code ───────────
//
// `/pair/request` mints nothing and installs nothing. It parks a short code in
// memory and hands the caller only an opaque request id; the code is delivered
// exclusively to the Desktop's own UI. `/pair/confirm` requires that code back,
// so a caller that can reach the loopback port but cannot see the Desktop
// screen has no way to complete the handshake.

const PAIR_CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PAIR_CODE_LEN: usize = 8;
const PAIR_REQUEST_TTL: Duration = Duration::from_secs(120);
const MAX_PENDING_PAIR_REQUESTS: usize = 8;
const MAX_PAIR_CONFIRM_ATTEMPTS: u32 = 3;

struct PendingPairRequest {
    extension_id: String,
    code: String,
    created_at: Instant,
    failed_attempts: u32,
}

type PendingPairRequests = Arc<TokioMutex<HashMap<String, PendingPairRequest>>>;

#[derive(Clone)]
struct PairEndpointState {
    pair_token: Arc<TokioRwLock<String>>,
    bridge_token: Arc<TokioRwLock<String>>,
    pending: PendingPairRequests,
    app_handle: Option<tauri::AppHandle>,
}

#[derive(Clone, serde::Serialize)]
pub struct PairRequestPrompt {
    #[serde(rename = "requestId")]
    pub request_id: String,
    #[serde(rename = "extensionId")]
    pub extension_id: String,
    pub code: String,
    #[serde(rename = "expiresInMs")]
    pub expires_in_ms: u64,
}

fn random_hex(byte_len: usize) -> String {
    use rand::RngCore;
    let mut bytes = vec![0u8; byte_len];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

fn generate_pair_code() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; PAIR_CODE_LEN];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes
        .iter()
        .map(|byte| PAIR_CODE_ALPHABET[*byte as usize % PAIR_CODE_ALPHABET.len()] as char)
        .collect()
}

fn normalize_pair_code(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

fn pair_code_matches(supplied: &str, expected: &str) -> bool {
    supplied.len() == expected.len() && bool::from(supplied.as_bytes().ct_eq(expected.as_bytes()))
}

fn drop_expired_pair_requests(pending: &mut HashMap<String, PendingPairRequest>, now: Instant) {
    pending.retain(|_, request| now.duration_since(request.created_at) < PAIR_REQUEST_TTL);
}

async fn open_pair_request(
    pending: &PendingPairRequests,
    extension_id: String,
) -> Result<PairRequestPrompt, String> {
    let mut requests = pending.lock().await;
    let now = Instant::now();
    drop_expired_pair_requests(&mut requests, now);

    if requests.len() >= MAX_PENDING_PAIR_REQUESTS {
        return Err("Too many pending pairing requests".to_string());
    }

    let request_id = random_hex(16);
    let code = generate_pair_code();
    requests.insert(
        request_id.clone(),
        PendingPairRequest {
            extension_id: extension_id.clone(),
            code: code.clone(),
            created_at: now,
            failed_attempts: 0,
        },
    );

    Ok(PairRequestPrompt {
        request_id,
        extension_id,
        code,
        expires_in_ms: PAIR_REQUEST_TTL.as_millis() as u64,
    })
}

async fn take_confirmed_pair_request(
    pending: &PendingPairRequests,
    request_id: &str,
    supplied_code: &str,
) -> Result<String, String> {
    let mut requests = pending.lock().await;
    drop_expired_pair_requests(&mut requests, Instant::now());

    let Some(request) = requests.get_mut(request_id) else {
        return Err("Unknown or expired pairing request".to_string());
    };

    if !pair_code_matches(&normalize_pair_code(supplied_code), &request.code) {
        request.failed_attempts += 1;
        let attempts_exhausted = request.failed_attempts >= MAX_PAIR_CONFIRM_ATTEMPTS;
        if attempts_exhausted {
            requests.remove(request_id);
        }
        return Err("Pairing code did not match".to_string());
    }

    Ok(requests
        .remove(request_id)
        .map(|request| request.extension_id)
        .unwrap_or_default())
}

fn request_header<'a>(raw_request: &'a str, header_name: &str) -> Option<&'a str> {
    let headers = raw_request
        .split_once("\r\n\r\n")
        .map(|(headers, _)| headers)
        .unwrap_or(raw_request);

    headers.lines().skip(1).find_map(|line| {
        let (name, value) = line.split_once(':')?;
        if name.eq_ignore_ascii_case(header_name) {
            Some(value.trim())
        } else {
            None
        }
    })
}

fn is_pair_manifest_install_authorized(raw_request: &str, local_bridge_secret: &str) -> bool {
    let Some(sent_token) = request_header(raw_request, "x-bridge-token") else {
        return false;
    };

    !local_bridge_secret.is_empty()
        && sent_token.len() == local_bridge_secret.len()
        && bool::from(sent_token.as_bytes().ct_eq(local_bridge_secret.as_bytes()))
}

// WebSocket Origin allow-list.
//
// Any WebSocket from a non-allowed origin is rejected at the HTTP-upgrade
// phase, before any application data is exchanged.  Allowed origins:
//
//   • chrome-extension://..., Chrome/Chromium extension (any ID)
//   • vscode-webview://..., VS Code webview panel
//   • vscode-file://..., VS Code file-based webview
//   • no Origin header, a native client (not a browser page)
//   • http(s)://localhost[:port], localhost (dev tools, Electron)
//   • http(s)://127.0.0.1[:port], loopback IPv4
//   • http(s)://[::1][:port], loopback IPv6
//
// HTTP/HTTPS pages from arbitrary domains are always rejected, and so is the
// literal `null`: a browser sends it for an opaque origin such as a sandboxed
// iframe or a `file:` page, which is a web page, not one of the clients above.
//
// B3 fix: the previous implementation used `origin.starts_with("http://localhost")`
// which silently accepted `http://localhost.attacker.com`. We now require the
// host component (after the scheme + `://`) to *equal* one of the allowed
// values (modulo an optional `:port` suffix) so prefix attacks are closed.
fn is_origin_allowed(origin: Option<&str>) -> bool {
    let Some(origin) = origin else {
        // No Origin header: a native client, not a browser page.
        return true;
    };
    if origin.starts_with("chrome-extension://")
        || origin.starts_with("vscode-webview://")
        || origin.starts_with("vscode-file://")
    {
        return true;
    }
    // For http(s) origins we must compare the *host* exactly, not the prefix.
    // Origin headers are of the form `http(s)://host[:port]` (no path / no query).
    let rest = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"));
    let Some(rest) = rest else {
        return false;
    };
    // Strip optional :port. IPv6 origins are bracketed: `[::1]:8080` -> host `[::1]`.
    let host = if let Some(stripped) = rest.strip_prefix('[') {
        // IPv6: host runs through the closing ']'. `stripped` does NOT
        // include the leading `[`, so the `]` index in `stripped` is offset
        // by 1 relative to `rest`, and we want to keep BOTH brackets.
        match stripped.find(']') {
            Some(end) => &rest[..end + 2], // +1 for `[`, +1 for `]`
            None => return false,
        }
    } else {
        // IPv4 / DNS host: host runs until the first ':' or end.
        match rest.find(':') {
            Some(end) => &rest[..end],
            None => rest,
        }
    };
    matches!(host, "localhost" | "127.0.0.1" | "[::1]")
}

// ─────────────────────────────────────────────────────────────────────────────

pub struct WebSocketClient {
    pub id: String,
    pub user_id: Option<String>,
    pub team_id: Option<String>,
    /// The resource this client is currently interacting with (e.g. typing in)
    pub current_resource: Option<String>,
}

pub struct RealtimeServer {
    clients: Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
    senders: Arc<TokioMutex<HashMap<String, SplitSink<WebSocketStream<TcpStream>, Message>>>>,
    presence: Arc<PresenceManager>,
    /// B6 fix: live IPC token guarded by an `Arc<RwLock<String>>` so
    /// `bridge_rotate_token` can swap the value at runtime and new
    /// connections immediately authenticate against the rotated value.
    /// Existing connections keep the snapshot they captured at handshake.
    token: Arc<TokioRwLock<String>>,
    app_handle: Option<tauri::AppHandle>,
    /// Caps simultaneous accepted connections at MAX_CONNECTIONS.
    connection_semaphore: Arc<Semaphore>,
    /// E2 fix: token issued by POST /pair and stored for subsequent
    /// X-Bridge-Token validation. Empty string means no pairing has occurred.
    pair_token: Arc<TokioRwLock<String>>,
    pending_pair_requests: PendingPairRequests,
}

impl RealtimeServer {
    pub fn new(
        presence: Arc<PresenceManager>,
        token: Arc<TokioRwLock<String>>,
        app_handle: Option<tauri::AppHandle>,
    ) -> Self {
        Self {
            clients: Arc::new(TokioMutex::new(HashMap::new())),
            senders: Arc::new(TokioMutex::new(HashMap::new())),
            presence,
            token,
            app_handle,
            connection_semaphore: Arc::new(Semaphore::new(MAX_CONNECTIONS)),
            pair_token: Arc::new(TokioRwLock::new(String::new())),
            pending_pair_requests: Arc::new(TokioMutex::new(HashMap::new())),
        }
    }

    /// Pairing requests awaiting the user's confirmation, newest first. The
    /// short code is included: this is the Desktop UI's own read of the value
    /// it must display, and it is the only channel that ever carries the code.
    pub async fn pending_pair_requests(&self) -> Vec<PairRequestPrompt> {
        let mut requests = self.pending_pair_requests.lock().await;
        let now = Instant::now();
        drop_expired_pair_requests(&mut requests, now);

        let mut prompts: Vec<(Instant, PairRequestPrompt)> = requests
            .iter()
            .map(|(request_id, request)| {
                let remaining =
                    PAIR_REQUEST_TTL.saturating_sub(now.duration_since(request.created_at));
                (
                    request.created_at,
                    PairRequestPrompt {
                        request_id: request_id.clone(),
                        extension_id: request.extension_id.clone(),
                        code: request.code.clone(),
                        expires_in_ms: remaining.as_millis() as u64,
                    },
                )
            })
            .collect();
        prompts.sort_by_key(|a| std::cmp::Reverse(a.0));
        prompts.into_iter().map(|(_, prompt)| prompt).collect()
    }

    /// Drop a pending pairing request the user denied. Returns true if a
    /// request was actually removed.
    pub async fn cancel_pair_request(&self, request_id: &str) -> bool {
        self.pending_pair_requests
            .lock()
            .await
            .remove(request_id)
            .is_some()
    }

    /// Report whether an authenticated realtime client is connected for the
    /// exact protocol user id. Used by bridge diagnostics; listening on the
    /// port alone is not evidence that the VS Code extension connected.
    pub async fn has_authenticated_user(&self, user_id: &str) -> bool {
        self.clients
            .lock()
            .await
            .values()
            .any(|client| client.user_id.as_deref() == Some(user_id))
    }

    pub async fn start(&self, port: u16) -> Result<(), Box<dyn std::error::Error>> {
        let addr = format!("127.0.0.1:{}", port);
        let listener = TcpListener::bind(&addr).await?;

        tracing::info!(
            "WebSocket server listening on {} (max {} concurrent connections)",
            addr,
            MAX_CONNECTIONS
        );

        self.serve(listener).await;
        Ok(())
    }

    /// Accepts connections forever. Nothing here waits on a peer: each
    /// connection is read in its own task, so a client that connects and
    /// sends nothing holds one permit until its deadline, never the loop.
    async fn serve(&self, listener: TcpListener) {
        loop {
            match listener.accept().await {
                Ok((stream, peer)) => {
                    // Cap simultaneous connections. `try_acquire_owned`
                    // is non-blocking, when the cap is reached we drop the
                    // connection at the TCP layer rather than queue it (queueing
                    // would still consume the FD and let an attacker hold it
                    // indefinitely).
                    let permit = match self.connection_semaphore.clone().try_acquire_owned() {
                        Ok(permit) => permit,
                        Err(_) => {
                            tracing::warn!(
                                "SEV-DESK-01: rejecting connection from {}, connection cap of {} reached",
                                peer,
                                MAX_CONNECTIONS
                            );
                            // Dropping `stream` closes the TCP socket cleanly.
                            drop(stream);
                            continue;
                        }
                    };

                    let clients = self.clients.clone();
                    let senders = self.senders.clone();
                    let presence = self.presence.clone();
                    // B6 fix: snapshot the live token at spawn time. Connections
                    // authenticate against whatever value `bridge_rotate_token`
                    // last wrote; in-flight handshakes captured at this point
                    // keep their snapshot for the duration of the handshake.
                    let token = self.token.read().await.clone();
                    let app_handle = self.app_handle.clone();
                    let pair_endpoint = PairEndpointState {
                        pair_token: self.pair_token.clone(),
                        bridge_token: self.token.clone(),
                        pending: self.pending_pair_requests.clone(),
                        app_handle: self.app_handle.clone(),
                    };

                    tokio::spawn(async move {
                        // The permit is held for the entire connection lifetime;
                        // drop on task exit releases it for the next connection.
                        let _permit = permit;
                        let deadline = tokio::time::Instant::now() + PRE_AUTH_DEADLINE;

                        // E2 fix: dual-protocol dispatch. Peek the first bytes to
                        // distinguish a plain HTTP request (POST /pair) from a
                        // WebSocket upgrade (begins with "GET "). The peek does NOT
                        // consume bytes, so the WS upgrade path sees a pristine stream.
                        let mut peek_buf = [0u8; 8];
                        let peek_len =
                            match tokio::time::timeout_at(deadline, stream.peek(&mut peek_buf))
                                .await
                            {
                                Ok(Ok(n)) => n,
                                Ok(Err(e)) => {
                                    tracing::debug!(
                                        "Peek failed on new connection from {}: {}",
                                        peer,
                                        e
                                    );
                                    return;
                                }
                                Err(_) => {
                                    tracing::debug!(
                                        "Connection from {} sent nothing before its deadline",
                                        peer
                                    );
                                    return;
                                }
                            };

                        let is_plain_http = peek_len >= 5 && &peek_buf[..5] == b"POST "; // utf8-safe: [u8] not &str

                        if is_plain_http {
                            // Route plain HTTP POST /pair* to the pairing handler.
                            Self::handle_http_pair(stream, peer, pair_endpoint, deadline).await;
                        } else if let Err(e) = Self::handle_connection_wrapper(
                            stream, peer, clients, senders, presence, token, app_handle, deadline,
                        )
                        .await
                        {
                            tracing::error!("Connection error: {}", e);
                        }
                    });
                }
                Err(e) => {
                    tracing::error!("Failed to accept connection: {}", e);
                }
            }
        }
    }

    // ── E2: HTTP /pair handler ────────────────────────────────────────────────
    //
    // Accepts POST /pair from loopback only. Reads the minimal HTTP/1.1 framing
    // (headers until \r\n\r\n, then Content-Length body bytes), validates the
    // path, generates a 32-byte random token, stores it in the shared pair_token
    // lock, and returns {"token":"…","fingerprint":"…"} as JSON.
    //
    // If the request asks to install/refresh a native messaging manifest for
    // an extension ID, it must include X-Bridge-Token matching the desktop
    // bridge secret (the `.ipc_token` value, readable only through the Tauri
    // UI or the 0600 file). The pair token this endpoint mints must
    // never authorize the install, a caller could obtain one by posting an
    // empty body, making the credential self-issuing and letting any local
    // page or process add an attacker-controlled extension ID to the native
    // host manifest.
    //
    // Calling /pair a second time ROTATES the token (idempotent success, new value).
    // Non-loopback source IPs and wrong paths both receive 403 / 404 respectively.

    async fn handle_http_pair(
        stream: TcpStream,
        peer: SocketAddr,
        state: PairEndpointState,
        deadline: tokio::time::Instant,
    ) {
        Self::handle_http_pair_with(stream, peer, state, deadline, |extension_id| {
            install_manifests(extension_id)
                .map(|paths| paths.len())
                .map_err(|error| error.to_string())
        })
        .await
    }

    async fn write_http(stream: &mut TcpStream, status: &str, content_type: &str, body: &str) {
        let response = format!(
            "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            status,
            content_type,
            body.len(),
            body
        );
        let _ = stream.write_all(response.as_bytes()).await;
        let _ = stream.shutdown().await;
    }

    async fn write_http_json(stream: &mut TcpStream, status: &str, body: &str) {
        let response = format!(
            "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n{}",
            status,
            body.len(),
            body
        );
        let _ = stream.write_all(response.as_bytes()).await;
        let _ = stream.shutdown().await;
    }

    async fn handle_http_pair_with<F>(
        mut stream: TcpStream,
        peer: SocketAddr,
        state: PairEndpointState,
        deadline: tokio::time::Instant,
        install: F,
    ) where
        F: Fn(Option<&str>) -> Result<usize, String>,
    {
        // Loopback-only: reject any non-127.0.0.1 source immediately.
        if !peer.ip().is_loopback() {
            tracing::warn!("E2: /pair rejected from non-loopback source {}", peer);
            Self::write_http(&mut stream, "403 Forbidden", "text/plain", "Forbidden").await;
            return;
        }

        // The head first: the route, the Origin and, for the legacy route, the
        // bridge secret are all judged before any of the body is read.
        let (head, early_body) = match tokio::time::timeout_at(
            deadline,
            loopback_http::read_head(&mut stream, MAX_PAIR_HEAD_BYTES),
        )
        .await
        {
            Ok(Ok(read)) => read,
            Ok(Err(LoopbackReadError::HeadTooLarge)) => {
                Self::write_http(
                    &mut stream,
                    "431 Request Header Fields Too Large",
                    "text/plain",
                    "Request headers too large",
                )
                .await;
                return;
            }
            Ok(Err(_)) => return,
            Err(_) => {
                Self::write_http(
                    &mut stream,
                    "408 Request Timeout",
                    "text/plain",
                    "Timed out",
                )
                .await;
                return;
            }
        };

        let first_line = head.lines().next().unwrap_or("");
        let parts: Vec<&str> = first_line.splitn(3, ' ').collect();
        let method = parts.first().copied().unwrap_or("");
        let path = parts.get(1).copied().unwrap_or("");
        let path_no_query = path.split('?').next().unwrap_or(path);

        let is_known_route = matches!(path_no_query, "/pair" | "/pair/request" | "/pair/confirm");
        if method != "POST" || !is_known_route {
            let body = format!("Not found: {} {}", method, path_no_query);
            Self::write_http(&mut stream, "404 Not Found", "text/plain", &body).await;
            return;
        }

        // CSRF guard: reject cross-site Origins. Loopback-only is NOT enough, the
        // browser is on loopback, so any web page can fetch() this port. A legit
        // pairing request comes from an extension (chrome-extension://,
        // vscode-webview://) or a native client (no Origin); a web origin
        // (https://evil.com, or `null` from a sandboxed frame) must not be able
        // to rotate or read the pair token.
        let origin = loopback_http::header(&head, "origin");
        if !is_origin_allowed(origin) {
            tracing::warn!("E2: /pair rejected, disallowed Origin {:?}", origin);
            Self::write_http(&mut stream, "403 Forbidden", "text/plain", "Forbidden").await;
            return;
        }

        // The legacy route answers only a caller holding the desktop bridge
        // secret. The code handshake (/pair/request, /pair/confirm) is the way
        // to pair without it; nothing in Desktop reads the token this route mints.
        if path_no_query == "/pair" {
            let local_bridge_secret = state.bridge_token.read().await.clone();
            if !is_pair_manifest_install_authorized(&head, &local_bridge_secret) {
                tracing::warn!(
                    "/pair rejected, X-Bridge-Token did not match the desktop bridge secret"
                );
                Self::write_http(
                    &mut stream,
                    "401 Unauthorized",
                    "text/plain",
                    "Unauthorized manifest install",
                )
                .await;
                return;
            }
        }

        let Some(content_length) = loopback_http::content_length(&head) else {
            Self::write_http(
                &mut stream,
                "400 Bad Request",
                "text/plain",
                "Send one Content-Length; chunked bodies are not accepted",
            )
            .await;
            return;
        };
        let body = match tokio::time::timeout_at(
            deadline,
            loopback_http::read_body(&mut stream, early_body, content_length, MAX_PAIR_BODY_BYTES),
        )
        .await
        {
            Ok(Ok(body)) => body,
            Ok(Err(LoopbackReadError::BodyTooLarge)) => {
                Self::write_http(
                    &mut stream,
                    "413 Payload Too Large",
                    "text/plain",
                    "Pairing request body too large",
                )
                .await;
                return;
            }
            Ok(Err(_)) => {
                Self::write_http(
                    &mut stream,
                    "400 Bad Request",
                    "text/plain",
                    "Pairing request body was truncated",
                )
                .await;
                return;
            }
            Err(_) => {
                Self::write_http(
                    &mut stream,
                    "408 Request Timeout",
                    "text/plain",
                    "Timed out",
                )
                .await;
                return;
            }
        };
        let Ok(body) = std::str::from_utf8(&body) else {
            Self::write_http(&mut stream, "400 Bad Request", "text/plain", "Bad Request").await;
            return;
        };
        let request = format!("{head}\r\n\r\n{body}");
        let header_section = request.as_str();

        match path_no_query {
            "/pair/request" => {
                Self::handle_pair_request_route(&mut stream, header_section, &state).await
            }
            "/pair/confirm" => {
                Self::handle_pair_confirm_route(&mut stream, header_section, &state, install).await
            }
            _ => Self::handle_pair_legacy_route(&mut stream, header_section, &state, install).await,
        }
    }

    async fn handle_pair_request_route(
        stream: &mut TcpStream,
        header_section: &str,
        state: &PairEndpointState,
    ) {
        let extension_id = match parse_pair_extension_id(header_section) {
            Ok(Some(extension_id)) => extension_id,
            Ok(None) => {
                Self::write_http(
                    stream,
                    "400 Bad Request",
                    "text/plain",
                    "extensionId is required",
                )
                .await;
                return;
            }
            Err(error) => {
                Self::write_http(stream, "400 Bad Request", "text/plain", &error).await;
                return;
            }
        };

        let prompt = match open_pair_request(&state.pending, extension_id).await {
            Ok(prompt) => prompt,
            Err(error) => {
                Self::write_http(stream, "429 Too Many Requests", "text/plain", &error).await;
                return;
            }
        };

        if let Some(app_handle) = state.app_handle.as_ref() {
            let _ = app_handle.emit("bridge:pair-request", &prompt);
        }

        tracing::info!(
            "/pair/request parked a confirmation code for extension {} (request {})",
            prompt.extension_id,
            prompt.request_id
        );

        // The code is deliberately absent: it reaches the user through the
        // Desktop UI only, so reaching this port is not enough to pair.
        let body = serde_json::json!({
            "requestId": prompt.request_id,
            "expiresInMs": prompt.expires_in_ms,
            "codeLength": PAIR_CODE_LEN,
        })
        .to_string();
        Self::write_http_json(stream, "200 OK", &body).await;
    }

    async fn handle_pair_confirm_route<F>(
        stream: &mut TcpStream,
        header_section: &str,
        state: &PairEndpointState,
        install: F,
    ) where
        F: Fn(Option<&str>) -> Result<usize, String>,
    {
        let body = match http_request_body(header_section) {
            Ok(body) => body,
            Err(error) => {
                Self::write_http(stream, "400 Bad Request", "text/plain", &error).await;
                return;
            }
        };

        let parsed: PairConfirmBody = match serde_json::from_str(body) {
            Ok(parsed) => parsed,
            Err(error) => {
                let message = format!("Invalid pairing JSON: {}", error);
                Self::write_http(stream, "400 Bad Request", "text/plain", &message).await;
                return;
            }
        };

        let (Some(request_id), Some(code)) = (parsed.request_id, parsed.code) else {
            Self::write_http(
                stream,
                "400 Bad Request",
                "text/plain",
                "requestId and code are required",
            )
            .await;
            return;
        };

        let extension_id =
            match take_confirmed_pair_request(&state.pending, request_id.trim(), &code).await {
                Ok(extension_id) => extension_id,
                Err(error) => {
                    tracing::warn!("/pair/confirm rejected, {}", error);
                    Self::write_http(stream, "401 Unauthorized", "text/plain", &error).await;
                    return;
                }
            };

        match install(Some(&extension_id)) {
            Ok(installed_locations) => {
                tracing::info!(
                    "/pair/confirm installed the native messaging manifest for extension {} at {} location(s)",
                    extension_id,
                    installed_locations
                );
            }
            Err(error) => {
                tracing::warn!(
                    "/pair/confirm could not install the manifest for extension {}: {}",
                    extension_id,
                    error
                );
                Self::write_http(
                    stream,
                    "500 Internal Server Error",
                    "text/plain",
                    "Could not install the native messaging manifest",
                )
                .await;
                return;
            }
        }

        let new_token = random_hex(32);
        let fingerprint = new_token[..8].to_string();
        *state.pair_token.write().await = new_token.clone();

        if let Some(app_handle) = state.app_handle.as_ref() {
            let _ = app_handle.emit("bridge:pair-request-confirmed", &request_id);
        }

        let body = serde_json::json!({
            "token": new_token,
            "fingerprint": fingerprint,
            "nativeHostManifestInstalled": true,
        })
        .to_string();
        Self::write_http_json(stream, "200 OK", &body).await;
    }

    async fn handle_pair_legacy_route<F>(
        stream: &mut TcpStream,
        header_section: &str,
        state: &PairEndpointState,
        install: F,
    ) where
        F: Fn(Option<&str>) -> Result<usize, String>,
    {
        // The caller's bridge secret was checked from the head, before the body
        // was read (`handle_http_pair_with`).
        let extension_id = match parse_pair_extension_id(header_section) {
            Ok(extension_id) => extension_id,
            Err(error) => {
                Self::write_http(stream, "400 Bad Request", "text/plain", &error).await;
                return;
            }
        };

        let native_host_manifest_installed = if let Some(extension_id) = extension_id.as_deref() {
            match install(Some(extension_id)) {
                Ok(installed_locations) => {
                    tracing::info!(
                        "E2: /pair refreshed native messaging manifest for extension {} at {} location(s)",
                        extension_id,
                        installed_locations
                    );
                    true
                }
                Err(error) => {
                    tracing::warn!(
                        "E2: /pair could not refresh native messaging manifest for extension {}: {}",
                        extension_id,
                        error
                    );
                    false
                }
            }
        } else {
            false
        };

        let new_token = random_hex(32);
        let fingerprint = new_token[..8].to_string();

        *state.pair_token.write().await = new_token.clone();

        tracing::info!(
            "E2: /pair issued new token with fingerprint {}",
            fingerprint
        );

        let body = serde_json::json!({
            "token": new_token,
            "fingerprint": fingerprint,
            "nativeHostManifestInstalled": native_host_manifest_installed,
        })
        .to_string();
        Self::write_http_json(stream, "200 OK", &body).await;
    }
    // ─────────────────────────────────────────────────────────────────────────

    async fn handle_connection_wrapper(
        stream: TcpStream,
        peer: SocketAddr,
        clients: Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
        senders: Arc<TokioMutex<HashMap<String, SplitSink<WebSocketStream<TcpStream>, Message>>>>,
        presence: Arc<PresenceManager>,
        token: String,
        app_handle: Option<tauri::AppHandle>,
        deadline: tokio::time::Instant,
    ) -> Result<(), Box<dyn std::error::Error>> {
        // `accept_hdr_async_with_config` lets us inspect the HTTP upgrade request
        // before the connection is established AND cap per-frame size.
        #[allow(
            clippy::result_large_err,
            reason = "tungstenite handshake callbacks require ErrorResponse by value"
        )]
        let callback = |request: &Request, response: Response| -> Result<Response, ErrorResponse> {
            let origin = request
                .headers()
                .get("origin")
                .and_then(|v| v.to_str().ok());

            if !is_origin_allowed(origin) {
                tracing::warn!(
                    "WebSocket upgrade rejected from disallowed origin: {:?}",
                    origin
                );
                let rejected = origin.unwrap_or("<none>").to_string();
                // We can't capture `rejected_origin` here due to borrow rules,
                // so we embed the rejection in the error response reason phrase.
                let _ = rejected; // used via tracing above
                let err_response = ErrorResponse::new(Some("Origin not allowed".to_string()));
                return Err(err_response);
            }
            Ok(response)
        };

        // Bound per-frame size. tungstenite default is 64 MiB;
        // none of our valid messages are anywhere near 4 MiB. A peer that
        // sends a frame above this gets disconnected at the protocol layer
        // before any deserialisation runs.
        let ws_config = WebSocketConfig {
            max_message_size: Some(MAX_WS_MESSAGE_SIZE),
            max_frame_size: Some(MAX_WS_MESSAGE_SIZE),
            ..Default::default()
        };

        let ws_stream = match tokio::time::timeout_at(
            deadline,
            accept_hdr_async_with_config(stream, callback, Some(ws_config)),
        )
        .await
        {
            Ok(Ok(ws)) => ws,
            Ok(Err(e)) => {
                tracing::warn!(
                    "WebSocket handshake failed (origin check or protocol error): {}",
                    e
                );
                return Ok(()); // connection is already closed; not an error we need to propagate
            }
            Err(_) => {
                tracing::debug!("WebSocket upgrade from {} did not finish in time", peer);
                return Ok(());
            }
        };

        // The same deadline bounds the auth message inside `handle_connection`,
        // so a client that upgrades and never authenticates is closed then.
        Self::handle_connection(
            ws_stream, peer, clients, senders, presence, token, app_handle, deadline,
        )
        .await;
        Ok(())
    }

    async fn handle_connection(
        mut ws_stream: WebSocketStream<TcpStream>,
        peer: SocketAddr,
        clients: Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
        senders: Arc<TokioMutex<HashMap<String, SplitSink<WebSocketStream<TcpStream>, Message>>>>,
        presence: Arc<PresenceManager>,
        token: String,
        app_handle: Option<tauri::AppHandle>,
        deadline: tokio::time::Instant,
    ) {
        // Enforce Authentication
        tracing::debug!("Waiting for authentication...");
        let mut user_id_from_auth: Option<String> = None;
        let mut team_id_from_auth: Option<String> = None;

        let first_msg = tokio::time::timeout_at(deadline, ws_stream.next()).await;
        let auth_failure_reason = if let Ok(Some(Ok(Message::Text(text)))) = first_msg {
            if let Ok(RealtimeEvent::Authenticate {
                user_id,
                team_id,
                token: auth_token,
            }) = serde_json::from_str::<RealtimeEvent>(&text)
            {
                if let Some(sent_token) = auth_token {
                    if sent_token.len() == token.len()
                        && bool::from(sent_token.as_bytes().ct_eq(token.as_bytes()))
                    {
                        user_id_from_auth = Some(user_id);
                        team_id_from_auth = team_id;
                        tracing::info!(
                            "Authentication successful for user: {:?}",
                            user_id_from_auth
                        );
                        None
                    } else {
                        tracing::warn!("Authentication failed: Invalid token");
                        Some("Invalid authentication token for realtime websocket".to_string())
                    }
                } else {
                    tracing::warn!("Authentication failed: Missing token");
                    Some("Missing authentication token for realtime websocket".to_string())
                }
            } else {
                tracing::warn!("Authentication failed: Invalid event format");
                Some("Invalid authentication event format".to_string())
            }
        } else {
            // Connection closed, non-text message received, or the pre-auth deadline passed.
            Some("Realtime websocket closed or timed out before authentication".to_string())
        };

        if let Some(reason) = auth_failure_reason {
            // Only this connection is closed. Every client shares 127.0.0.1,
            // so counting failures against the address would let any local
            // process shut the real clients out.
            if let Ok(auth_error_message) =
                serde_json::to_string(&RealtimeEvent::AuthenticationFailed {
                    reason: reason.clone(),
                })
            {
                let _ = ws_stream.send(Message::Text(auth_error_message)).await;
            }
            let _ = ws_stream.close(None).await;
            tracing::warn!(
                "Connection closed due to authentication failure from {}: {}",
                peer,
                reason
            );
            return;
        }

        if let Some(user_id) = &user_id_from_auth {
            if let Ok(auth_ok_message) = serde_json::to_string(&RealtimeEvent::Authenticated {
                user_id: user_id.clone(),
            }) {
                if let Err(e) = ws_stream.send(Message::Text(auth_ok_message)).await {
                    tracing::warn!("Failed to send realtime auth acknowledgement: {}", e);
                }
            }
        }

        let (sender, receiver) = ws_stream.split();
        let client_id = uuid::Uuid::new_v4().to_string();

        {
            let mut clients_lock = clients.lock().await;
            clients_lock.insert(
                client_id.clone(),
                WebSocketClient {
                    id: client_id.clone(),
                    user_id: user_id_from_auth,
                    team_id: team_id_from_auth,
                    current_resource: None,
                },
            );
        }

        {
            let mut senders_lock = senders.lock().await;
            senders_lock.insert(client_id.clone(), sender);
        }

        Self::handle_messages(
            receiver,
            &client_id,
            &clients,
            &senders,
            &presence,
            app_handle.as_ref(),
        )
        .await;

        {
            let mut clients_lock = clients.lock().await;
            if let Some(client) = clients_lock.get(&client_id) {
                if let Some(user_id) = &client.user_id {
                    presence.set_offline(user_id).await;
                }
            }
            clients_lock.remove(&client_id);
        }

        {
            let mut senders_lock = senders.lock().await;
            senders_lock.remove(&client_id);
        }

        tracing::info!("Client disconnected: {}", client_id);
    }

    async fn handle_messages(
        mut receiver: SplitStream<WebSocketStream<TcpStream>>,
        client_id: &str,
        clients: &Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
        senders: &Arc<TokioMutex<HashMap<String, SplitSink<WebSocketStream<TcpStream>, Message>>>>,
        presence: &Arc<PresenceManager>,
        app_handle: Option<&tauri::AppHandle>,
    ) {
        while let Some(Ok(msg)) = receiver.next().await {
            if let Message::Text(text) = msg {
                if let Ok(event) = serde_json::from_str::<RealtimeEvent>(&text) {
                    Self::handle_event(event, client_id, clients, senders, presence, app_handle)
                        .await;
                }
            }
        }
    }

    async fn handle_event(
        event: RealtimeEvent,
        client_id: &str,
        clients: &Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
        senders: &Arc<TokioMutex<HashMap<String, SplitSink<WebSocketStream<TcpStream>, Message>>>>,
        presence: &Arc<PresenceManager>,
        app_handle: Option<&tauri::AppHandle>,
    ) {
        match &event {
            RealtimeEvent::Authenticate {
                user_id, team_id, ..
            } => {
                // Block re-authentication for already-authenticated clients
                {
                    let clients_lock = clients.lock().await;
                    if let Some(client) = clients_lock.get(client_id) {
                        if client.user_id.is_some() {
                            tracing::warn!(
                                "Ignoring re-authentication attempt for already-authenticated client: {}",
                                client_id
                            );
                            return;
                        }
                    }
                }
                {
                    let mut clients_lock = clients.lock().await;
                    if let Some(client) = clients_lock.get_mut(client_id) {
                        client.user_id = Some(user_id.clone());
                        client.team_id = team_id.clone();
                    }
                }
                presence.set_online(user_id).await;
                tracing::info!("Client authenticated: {} as user {}", client_id, user_id);
            }

            RealtimeEvent::GoalCreated { .. } => {
                if let Some(team_id) = Self::get_client_team(client_id, clients).await {
                    Self::broadcast_to_team(&team_id, event.clone(), clients, senders).await;
                }
            }

            RealtimeEvent::GoalUpdated { .. } => {
                if let Some(team_id) = Self::get_client_team(client_id, clients).await {
                    Self::broadcast_to_team(&team_id, event.clone(), clients, senders).await;
                }
            }

            RealtimeEvent::WorkflowUpdated { .. } => {
                if let Some(team_id) = Self::get_client_team(client_id, clients).await {
                    Self::broadcast_to_team(&team_id, event.clone(), clients, senders).await;
                }
            }

            RealtimeEvent::UserTyping {
                ref resource_id, ..
            } => {
                // Track the resource this client is interacting with
                {
                    let mut clients_lock = clients.lock().await;
                    if let Some(client_entry) = clients_lock.get_mut(client_id) {
                        client_entry.current_resource = Some(resource_id.clone());
                    }
                }
                Self::broadcast_to_resource(resource_id, event.clone(), clients, senders).await;
            }

            RealtimeEvent::CursorMoved { .. } => {
                if let Some(team_id) = Self::get_client_team(client_id, clients).await {
                    Self::broadcast_to_team(&team_id, event.clone(), clients, senders).await;
                }
            }

            RealtimeEvent::NativeMessage { id, payload } => {
                tracing::info!("Received native message: {} {:?}", id, payload);
                let native_type = payload
                    .get("type")
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .unwrap_or_else(|| "unknown".to_string());
                let started_at = Instant::now();

                if let Some(app) = app_handle {
                    let tool_name = format!("extension_native_{}", native_type);
                    emit_tool_started(app, id, &tool_name, Some(payload.clone()));
                }

                let execution = Self::execute_native_message(payload.clone(), app_handle).await;
                let duration_ms = started_at.elapsed().as_millis() as u64;

                let response = match execution {
                    Ok(data) => RealtimeEvent::NativeResponse {
                        id: id.clone(),
                        success: true,
                        data: Some(data),
                        error: None,
                    },
                    Err(error) => RealtimeEvent::NativeResponse {
                        id: id.clone(),
                        success: false,
                        data: None,
                        error: Some(error),
                    },
                };

                if let Some(app) = app_handle {
                    let (success, result, error) = match &response {
                        RealtimeEvent::NativeResponse {
                            success,
                            data,
                            error,
                            ..
                        } => (*success, data.clone(), error.clone()),
                        _ => (
                            false,
                            None,
                            Some("Unexpected native response type".to_string()),
                        ),
                    };

                    if success {
                        emit_tool_completed(
                            app,
                            id,
                            result.clone().unwrap_or_else(|| json!({})),
                            duration_ms,
                        );
                    } else {
                        emit_tool_error(
                            app,
                            id,
                            error
                                .as_deref()
                                .unwrap_or("Native extension request failed"),
                            duration_ms,
                            true,
                        );
                    }

                    // Avoid duplicate/conflicting extension task events for message types
                    // that already emit dedicated events in their execution handlers.
                    let emit_generic_task_event = !matches!(
                        native_type.as_str(),
                        "page_context"
                            | "task_result"
                            | "ping"
                            | "connect"
                            | "disconnect"
                            | "selected_text_query"
                    );

                    if emit_generic_task_event {
                        let task_event = json!({
                            "task_id": id,
                            "success": success,
                            "result": result,
                            "error": error,
                            "actions_performed": 1,
                            "duration": duration_ms,
                            "metadata": {
                                "native_type": native_type
                            }
                        });

                        if let Err(event_error) = app.emit("extension:task-result", &task_event) {
                            tracing::warn!(
                                "Failed to emit extension:task-result from native message: {}",
                                event_error
                            );
                        }
                    }
                }

                let message = Message::Text(serde_json::to_string(&response).unwrap_or_default());
                let mut senders_lock = senders.lock().await;
                if let Some(sender) = senders_lock.get_mut(client_id) {
                    let _ = sender.send(message).await;
                }
            }

            _ => {
                tracing::debug!("Unhandled event type: {:?}", event);
            }
        }
    }

    async fn get_client_team(
        client_id: &str,
        clients: &Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
    ) -> Option<String> {
        let clients_lock = clients.lock().await;
        clients_lock.get(client_id).and_then(|c| c.team_id.clone())
    }

    async fn broadcast_to_team(
        team_id: &str,
        event: RealtimeEvent,
        clients: &Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
        senders: &Arc<TokioMutex<HashMap<String, SplitSink<WebSocketStream<TcpStream>, Message>>>>,
    ) {
        let message = Message::Text(serde_json::to_string(&event).unwrap_or_default());
        let clients_lock = clients.lock().await;
        let mut senders_lock = senders.lock().await;

        for (client_id, client) in clients_lock.iter() {
            if client.team_id.as_deref() == Some(team_id) {
                if let Some(sender) = senders_lock.get_mut(client_id) {
                    let _ = sender.send(message.clone()).await;
                }
            }
        }
    }

    async fn broadcast_to_resource(
        resource_id: &str,
        event: RealtimeEvent,
        clients: &Arc<TokioMutex<HashMap<String, WebSocketClient>>>,
        senders: &Arc<TokioMutex<HashMap<String, SplitSink<WebSocketStream<TcpStream>, Message>>>>,
    ) {
        let message = Message::Text(serde_json::to_string(&event).unwrap_or_default());
        let clients_lock = clients.lock().await;
        let mut senders_lock = senders.lock().await;

        for (client_id, client) in clients_lock.iter() {
            // Only send to clients that are actively interacting with this resource
            let is_on_resource = client
                .current_resource
                .as_deref()
                .is_some_and(|r| r == resource_id);
            if client.user_id.is_some() && is_on_resource {
                if let Some(sender) = senders_lock.get_mut(client_id) {
                    let _ = sender.send(message.clone()).await;
                }
            }
        }
    }

    async fn execute_native_message(
        payload: Value,
        app_handle: Option<&tauri::AppHandle>,
    ) -> Result<Value, String> {
        let message: NativeMessage = serde_json::from_value(payload)
            .map_err(|e| format!("Invalid native message payload: {}", e))?;

        match message {
            NativeMessage::Ping => Ok(json!({ "pong": true })),

            NativeMessage::Connect { extension_id } => {
                if !is_valid_chrome_extension_id(&extension_id) {
                    return Err("Invalid Chrome extension destination".to_string());
                }

                if let Some(app) = app_handle {
                    if let Some(native_state) =
                        app.try_state::<crate::sys::commands::NativeMessagingStateWrapper>()
                    {
                        *native_state.extension_id.write().await = Some(extension_id.clone());
                        let mut state = native_state.state.write().await;
                        state.connection_state = ConnectionState::Connected;
                        state.extension_id = Some(extension_id.clone());
                    }

                    if let Err(e) = app.emit(
                        "extension:connection-status",
                        &json!({
                            "connected": true,
                            "status": "connected",
                            "extension_id": extension_id,
                            "timestamp": chrono::Utc::now().timestamp_millis()
                        }),
                    ) {
                        tracing::warn!(
                            "Failed to emit extension:connection-status (connected): {}",
                            e
                        );
                    }
                }

                Ok(json!({
                    "connected": true,
                    "extension_id": extension_id,
                    "version": env!("CARGO_PKG_VERSION")
                }))
            }

            NativeMessage::Disconnect { reason } => {
                if let Some(app) = app_handle {
                    if let Some(native_state) =
                        app.try_state::<crate::sys::commands::NativeMessagingStateWrapper>()
                    {
                        *native_state.extension_id.write().await = None;
                        let mut state = native_state.state.write().await;
                        state.connection_state = ConnectionState::Disconnected;
                        state.extension_id = None;
                    }

                    if let Err(e) = app.emit(
                        "extension:connection-status",
                        &json!({
                            "connected": false,
                            "status": "disconnected",
                            "reason": reason,
                            "timestamp": chrono::Utc::now().timestamp_millis()
                        }),
                    ) {
                        tracing::warn!(
                            "Failed to emit extension:connection-status (disconnected): {}",
                            e
                        );
                    }
                }

                Ok(json!({
                    "disconnected": true,
                    "reason": reason
                }))
            }

            NativeMessage::PageContext {
                url,
                title,
                html,
                selected_text,
                tab_id,
                timestamp,
            } => {
                let app = app_handle.ok_or_else(|| "Desktop app handle unavailable".to_string())?;
                let tab_id_u32 = u32::try_from(tab_id)
                    .map_err(|_| format!("Invalid negative tab_id for page_context: {}", tab_id))?;

                let context = crate::sys::commands::extension::PageContext {
                    url,
                    title,
                    html,
                    selected_text,
                    tab_id: tab_id_u32,
                    timestamp,
                };
                let response =
                    crate::sys::commands::extension::process_page_context_event(context, app)
                        .await?;
                serde_json::to_value(response)
                    .map_err(|e| format!("Failed to serialize page_context response: {}", e))
            }

            NativeMessage::TaskResult {
                task_id,
                success,
                screenshot,
                result,
                error,
                actions_performed,
                duration,
            } => {
                let app = app_handle.ok_or_else(|| "Desktop app handle unavailable".to_string())?;
                let task_result = crate::sys::commands::extension::TaskResult {
                    task_id,
                    success,
                    screenshot,
                    result,
                    error,
                    actions_performed,
                    duration,
                };
                let response =
                    crate::sys::commands::extension::process_task_result_event(task_result, app)
                        .await?;
                serde_json::to_value(response)
                    .map_err(|e| format!("Failed to serialize task_result response: {}", e))
            }

            NativeMessage::SelectedTextQuery(payload) => {
                let app = app_handle.ok_or_else(|| "Desktop app handle unavailable".to_string())?;
                let now_ms = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|duration| duration.as_millis() as u64)
                    .unwrap_or(0);
                let staged = stage_selected_context_handoff(payload, now_ms)
                    .map_err(|error| error.to_string())?;

                // Notify the Desktop UI. This does not mutate LATEST_PAGE_CONTEXT or any
                // conversation; insertion remains an explicit frontend/user action.
                let _ = app.emit(
                    "extension:selected_text_query",
                    &json!({
                        "text": staged.selected_text,
                        "context_url": staged.context_url,
                        "tab_id": staged.tab_id,
                        "selected_at": staged.selected_at,
                    }),
                );

                Ok(json!({
                    "success": true,
                    "staged": true,
                    "destination": "desktop_context_preview"
                }))
            }

            NativeMessage::Response { .. } | NativeMessage::Pong => {
                Err("Unexpected native message type from extension".to_string())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::{IpAddr, Ipv4Addr, SocketAddr};

    #[test]
    fn selected_context_receiver_stages_without_touching_auto_injected_chat_context() {
        let source = include_str!("websocket_server.rs");
        let branch = source
            .split("NativeMessage::SelectedTextQuery")
            .nth(1)
            .and_then(|tail| tail.split("NativeMessage::Response").next())
            .expect("selected-context receiver branch must exist");

        assert!(!branch.contains("extension::LATEST_PAGE_CONTEXT"));
        assert!(branch.contains("stage_selected_context_handoff"));
    }

    #[test]
    fn vscode_health_frames_use_the_realtime_event_contract() {
        let auth: RealtimeEvent = serde_json::from_value(json!({
            "type": "Authenticate",
            "user_id": "vscode-extension",
            "team_id": null,
            "token": "desktop-token"
        }))
        .expect("VS Code auth must deserialize through RealtimeEvent");
        match auth {
            RealtimeEvent::Authenticate {
                user_id,
                team_id,
                token,
            } => {
                assert_eq!(user_id, "vscode-extension");
                assert_eq!(team_id, None);
                assert_eq!(token.as_deref(), Some("desktop-token"));
            }
            other => panic!("unexpected auth variant: {other:?}"),
        }

        let ping: RealtimeEvent = serde_json::from_value(json!({
            "type": "NativeMessage",
            "id": "vscode-ping-1",
            "payload": { "type": "ping" }
        }))
        .expect("VS Code ping must deserialize through RealtimeEvent");
        match ping {
            RealtimeEvent::NativeMessage { id, payload } => {
                assert_eq!(id, "vscode-ping-1");
                assert_eq!(payload, json!({ "type": "ping" }));
            }
            other => panic!("unexpected ping variant: {other:?}"),
        }
    }

    #[tokio::test]
    async fn authenticated_user_status_requires_the_exact_live_user() {
        let database = Arc::new(TokioMutex::new(
            rusqlite::Connection::open_in_memory().expect("in-memory presence database"),
        ));
        let presence = Arc::new(PresenceManager::new(database));
        let server = RealtimeServer::new(
            presence,
            Arc::new(TokioRwLock::new("desktop-token".to_string())),
            None,
        );

        assert!(!server.has_authenticated_user("vscode-extension").await);
        server.clients.lock().await.insert(
            "client-1".to_string(),
            WebSocketClient {
                id: "client-1".to_string(),
                user_id: Some("vscode-extension".to_string()),
                team_id: None,
                current_resource: None,
            },
        );

        assert!(server.has_authenticated_user("vscode-extension").await);
        assert!(!server.has_authenticated_user("chrome-extension").await);
    }

    // ── E2: /pair endpoint tests ──────────────────────────────────────────────

    /// helper: send a raw HTTP request string to a bound TcpListener and collect
    /// the full response bytes.
    async fn send_http(listener_addr: SocketAddr, request: &str) -> Vec<u8> {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let mut client = tokio::net::TcpStream::connect(listener_addr).await.unwrap();
        client.write_all(request.as_bytes()).await.unwrap();
        client.shutdown().await.ok();
        let mut response = Vec::new();
        client.read_to_end(&mut response).await.unwrap();
        response
    }

    /// Spawn handle_http_pair on a fresh loopback listener; return (addr, pair_token_arc).
    async fn spawn_pair_handler() -> (SocketAddr, Arc<TokioRwLock<String>>) {
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));
        let bridge_token: Arc<TokioRwLock<String>> =
            Arc::new(TokioRwLock::new("desktop-bridge-secret".to_string()));
        let (addr, _installs) = spawn_pair_handler_with(pair_token.clone(), bridge_token).await;
        (addr, pair_token)
    }

    /// An empty legacy /pair request from a caller holding the bridge secret.
    const EMPTY_PAIR_HTTP: &str = "POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Bridge-Token: desktop-bridge-secret\r\nContent-Length: 0\r\n\r\n";

    fn new_pending_pair_requests() -> PendingPairRequests {
        Arc::new(TokioMutex::new(HashMap::new()))
    }

    fn pair_endpoint_state(
        pair_token: Arc<TokioRwLock<String>>,
        bridge_token: Arc<TokioRwLock<String>>,
        pending: PendingPairRequests,
    ) -> PairEndpointState {
        PairEndpointState {
            pair_token,
            bridge_token,
            pending,
            app_handle: None,
        }
    }

    /// Spawn one handler bound to caller-owned pending-request state so a test
    /// can read the code exactly where the Desktop UI reads it.
    async fn spawn_handshake_handler(
        pair_token: Arc<TokioRwLock<String>>,
        pending: PendingPairRequests,
    ) -> (SocketAddr, InstallLog) {
        let state = pair_endpoint_state(
            pair_token,
            Arc::new(TokioRwLock::new("desktop-bridge-secret".to_string())),
            pending,
        );
        spawn_pair_handler_state(state).await
    }

    async fn spawn_pair_handler_state(state: PairEndpointState) -> (SocketAddr, InstallLog) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let installs: InstallLog = Arc::new(std::sync::Mutex::new(Vec::new()));
        let recorder = installs.clone();
        tokio::spawn(async move {
            let (stream, peer) = listener.accept().await.unwrap();
            let deadline = tokio::time::Instant::now() + PRE_AUTH_DEADLINE;
            RealtimeServer::handle_http_pair_with(
                stream,
                peer,
                state,
                deadline,
                move |extension_id| {
                    recorder
                        .lock()
                        .unwrap()
                        .push(extension_id.unwrap_or_default().to_string());
                    Ok(1)
                },
            )
            .await;
        });
        (addr, installs)
    }

    async fn read_displayed_code(pending: &PendingPairRequests, request_id: &str) -> String {
        pending
            .lock()
            .await
            .get(request_id)
            .expect("desktop must hold the pending request")
            .code
            .clone()
    }

    fn json_body(response: &str) -> serde_json::Value {
        serde_json::from_str(&response[response.find("\r\n\r\n").unwrap() + 4..]).unwrap()
    }

    fn pair_request_http(extension_id: &str) -> String {
        let body = format!(r#"{{"extensionId":"{extension_id}"}}"#);
        format!(
            "POST /pair/request HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            body.len(),
            body
        )
    }

    fn pair_confirm_http(request_id: &str, code: &str) -> String {
        let body = format!(r#"{{"requestId":"{request_id}","code":"{code}"}}"#);
        format!(
            "POST /pair/confirm HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            body.len(),
            body
        )
    }

    /// Extension ids handed to the manifest installer by one /pair request.
    type InstallLog = Arc<std::sync::Mutex<Vec<String>>>;

    const TEST_EXTENSION_ID: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    /// Spawn handle_http_pair against caller-supplied pair/bridge token state,
    /// recording every manifest install the handler authorizes instead of
    /// writing real native-messaging manifests.
    async fn spawn_pair_handler_with(
        pair_token: Arc<TokioRwLock<String>>,
        bridge_token: Arc<TokioRwLock<String>>,
    ) -> (SocketAddr, InstallLog) {
        spawn_pair_handler_state(pair_endpoint_state(
            pair_token,
            bridge_token,
            new_pending_pair_requests(),
        ))
        .await
    }

    #[tokio::test]
    async fn pair_returns_200_with_token_and_fingerprint() {
        let (addr, pair_token) = spawn_pair_handler().await;
        let resp_bytes = send_http(addr, EMPTY_PAIR_HTTP).await;
        let resp = String::from_utf8_lossy(&resp_bytes);
        assert!(
            resp.starts_with("HTTP/1.1 200"),
            "expected 200, got: {resp}"
        );
        let body_start = resp.find("\r\n\r\n").unwrap() + 4;
        let body: serde_json::Value = serde_json::from_str(&resp[body_start..]).unwrap();
        let token = body["token"].as_str().unwrap();
        let fingerprint = body["fingerprint"].as_str().unwrap();
        // token must be 64 hex chars (32 bytes)
        assert_eq!(token.len(), 64, "token should be 64 hex chars");
        assert!(token.chars().all(|c| c.is_ascii_hexdigit()));
        // fingerprint is first 8 chars of token (all ASCII hex)
        assert_eq!(fingerprint, &token[..8]); // utf8-safe: hex token
                                              // pair_token shared state updated
        assert_eq!(*pair_token.read().await, token);
    }

    #[tokio::test]
    async fn pair_token_has_correct_length() {
        let (addr, pair_token) = spawn_pair_handler().await;
        send_http(addr, EMPTY_PAIR_HTTP).await;
        let stored = pair_token.read().await.clone();
        // 32 bytes = 64 hex chars
        assert_eq!(stored.len(), 64);
    }

    #[tokio::test]
    async fn pair_fingerprint_is_first_8_chars_of_token() {
        let (addr, _pair_token) = spawn_pair_handler().await;
        let resp_bytes = send_http(addr, EMPTY_PAIR_HTTP).await;
        let resp = String::from_utf8_lossy(&resp_bytes);
        let body_start = resp.find("\r\n\r\n").unwrap() + 4;
        let body: serde_json::Value = serde_json::from_str(&resp[body_start..]).unwrap();
        let token = body["token"].as_str().unwrap();
        let fingerprint = body["fingerprint"].as_str().unwrap();
        assert_eq!(fingerprint.len(), 8);
        assert_eq!(fingerprint, &token[..8]); // utf8-safe: hex token
    }

    #[tokio::test]
    async fn pair_idempotent_second_call_rotates_token() {
        // First call
        let (addr1, pair_token1) = spawn_pair_handler().await;
        let resp1 = send_http(addr1, EMPTY_PAIR_HTTP).await;
        let r1 = String::from_utf8_lossy(&resp1);
        let b1: serde_json::Value =
            serde_json::from_str(&r1[r1.find("\r\n\r\n").unwrap() + 4..]).unwrap();
        let token1 = b1["token"].as_str().unwrap().to_string();

        // Second call on a new handler sharing the same pair_token arc
        let (addr2, _installs) = spawn_pair_handler_with(
            pair_token1.clone(),
            Arc::new(TokioRwLock::new("desktop-bridge-secret".to_string())),
        )
        .await;
        let resp2 = send_http(addr2, EMPTY_PAIR_HTTP).await;
        let r2 = String::from_utf8_lossy(&resp2);
        let b2: serde_json::Value =
            serde_json::from_str(&r2[r2.find("\r\n\r\n").unwrap() + 4..]).unwrap();
        let token2 = b2["token"].as_str().unwrap().to_string();

        // Both calls succeed (200) but tokens differ (rotation)
        assert!(r1.starts_with("HTTP/1.1 200"));
        assert!(r2.starts_with("HTTP/1.1 200"));
        assert_ne!(token1, token2, "second /pair call must rotate token");
        assert_eq!(*pair_token1.read().await, token2);
    }

    #[tokio::test]
    async fn pair_wrong_path_returns_404() {
        let (addr, _pair_token) = spawn_pair_handler().await;
        let resp_bytes = send_http(
            addr,
            "POST /wrong HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        )
        .await;
        let resp = String::from_utf8_lossy(&resp_bytes);
        assert!(
            resp.starts_with("HTTP/1.1 404"),
            "expected 404, got: {resp}"
        );
    }

    #[tokio::test]
    async fn pair_without_bridge_token_mints_nothing() {
        let (addr, pair_token) = spawn_pair_handler().await;
        let resp_bytes = send_http(
            addr,
            "POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        )
        .await;
        let resp = String::from_utf8_lossy(&resp_bytes);
        assert!(
            resp.starts_with("HTTP/1.1 401"),
            "expected 401, got: {resp}"
        );
        assert!(
            pair_token.read().await.is_empty(),
            "a /pair call without the bridge secret must not mint a token"
        );
    }

    #[tokio::test]
    async fn pair_extension_manifest_install_requires_bridge_token() {
        let (addr, pair_token) = spawn_pair_handler().await;
        let body = r#"{"extensionId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}"#;
        let request = format!(
            "POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            body.len(),
            body
        );

        let resp_bytes = send_http(addr, &request).await;
        let resp = String::from_utf8_lossy(&resp_bytes);
        assert!(
            resp.starts_with("HTTP/1.1 401"),
            "expected 401, got: {resp}"
        );
        assert!(
            pair_token.read().await.is_empty(),
            "unauthorized manifest install must not rotate pair token"
        );
    }

    fn manifest_install_request(extension_id: &str, bridge_token: Option<&str>) -> String {
        let body = format!(r#"{{"extensionId":"{extension_id}"}}"#);
        let authorization = bridge_token
            .map(|token| format!("X-Bridge-Token: {token}\r\n"))
            .unwrap_or_default();
        format!(
            "POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n{}Content-Length: {}\r\n\r\n{}",
            authorization,
            body.len(),
            body
        )
    }

    async fn mint_pair_token(pair_token: Arc<TokioRwLock<String>>, bridge_token: &str) -> String {
        let (addr, _installs) = spawn_pair_handler_with(
            pair_token,
            Arc::new(TokioRwLock::new(bridge_token.to_string())),
        )
        .await;
        let resp = send_http(
            addr,
            &format!(
                "POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Bridge-Token: {bridge_token}\r\nContent-Length: 0\r\n\r\n"
            ),
        )
        .await;
        let resp = String::from_utf8_lossy(&resp);
        assert!(resp.starts_with("HTTP/1.1 200"), "bootstrap failed: {resp}");
        let body: serde_json::Value =
            serde_json::from_str(&resp[resp.find("\r\n\r\n").unwrap() + 4..]).unwrap();
        body["token"].as_str().unwrap().to_string()
    }

    #[tokio::test]
    async fn pair_minted_token_cannot_authorize_manifest_install() {
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));
        let bridge_token: Arc<TokioRwLock<String>> =
            Arc::new(TokioRwLock::new("desktop-bridge-secret".to_string()));

        let minted = mint_pair_token(pair_token.clone(), "desktop-bridge-secret").await;
        assert_eq!(*pair_token.read().await, minted);

        let (addr, installs) =
            spawn_pair_handler_with(pair_token.clone(), bridge_token.clone()).await;
        let resp = send_http(
            addr,
            &manifest_install_request("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", Some(&minted)),
        )
        .await;
        let resp = String::from_utf8_lossy(&resp);

        assert!(
            resp.starts_with("HTTP/1.1 401"),
            "a token minted by /pair must not authorize a manifest install, got: {resp}"
        );
        assert!(
            installs.lock().unwrap().is_empty(),
            "rejected request must never reach install_manifests"
        );
        assert_eq!(
            *pair_token.read().await,
            minted,
            "rejected install must not rotate the pair token"
        );
    }

    #[tokio::test]
    async fn pair_manifest_install_accepts_the_desktop_bridge_secret() {
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));
        let bridge_token: Arc<TokioRwLock<String>> =
            Arc::new(TokioRwLock::new("desktop-bridge-secret".to_string()));

        let (addr, installs) = spawn_pair_handler_with(pair_token, bridge_token).await;
        let resp = send_http(
            addr,
            &manifest_install_request(
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                Some("desktop-bridge-secret"),
            ),
        )
        .await;
        let resp = String::from_utf8_lossy(&resp);

        assert!(
            resp.starts_with("HTTP/1.1 200"),
            "expected 200, got: {resp}"
        );
        assert_eq!(
            *installs.lock().unwrap(),
            vec!["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa".to_string()]
        );
    }

    // ── Pairing handshake: Desktop-displayed, user-confirmed code ─────────────

    #[tokio::test]
    async fn pair_request_hands_back_only_an_opaque_request_id() {
        let pending = new_pending_pair_requests();
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));
        let (addr, installs) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;

        let response = send_http(addr, &pair_request_http(TEST_EXTENSION_ID)).await;
        let response = String::from_utf8_lossy(&response);
        assert!(
            response.starts_with("HTTP/1.1 200"),
            "expected 200, got: {response}"
        );

        let body = json_body(&response);
        let request_id = body["requestId"].as_str().unwrap().to_string();
        let code = read_displayed_code(&pending, &request_id).await;

        assert!(
            body.get("code").is_none(),
            "response must not carry the code"
        );
        assert!(
            !response.contains(&code),
            "the confirmation code must never appear on the HTTP channel"
        );
        assert!(
            installs.lock().unwrap().is_empty(),
            "/pair/request must not install anything"
        );
        assert!(
            pair_token.read().await.is_empty(),
            "/pair/request must not mint a bridge token"
        );
    }

    #[tokio::test]
    async fn pair_confirm_with_the_code_the_desktop_displayed_installs_and_mints() {
        let pending = new_pending_pair_requests();
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));

        let (addr, _) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let requested = send_http(addr, &pair_request_http(TEST_EXTENSION_ID)).await;
        let request_id = json_body(&String::from_utf8_lossy(&requested))["requestId"]
            .as_str()
            .unwrap()
            .to_string();

        let code = read_displayed_code(&pending, &request_id).await;

        let (addr, installs) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let response = send_http(addr, &pair_confirm_http(&request_id, &code)).await;
        let response = String::from_utf8_lossy(&response);
        assert!(
            response.starts_with("HTTP/1.1 200"),
            "expected 200, got: {response}"
        );

        let body = json_body(&response);
        let token = body["token"].as_str().unwrap();
        assert_eq!(token.len(), 64);
        assert_eq!(body["fingerprint"].as_str().unwrap(), &token[..8]); // utf8-safe: 64 hex chars
        assert_eq!(body["nativeHostManifestInstalled"], serde_json::json!(true));
        assert_eq!(
            *installs.lock().unwrap(),
            vec![TEST_EXTENSION_ID.to_string()]
        );
        assert_eq!(*pair_token.read().await, token);
    }

    /// The security property: the code travels Desktop → human → extension,
    /// never over HTTP. A caller that reaches the loopback port but cannot see
    /// the Desktop screen holds the request id and nothing else, so it cannot
    /// confirm, and its guesses are exhausted long before the code space is.
    #[tokio::test]
    async fn pair_confirm_refuses_a_caller_that_cannot_see_the_desktop_screen() {
        let pending = new_pending_pair_requests();
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));

        let (addr, _) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let requested = send_http(addr, &pair_request_http(TEST_EXTENSION_ID)).await;
        let requested = String::from_utf8_lossy(&requested).to_string();
        let request_id = json_body(&requested)["requestId"]
            .as_str()
            .unwrap()
            .to_string();

        let displayed_code = read_displayed_code(&pending, &request_id).await;

        let mut attempts: Vec<String> = json_body(&requested)
            .as_object()
            .unwrap()
            .values()
            .filter_map(|value| value.as_str())
            .map(normalize_pair_code)
            .filter(|candidate| candidate.len() == PAIR_CODE_LEN)
            .collect();
        attempts.push("AAAAAAAA".to_string());
        attempts.push("BBBBBBBB".to_string());
        attempts.push("CCCCCCCC".to_string());
        attempts.truncate(MAX_PAIR_CONFIRM_ATTEMPTS as usize);

        for attempt in &attempts {
            let (addr, installs) =
                spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
            let response = send_http(addr, &pair_confirm_http(&request_id, attempt)).await;
            let response = String::from_utf8_lossy(&response);
            assert!(
                response.starts_with("HTTP/1.1 401"),
                "a caller with only the HTTP response must not confirm, got: {response}"
            );
            assert!(
                installs.lock().unwrap().is_empty(),
                "a rejected confirm must never reach install_manifests"
            );
        }

        assert!(
            !requested.contains(&displayed_code),
            "the code must not be recoverable from the /pair/request response"
        );

        let (addr, installs) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let response = send_http(addr, &pair_confirm_http(&request_id, &displayed_code)).await;
        let response = String::from_utf8_lossy(&response);
        assert!(
            response.starts_with("HTTP/1.1 401"),
            "the request must be burned after {MAX_PAIR_CONFIRM_ATTEMPTS} wrong codes, got: {response}"
        );
        assert!(installs.lock().unwrap().is_empty());
        assert!(
            pair_token.read().await.is_empty(),
            "no token may be minted without the displayed code"
        );
    }

    #[tokio::test]
    async fn pair_confirm_is_single_use() {
        let pending = new_pending_pair_requests();
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));

        let (addr, _) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let requested = send_http(addr, &pair_request_http(TEST_EXTENSION_ID)).await;
        let request_id = json_body(&String::from_utf8_lossy(&requested))["requestId"]
            .as_str()
            .unwrap()
            .to_string();
        let code = read_displayed_code(&pending, &request_id).await;

        let (addr, _) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let first = send_http(addr, &pair_confirm_http(&request_id, &code)).await;
        assert!(String::from_utf8_lossy(&first).starts_with("HTTP/1.1 200"));
        let minted = pair_token.read().await.clone();

        let (addr, installs) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let replay = send_http(addr, &pair_confirm_http(&request_id, &code)).await;
        let replay = String::from_utf8_lossy(&replay);

        assert!(
            replay.starts_with("HTTP/1.1 401"),
            "a confirmed code must not be replayable, got: {replay}"
        );
        assert!(installs.lock().unwrap().is_empty());
        assert_eq!(*pair_token.read().await, minted);
    }

    #[tokio::test]
    async fn pair_confirm_rejects_an_expired_request() {
        let pending = new_pending_pair_requests();
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));
        let expired_at = Instant::now()
            .checked_sub(PAIR_REQUEST_TTL + Duration::from_secs(1))
            .expect("clock must support the TTL window");

        pending.lock().await.insert(
            "expired-request".to_string(),
            PendingPairRequest {
                extension_id: TEST_EXTENSION_ID.to_string(),
                code: "ABCDEFGH".to_string(),
                created_at: expired_at,
                failed_attempts: 0,
            },
        );

        let (addr, installs) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let response = send_http(addr, &pair_confirm_http("expired-request", "ABCDEFGH")).await;
        let response = String::from_utf8_lossy(&response);

        assert!(
            response.starts_with("HTTP/1.1 401"),
            "expected 401, got: {response}"
        );
        assert!(installs.lock().unwrap().is_empty());
        assert!(pair_token.read().await.is_empty());
        assert!(pending.lock().await.is_empty());
    }

    #[tokio::test]
    async fn pair_confirm_accepts_the_code_as_the_user_would_type_it() {
        let pending = new_pending_pair_requests();
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));

        let (addr, _) = spawn_handshake_handler(pair_token.clone(), pending.clone()).await;
        let requested = send_http(addr, &pair_request_http(TEST_EXTENSION_ID)).await;
        let request_id = json_body(&String::from_utf8_lossy(&requested))["requestId"]
            .as_str()
            .unwrap()
            .to_string();
        let code = read_displayed_code(&pending, &request_id).await;
        let typed = format!("{}-{}", &code[..4], &code[4..]).to_lowercase(); // utf8-safe: 32-symbol ASCII alphabet

        let (addr, installs) = spawn_handshake_handler(pair_token, pending).await;
        let response = send_http(addr, &pair_confirm_http(&request_id, &typed)).await;
        let response = String::from_utf8_lossy(&response);

        assert!(
            response.starts_with("HTTP/1.1 200"),
            "dashes and lower case must normalize, got: {response}"
        );
        assert_eq!(
            *installs.lock().unwrap(),
            vec![TEST_EXTENSION_ID.to_string()]
        );
    }

    #[tokio::test]
    async fn pair_request_requires_a_valid_extension_id() {
        let pending = new_pending_pair_requests();
        let (addr, installs) =
            spawn_handshake_handler(Arc::new(TokioRwLock::new(String::new())), pending.clone())
                .await;

        let response = send_http(
            addr,
            "POST /pair/request HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        )
        .await;
        let response = String::from_utf8_lossy(&response);

        assert!(
            response.starts_with("HTTP/1.1 400"),
            "expected 400, got: {response}"
        );
        assert!(pending.lock().await.is_empty());
        assert!(installs.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn pair_confirm_without_a_prior_request_is_rejected() {
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));
        let (addr, installs) =
            spawn_handshake_handler(pair_token.clone(), new_pending_pair_requests()).await;

        let response = send_http(addr, &pair_confirm_http("deadbeef", "ABCDEFGH")).await;
        let response = String::from_utf8_lossy(&response);

        assert!(
            response.starts_with("HTTP/1.1 401"),
            "expected 401, got: {response}"
        );
        assert!(installs.lock().unwrap().is_empty());
        assert!(pair_token.read().await.is_empty());
    }

    #[test]
    fn pair_code_uses_an_unambiguous_alphabet() {
        assert!(
            !PAIR_CODE_ALPHABET.iter().any(|c| b"IO01".contains(c)),
            "the alphabet must not pair I/1 or O/0"
        );
        assert!(
            PAIR_CODE_ALPHABET.len().is_power_of_two(),
            "a non power-of-two alphabet biases the modulo draw"
        );

        for _ in 0..64 {
            let code = generate_pair_code();
            assert_eq!(code.len(), PAIR_CODE_LEN);
            assert!(
                code.chars()
                    .all(|c| PAIR_CODE_ALPHABET.contains(&(c as u8))),
                "code {code} left the alphabet"
            );
        }
    }

    #[test]
    fn pair_code_normalization_strips_formatting_only() {
        assert_eq!(normalize_pair_code(" ab3d-ef4h "), "AB3DEF4H");
        assert_eq!(normalize_pair_code("AB3DEF4H"), "AB3DEF4H");
        assert!(pair_code_matches(
            &normalize_pair_code("ab3d ef4h"),
            "AB3DEF4H"
        ));
        assert!(!pair_code_matches(
            &normalize_pair_code("ab3def4"),
            "AB3DEF4H"
        ));
    }

    #[tokio::test]
    async fn pending_pair_requests_expose_the_code_to_the_desktop_ui() {
        let database = Arc::new(TokioMutex::new(
            rusqlite::Connection::open_in_memory().expect("in-memory presence database"),
        ));
        let server = RealtimeServer::new(
            Arc::new(PresenceManager::new(database)),
            Arc::new(TokioRwLock::new(String::new())),
            None,
        );

        let prompt =
            open_pair_request(&server.pending_pair_requests, TEST_EXTENSION_ID.to_string())
                .await
                .unwrap();

        let prompts = server.pending_pair_requests().await;
        assert_eq!(prompts.len(), 1);
        assert_eq!(prompts[0].request_id, prompt.request_id);
        assert_eq!(prompts[0].extension_id, TEST_EXTENSION_ID);
        assert_eq!(prompts[0].code, prompt.code);
        assert!(prompts[0].expires_in_ms > 0);

        assert!(server.cancel_pair_request(&prompt.request_id).await);
        assert!(server.pending_pair_requests().await.is_empty());
        assert!(!server.cancel_pair_request(&prompt.request_id).await);
    }

    #[tokio::test]
    async fn pending_pair_requests_are_capped() {
        let pending = new_pending_pair_requests();
        for _ in 0..MAX_PENDING_PAIR_REQUESTS {
            open_pair_request(&pending, TEST_EXTENSION_ID.to_string())
                .await
                .unwrap();
        }
        assert!(open_pair_request(&pending, TEST_EXTENSION_ID.to_string())
            .await
            .is_err());
    }

    #[test]
    fn pair_manifest_install_auth_accepts_matching_bridge_token() {
        let request = "POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Bridge-Token: secret-token\r\nContent-Length: 0\r\n\r\n";

        assert!(is_pair_manifest_install_authorized(request, "secret-token"));
        assert!(!is_pair_manifest_install_authorized(request, "other-token"));
        assert!(!is_pair_manifest_install_authorized(request, ""));
    }

    #[tokio::test]
    async fn pair_non_loopback_returns_403() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        // We can't bind a non-loopback address in tests, so we invoke
        // handle_http_pair directly with a fake peer address.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let pair_token: Arc<TokioRwLock<String>> = Arc::new(TokioRwLock::new(String::new()));
        let pair_token_clone = pair_token.clone();

        // Spawn the handler but inject a non-loopback peer address.
        tokio::spawn(async move {
            let (stream, _real_peer) = listener.accept().await.unwrap();
            let fake_peer = SocketAddr::new(IpAddr::V4(Ipv4Addr::new(192, 168, 1, 1)), 54321);
            RealtimeServer::handle_http_pair(
                stream,
                fake_peer,
                pair_endpoint_state(
                    pair_token_clone,
                    Arc::new(TokioRwLock::new(String::new())),
                    new_pending_pair_requests(),
                ),
                tokio::time::Instant::now() + PRE_AUTH_DEADLINE,
            )
            .await;
        });

        let mut client = tokio::net::TcpStream::connect(addr).await.unwrap();
        client
            .write_all(b"POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n")
            .await
            .unwrap();
        client.shutdown().await.ok();
        let mut response = Vec::new();
        client.read_to_end(&mut response).await.unwrap();
        let resp = String::from_utf8_lossy(&response);
        assert!(
            resp.starts_with("HTTP/1.1 403"),
            "expected 403, got: {resp}"
        );
        // pair_token must remain empty, no token issued
        assert!(pair_token.read().await.is_empty());
    }

    #[tokio::test]
    async fn pair_token_all_hex_chars() {
        let (addr, pair_token) = spawn_pair_handler().await;
        send_http(addr, EMPTY_PAIR_HTTP).await;
        let stored = pair_token.read().await.clone();
        assert!(!stored.is_empty());
        assert!(
            stored.chars().all(|c| c.is_ascii_hexdigit()),
            "token must be all hex"
        );
    }

    #[tokio::test]
    async fn test_execute_native_message_ping() {
        let result = RealtimeServer::execute_native_message(json!({ "type": "ping" }), None).await;

        assert!(result.is_ok());
        assert_eq!(result.unwrap(), json!({ "pong": true }));
    }

    #[tokio::test]
    async fn test_execute_native_message_connect_without_app_handle() {
        // Real Chrome extension ids are exactly 32 chars of a-p; connect now
        // validates via is_valid_chrome_extension_id.
        let ext_id = "abcdefghijklmnopabcdefghijklmnop";
        let result = RealtimeServer::execute_native_message(
            json!({ "type": "connect", "extension_id": ext_id }),
            None,
        )
        .await;

        assert!(result.is_ok());
        let payload = result.unwrap_or_default();
        assert_eq!(payload.get("connected"), Some(&json!(true)));
        assert_eq!(payload.get("extension_id"), Some(&json!(ext_id)));
    }

    #[tokio::test]
    async fn test_execute_native_message_connect_rejects_invalid_extension_id() {
        let result = RealtimeServer::execute_native_message(
            json!({ "type": "connect", "extension_id": "ext_123" }),
            None,
        )
        .await;

        assert!(result.is_err(), "malformed extension ids must be rejected");
    }

    #[tokio::test]
    async fn test_execute_native_message_disconnect_without_app_handle() {
        let result = RealtimeServer::execute_native_message(
            json!({ "type": "disconnect", "reason": "test_disconnect" }),
            None,
        )
        .await;

        assert!(result.is_ok());
        let payload = result.unwrap_or_default();
        assert_eq!(payload.get("disconnected"), Some(&json!(true)));
        assert_eq!(payload.get("reason"), Some(&json!("test_disconnect")));
    }

    #[tokio::test]
    async fn test_execute_native_message_rejects_invalid_payload() {
        let result =
            RealtimeServer::execute_native_message(json!({ "type": "unknown_type" }), None).await;

        assert!(result.is_err());
        assert!(result
            .err()
            .unwrap_or_default()
            .contains("Invalid native message payload"));
    }

    #[tokio::test]
    async fn test_execute_native_message_page_context_requires_app_handle() {
        let result = RealtimeServer::execute_native_message(
            json!({
                "type": "page_context",
                "url": "https://example.com",
                "title": "Example",
                "html": "<html><body>ok</body></html>",
                "selected_text": "ok",
                "tab_id": 1,
                "timestamp": 1
            }),
            None,
        )
        .await;

        assert!(result.is_err());
        assert!(result
            .err()
            .unwrap_or_default()
            .contains("Desktop app handle unavailable"));
    }

    #[tokio::test]
    async fn test_execute_native_message_task_result_requires_app_handle() {
        let result = RealtimeServer::execute_native_message(
            json!({
                "type": "task_result",
                "task_id": "task-1",
                "success": true,
                "screenshot": null,
                "result": { "ok": true },
                "error": null,
                "actions_performed": 1,
                "duration": 12
            }),
            None,
        )
        .await;

        assert!(result.is_err());
        assert!(result
            .err()
            .unwrap_or_default()
            .contains("Desktop app handle unavailable"));
    }

    // ── F15: native-message capability authorization ────────────────────────
    //
    // Presenting the bridge token used to grant every native message. These pin
    // the refusal so a token-holding peer cannot run JavaScript in the user's
    // signed-in tabs or read their cookies and local storage.

    // ── B3 fix: Origin allowlist tests ──────────────────────────────────────
    //
    // The previous implementation used `origin.starts_with("http://localhost")`
    // which silently allowed `http://localhost.attacker.com`. These tests
    // pin the new exact-host behaviour so a future refactor cannot regress.

    #[test]
    fn origin_none_allowed_for_tauri_native() {
        assert!(is_origin_allowed(None));
    }

    #[tokio::test]
    async fn a_null_origin_is_refused() {
        assert!(!is_origin_allowed(Some("null")));

        let pending = new_pending_pair_requests();
        let (addr, _installs) =
            spawn_handshake_handler(Arc::new(TokioRwLock::new(String::new())), pending.clone())
                .await;
        let request = pair_request_http(TEST_EXTENSION_ID).replacen(
            "Host: 127.0.0.1\r\n",
            "Host: 127.0.0.1\r\nOrigin: null\r\n",
            1,
        );
        let resp = String::from_utf8_lossy(&send_http(addr, &request).await).into_owned();

        assert!(
            resp.starts_with("HTTP/1.1 403"),
            "expected 403, got: {resp}"
        );
        assert!(
            pending.lock().await.is_empty(),
            "a page with an opaque origin must not park a pairing prompt"
        );
    }

    #[test]
    fn origin_chrome_extension_allowed() {
        assert!(is_origin_allowed(Some(
            "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
        )));
    }

    #[test]
    fn origin_vscode_webview_allowed() {
        assert!(is_origin_allowed(Some(
            "vscode-webview://12345678-1234-1234-1234-1234567890ab"
        )));
    }

    #[test]
    fn origin_vscode_file_allowed() {
        assert!(is_origin_allowed(Some("vscode-file://./foo")));
    }

    #[test]
    fn origin_localhost_with_port_allowed() {
        assert!(is_origin_allowed(Some("http://localhost:3000")));
    }

    #[test]
    fn origin_localhost_https_allowed() {
        assert!(is_origin_allowed(Some("https://localhost")));
    }

    #[test]
    fn origin_127_0_0_1_with_port_allowed() {
        assert!(is_origin_allowed(Some("http://127.0.0.1:8787")));
    }

    #[test]
    fn origin_ipv6_loopback_allowed() {
        assert!(is_origin_allowed(Some("http://[::1]:8080")));
    }

    #[test]
    fn origin_localhost_subdomain_attack_rejected() {
        // B3 regression test: prefix-match would have accepted this.
        assert!(!is_origin_allowed(Some("http://localhost.attacker.com")));
    }

    #[test]
    fn origin_127_0_0_1_subdomain_attack_rejected() {
        assert!(!is_origin_allowed(Some("http://127.0.0.1.attacker.com")));
    }

    #[test]
    fn origin_arbitrary_https_rejected() {
        assert!(!is_origin_allowed(Some("https://attacker.com")));
    }

    #[test]
    fn origin_arbitrary_http_rejected() {
        assert!(!is_origin_allowed(Some("http://evil.example.com")));
    }

    #[test]
    fn origin_unsupported_scheme_rejected() {
        assert!(!is_origin_allowed(Some("file:///etc/passwd")));
        assert!(!is_origin_allowed(Some("ftp://localhost")));
        assert!(!is_origin_allowed(Some("javascript:void(0)")));
    }

    #[test]
    fn origin_malformed_rejected() {
        assert!(!is_origin_allowed(Some("not-a-url")));
        assert!(!is_origin_allowed(Some("http://")));
        // Unclosed IPv6 bracket.
        assert!(!is_origin_allowed(Some("http://[::1")));
    }

    #[test]
    fn origin_localhost_no_port_allowed() {
        assert!(is_origin_allowed(Some("http://localhost")));
        assert!(is_origin_allowed(Some("http://127.0.0.1")));
        assert!(is_origin_allowed(Some("http://[::1]")));
    }

    // ── The accept loop and sign-in, through the real listener ───────────────

    const SERVE_TOKEN: &str = "realtime-test-token";

    /// Run the real accept loop on a fresh loopback port.
    async fn serve_on_free_port() -> SocketAddr {
        let database = Arc::new(TokioMutex::new(
            rusqlite::Connection::open_in_memory().expect("in-memory presence database"),
        ));
        let server = Arc::new(RealtimeServer::new(
            Arc::new(PresenceManager::new(database)),
            Arc::new(TokioRwLock::new(SERVE_TOKEN.to_string())),
            None,
        ));
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { server.serve(listener).await });
        addr
    }

    /// Open a WebSocket, send one sign-in, and return the server's answer.
    async fn sign_in(addr: SocketAddr, token: &str) -> RealtimeEvent {
        let tcp = TcpStream::connect(addr).await.unwrap();
        let (mut socket, _) = tokio_tungstenite::client_async(format!("ws://{addr}/"), tcp)
            .await
            .expect("upgrade");
        let authenticate = serde_json::to_string(&RealtimeEvent::Authenticate {
            user_id: "vscode-extension".to_string(),
            team_id: None,
            token: Some(token.to_string()),
        })
        .unwrap();
        socket.send(Message::Text(authenticate)).await.unwrap();
        let answer = tokio::time::timeout(Duration::from_secs(5), socket.next())
            .await
            .expect("an answer to the sign-in")
            .expect("an open socket")
            .expect("a frame");
        let Message::Text(text) = answer else {
            panic!("expected a text frame, got {answer:?}");
        };
        serde_json::from_str(&text).expect("a realtime event")
    }

    #[tokio::test]
    async fn failed_sign_ins_do_not_lock_out_a_later_valid_client() {
        let addr = serve_on_free_port().await;

        for _ in 0..8 {
            let answer = sign_in(addr, "wrong-token").await;
            assert!(
                matches!(answer, RealtimeEvent::AuthenticationFailed { .. }),
                "{answer:?}"
            );
        }

        let answer = sign_in(addr, SERVE_TOKEN).await;
        assert!(
            matches!(answer, RealtimeEvent::Authenticated { .. }),
            "a client holding the token must still get in: {answer:?}"
        );
    }

    #[tokio::test]
    async fn a_silent_connection_does_not_stall_the_next_accept() {
        let addr = serve_on_free_port().await;
        let _silent = TcpStream::connect(addr).await.unwrap();
        tokio::time::sleep(Duration::from_millis(50)).await;

        let started = Instant::now();
        let resp = tokio::time::timeout(
            Duration::from_secs(2),
            send_http(addr, &pair_request_http(TEST_EXTENSION_ID)),
        )
        .await
        .expect("the next caller is answered while the silent one waits");
        let resp = String::from_utf8_lossy(&resp);

        assert!(resp.starts_with("HTTP/1.1 200"), "{resp}");
        assert!(started.elapsed() < PRE_AUTH_DEADLINE);
    }

    #[tokio::test]
    async fn a_legacy_pair_call_without_the_secret_is_refused_before_its_body_arrives() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let (addr, pair_token) = spawn_pair_handler().await;
        let mut client = TcpStream::connect(addr).await.unwrap();
        client
            .write_all(b"POST /pair HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 2000\r\n\r\n")
            .await
            .unwrap();

        let mut response = Vec::new();
        tokio::time::timeout(Duration::from_secs(2), client.read_to_end(&mut response))
            .await
            .expect("answered without waiting for the body")
            .unwrap();
        let resp = String::from_utf8_lossy(&response);

        assert!(resp.starts_with("HTTP/1.1 401"), "{resp}");
        assert!(pair_token.read().await.is_empty());
    }
}
