use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use parking_lot::Mutex;
use tokio::io::{AsyncRead, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{oneshot, Semaphore};
use tracing::{error, info, warn};

use super::auth::McpAuth;
use super::executor::{DesktopMcpServerExecutor, McpServerExecutor};
use super::handlers::{serve, HttpReply, RequestHeaders};
use crate::sys::loopback_http::{self, LoopbackReadError};

const MAX_HEAD_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;
/// How long a caller has to send its whole request, head and body. Running
/// the tool afterwards is not counted.
const READ_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_CONNECTIONS: usize = 32;

pub struct McpHttpServer {
    pub port: u16,
    pub auth: Arc<McpAuth>,
    pub enabled_tools: Arc<Mutex<Vec<String>>>,
    executor: Arc<dyn McpServerExecutor>,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

impl McpHttpServer {
    pub fn new(port: u16, app_handle: tauri::AppHandle) -> Self {
        Self::new_with_executor(port, Arc::new(DesktopMcpServerExecutor::new(app_handle)))
    }

    pub fn new_with_executor(port: u16, executor: Arc<dyn McpServerExecutor>) -> Self {
        Self {
            port,
            auth: Arc::new(McpAuth::new()),
            enabled_tools: Arc::new(Mutex::new(Vec::new())),
            executor,
            shutdown_tx: None,
        }
    }

    pub async fn start(&mut self) -> Result<(), String> {
        let addr: SocketAddr = format!("127.0.0.1:{}", self.port)
            .parse()
            .map_err(|e| format!("Invalid address: {e}"))?;

        let listener = TcpListener::bind(&addr)
            .await
            .map_err(|e| format!("Failed to bind port {}: {e}", self.port))?;

        info!("MCP server listening on {}", addr);

        let (tx, mut rx) = oneshot::channel::<()>();
        self.shutdown_tx = Some(tx);

        let auth = self.auth.clone();
        let enabled_tools = self.enabled_tools.clone();
        let executor = self.executor.clone();

        let connections = Arc::new(Semaphore::new(MAX_CONNECTIONS));
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = &mut rx => {
                        info!("MCP server shutting down");
                        break;
                    }
                    result = listener.accept() => {
                        match result {
                            Ok((stream, peer_addr)) => {
                                // Enforce localhost-only
                                if !peer_addr.ip().is_loopback() {
                                    warn!("Rejected non-loopback connection from {}", peer_addr.ip());
                                    continue;
                                }
                                let Ok(permit) = Arc::clone(&connections).try_acquire_owned() else {
                                    warn!(
                                        "MCP connection from {} dropped: {} are already open",
                                        peer_addr,
                                        MAX_CONNECTIONS
                                    );
                                    continue;
                                };
                                let auth = auth.clone();
                                let tools = enabled_tools.lock().clone();
                                let executor = executor.clone();
                                tokio::spawn(async move {
                                    let _permit = permit;
                                    handle_connection(stream, auth, tools, executor).await;
                                });
                            }
                            Err(e) => {
                                error!("Accept error: {e}");
                            }
                        }
                    }
                }
            }
        });

        Ok(())
    }

    pub fn stop(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }

    pub fn is_running(&self) -> bool {
        self.shutdown_tx.is_some()
    }
}

/// Serves one request. The caller is checked from its head (Origin, method,
/// bearer token) before any of the body is read, so only a caller holding the
/// token can make the server wait for or buffer a body.
async fn handle_connection<S>(
    mut stream: S,
    auth: Arc<McpAuth>,
    enabled_tools: Vec<String>,
    executor: Arc<dyn McpServerExecutor>,
) where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let deadline = tokio::time::Instant::now() + READ_TIMEOUT;
    let (head, early_body) = match tokio::time::timeout_at(
        deadline,
        loopback_http::read_head(&mut stream, MAX_HEAD_BYTES),
    )
    .await
    {
        Ok(Ok(read)) => read,
        Ok(Err(refusal)) => return refuse(&mut stream, read_refusal_status(refusal)).await,
        Err(_) => return refuse(&mut stream, 408).await,
    };

    let request_line = head.split("\r\n").next().unwrap_or("");
    let header = |name: &str| loopback_http::header(&head, name);

    if header("origin").is_some_and(|origin| !is_loopback_origin(origin)) {
        return refuse(&mut stream, 403).await;
    }

    if !request_line.starts_with("POST ") {
        return refuse(&mut stream, 405).await;
    }

    let token = header("authorization")
        .and_then(|value| value.strip_prefix("Bearer "))
        .unwrap_or("");
    if !auth.verify(token) {
        return refuse(&mut stream, 401).await;
    }

    let Some(length) = loopback_http::content_length(&head) else {
        return refuse(&mut stream, 400).await;
    };
    let body = match tokio::time::timeout_at(
        deadline,
        loopback_http::read_body(&mut stream, early_body, length, MAX_BODY_BYTES),
    )
    .await
    {
        Ok(Ok(body)) => body,
        Ok(Err(refusal)) => return refuse(&mut stream, read_refusal_status(refusal)).await,
        Err(_) => return refuse(&mut stream, 408).await,
    };

    let reply = serve(
        &String::from_utf8_lossy(&body),
        RequestHeaders {
            protocol_version: header("mcp-protocol-version"),
            method: header("mcp-method"),
            name: header("mcp-name"),
        },
        &enabled_tools,
        executor,
    )
    .await;

    let response = match reply {
        HttpReply::Accepted => plain_status(202),
        HttpReply::Json { status, body } => {
            let body = serde_json::to_string(&body).unwrap_or_default();
            format!(
                "HTTP/1.1 {status} {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                reason_phrase(status),
                body.len()
            )
            .into_bytes()
        }
        HttpReply::EventStream(frames) => {
            let mut response = String::from(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nX-Accel-Buffering: no\r\nConnection: close\r\n\r\n",
            );
            for frame in frames {
                response.push_str("data: ");
                response.push_str(&serde_json::to_string(&frame).unwrap_or_default());
                response.push_str("\n\n");
            }
            response.into_bytes()
        }
    };
    let _ = stream.write_all(&response).await;
    let _ = stream.shutdown().await;
}

fn read_refusal_status(refusal: LoopbackReadError) -> u16 {
    match refusal {
        LoopbackReadError::Closed => 400,
        LoopbackReadError::HeadTooLarge => 431,
        LoopbackReadError::BodyTooLarge => 413,
    }
}

async fn refuse<S>(stream: &mut S, status: u16)
where
    S: AsyncWrite + Unpin,
{
    let _ = stream.write_all(&plain_status(status)).await;
    let _ = stream.shutdown().await;
}

fn is_loopback_origin(origin: &str) -> bool {
    url::Url::parse(origin)
        .ok()
        .and_then(|parsed| match parsed.host()? {
            url::Host::Domain(domain) => Some(domain.eq_ignore_ascii_case("localhost")),
            url::Host::Ipv4(v4) => Some(v4.is_loopback()),
            url::Host::Ipv6(v6) => Some(v6.is_loopback()),
        })
        .unwrap_or(false)
}

fn reason_phrase(status: u16) -> &'static str {
    match status {
        200 => "OK",
        202 => "Accepted",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        408 => "Request Timeout",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        _ => "Internal Server Error",
    }
}

fn plain_status(status: u16) -> Vec<u8> {
    format!(
        "HTTP/1.1 {status} {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        reason_phrase(status)
    )
    .into_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::mcp::server::executor::McpServerToolOutcome;
    use async_trait::async_trait;
    use serde_json::Value;
    use std::collections::HashMap;
    use tokio::io::AsyncReadExt;

    struct NoTools;

    #[async_trait]
    impl McpServerExecutor for NoTools {
        async fn execute_tool(
            &self,
            tool_name: &str,
            _arguments: HashMap<String, Value>,
        ) -> Result<McpServerToolOutcome, String> {
            Err(format!("no tool {tool_name} in this test"))
        }
    }

    /// Serves one connection over an in-memory pipe and returns the client
    /// end, which the test writes the request into.
    fn serve_one(auth: Arc<McpAuth>) -> tokio::io::DuplexStream {
        let (client, server) = tokio::io::duplex(64 * 1024);
        tokio::spawn(handle_connection(
            server,
            auth,
            Vec::new(),
            Arc::new(NoTools),
        ));
        client
    }

    async fn reply_within(client: &mut tokio::io::DuplexStream, within: Duration) -> String {
        let mut reply = Vec::new();
        tokio::time::timeout(within, client.read_to_end(&mut reply))
            .await
            .expect("the server must answer without waiting for the body")
            .expect("read reply");
        String::from_utf8_lossy(&reply).into_owned()
    }

    #[tokio::test]
    async fn a_request_without_the_token_is_answered_before_its_body_arrives() {
        let mut client = serve_one(Arc::new(McpAuth::new()));
        client
            .write_all(
                format!(
                    "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: {}\r\n\r\n",
                    MAX_BODY_BYTES
                )
                .as_bytes(),
            )
            .await
            .unwrap();

        let reply = reply_within(&mut client, Duration::from_secs(2)).await;

        assert!(reply.starts_with("HTTP/1.1 401 "), "{reply}");
    }

    #[tokio::test]
    async fn a_page_origin_is_refused_before_its_body_arrives() {
        let auth = Arc::new(McpAuth::new());
        let mut client = serve_one(auth.clone());
        client
            .write_all(
                format!(
                    "POST /mcp HTTP/1.1\r\nOrigin: https://example.com\r\nAuthorization: Bearer {}\r\nContent-Length: 1000\r\n\r\n",
                    auth.token()
                )
                .as_bytes(),
            )
            .await
            .unwrap();

        let reply = reply_within(&mut client, Duration::from_secs(2)).await;

        assert!(reply.starts_with("HTTP/1.1 403 "), "{reply}");
    }

    #[tokio::test]
    async fn an_admitted_request_is_read_across_packets_and_served() {
        let auth = Arc::new(McpAuth::new());
        let mut client = serve_one(auth.clone());
        let body = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}"#;
        let head = format!(
            "POST /mcp HTTP/1.1\r\nAuthorization: Bearer {}\r\nContent-Length: {}\r\n\r\n",
            auth.token(),
            body.len()
        );
        let (first, rest) = body.split_at(10);
        client.write_all(head.as_bytes()).await.unwrap();
        client.write_all(first.as_bytes()).await.unwrap();
        tokio::task::yield_now().await;
        client.write_all(rest.as_bytes()).await.unwrap();

        let reply = reply_within(&mut client, Duration::from_secs(5)).await;

        assert!(reply.starts_with("HTTP/1.1 200 "), "{reply}");
        assert!(reply.contains("\"protocolVersion\""), "{reply}");
    }

    #[tokio::test]
    async fn an_announced_body_over_the_cap_is_refused_unread() {
        let auth = Arc::new(McpAuth::new());
        let mut client = serve_one(auth.clone());
        client
            .write_all(
                format!(
                    "POST /mcp HTTP/1.1\r\nAuthorization: Bearer {}\r\nContent-Length: {}\r\n\r\n",
                    auth.token(),
                    MAX_BODY_BYTES + 1
                )
                .as_bytes(),
            )
            .await
            .unwrap();

        let reply = reply_within(&mut client, Duration::from_secs(2)).await;

        assert!(reply.starts_with("HTTP/1.1 413 "), "{reply}");
    }
}
