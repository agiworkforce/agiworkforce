//! How an integration test starts the built program. Everything it sends to
//! another host ends at a proxy on this machine that answers nothing, and it
//! sees none of the keys of whoever runs the tests.

#![allow(dead_code)]

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::process::Command;
use std::sync::{Arc, Mutex};

const NOTHING_LISTENS: &str = "http://127.0.0.1:9";

pub fn agi() -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_agi"));
    keep_inside(&mut command, NOTHING_LISTENS);
    command
        .env("AGIWORKFORCE_API_BASE", NOTHING_LISTENS)
        .env("AGI_AUTH_BASE", NOTHING_LISTENS)
        .env("AGIWORKFORCE_NO_KEYRING", "1")
        .env_remove("AGIWORKFORCE_JWT");
    command
}

fn keep_inside(command: &mut Command, proxy: &str) {
    for (name, _) in std::env::vars_os() {
        if name.to_string_lossy().ends_with("_API_KEY") {
            command.env_remove(name);
        }
    }
    for name in ["HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY"] {
        command.env(name, proxy).env(name.to_lowercase(), proxy);
    }
    for name in ["NO_PROXY", "no_proxy"] {
        command.env(name, "127.0.0.1,localhost,::1");
    }
}

/// Everything outside this machine: it takes each connection the program
/// makes to another host, notes where it was going and closes it.
pub struct Outside {
    address: String,
    wanted: Arc<Mutex<Vec<String>>>,
}

impl Outside {
    pub fn closed() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind the proxy");
        let address = format!("http://{}", listener.local_addr().expect("address"));
        let wanted = Arc::new(Mutex::new(Vec::new()));
        let noted = Arc::clone(&wanted);
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut line = String::new();
                let _ = BufReader::new(stream).read_line(&mut line);
                noted.lock().expect("notes").push(line.trim().to_string());
            }
        });
        Self { address, wanted }
    }

    pub fn hold(&self, command: &mut Command) {
        keep_inside(command, &self.address);
    }

    pub fn wanted(&self) -> Vec<String> {
        self.wanted.lock().expect("notes").clone()
    }
}

#[derive(Clone, Debug)]
pub struct Request {
    pub path: String,
    pub head: String,
    pub body: String,
}

/// A program at an address a person set: it speaks each provider's protocol
/// and notes every request.
pub struct Gateway {
    pub host: String,
    requests: Arc<Mutex<Vec<Request>>>,
}

impl Gateway {
    pub fn answering(answer: &str) -> Self {
        let answer = answer.to_string();
        Self::replying(move |request| (200, reply_to(request, &answer)))
    }

    /// `reply` gives the status, the content type and the body.
    pub fn replying(
        reply: impl Fn(&Request) -> (u16, (&'static str, String)) + Send + 'static,
    ) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind the gateway");
        let host = listener.local_addr().expect("address").to_string();
        let requests = Arc::new(Mutex::new(Vec::new()));
        let noted = Arc::clone(&requests);
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream);
                let Some(request) = read_request(&mut reader) else {
                    continue;
                };
                let (status, (kind, reply)) = reply(&request);
                noted.lock().expect("notes").push(request);
                let _ = write!(
                    reader.get_mut(),
                    "HTTP/1.1 {status} X\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{reply}",
                    reply.len()
                );
            }
        });
        Self { host, requests }
    }

    pub fn requests(&self) -> Vec<Request> {
        self.requests.lock().expect("notes").clone()
    }

    pub fn chats(&self) -> Vec<Request> {
        let asks = |request: &Request| request.head.starts_with("POST");
        self.requests().into_iter().filter(asks).collect()
    }
}

fn read_request(reader: &mut BufReader<std::net::TcpStream>) -> Option<Request> {
    let mut head = String::new();
    let mut length = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).ok()? == 0 || line == "\r\n" {
            break;
        }
        if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
            length = value.trim().parse().unwrap_or(0);
        }
        head.push_str(&line);
    }
    let path = head.split_whitespace().nth(1)?.to_string();
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    Some(Request {
        path,
        head,
        body: String::from_utf8_lossy(&body).into_owned(),
    })
}

pub fn reply_to(request: &Request, answer: &str) -> (&'static str, String) {
    let stream = "text/event-stream";
    if !request.head.starts_with("POST") {
        let list = serde_json::json!({ "object": "list", "data": [] });
        return ("application/json", list.to_string());
    }
    if request.path.ends_with("/messages") {
        let events = [
            serde_json::json!({ "type": "message_start", "message": { "id": "t", "usage": { "input_tokens": 1, "output_tokens": 1 } } }),
            serde_json::json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "text", "text": "" } }),
            serde_json::json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "text_delta", "text": answer } }),
            serde_json::json!({ "type": "content_block_stop", "index": 0 }),
            serde_json::json!({ "type": "message_delta", "delta": { "stop_reason": "end_turn" }, "usage": { "output_tokens": 1 } }),
            serde_json::json!({ "type": "message_stop" }),
        ];
        let wire = events.iter().map(|event| {
            let name = event["type"].as_str().unwrap_or_default();
            format!("event: {name}\ndata: {event}\n\n")
        });
        return (stream, wire.collect());
    }
    if request.path.contains(":streamGenerateContent") {
        let chunk = serde_json::json!({
            "candidates": [{ "content": { "role": "model", "parts": [{ "text": answer }] }, "finishReason": "STOP" }],
            "usageMetadata": { "promptTokenCount": 1, "candidatesTokenCount": 1 },
        });
        return (stream, format!("data: {chunk}\n\n"));
    }
    let chunk = |delta: serde_json::Value, finish: Option<&str>| {
        serde_json::json!({
            "id": "t", "object": "chat.completion.chunk",
            "choices": [{ "index": 0, "delta": delta, "finish_reason": finish }],
        })
    };
    let text = chunk(serde_json::json!({ "content": answer }), None);
    let end = chunk(serde_json::json!({}), Some("stop"));
    (
        stream,
        format!("data: {text}\n\ndata: {end}\n\ndata: [DONE]\n\n"),
    )
}
