//! Reads one HTTP/1.1 request on the app's loopback listeners (the webhook,
//! MCP and realtime pairing servers) in two steps: the head first, so the
//! listener can refuse a caller from its headers, and the body only after the
//! caller is admitted. Neither step waits on its own; every listener wraps
//! both in its own deadline and holds a connection permit around them.

use tokio::io::{AsyncRead, AsyncReadExt};

const HEAD_END: &[u8] = b"\r\n\r\n";

/// Why a request could not be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoopbackReadError {
    /// The caller closed the connection, or the socket failed, before the
    /// part being read was complete.
    Closed,
    /// The head ran past the listener's cap before its blank line.
    HeadTooLarge,
    /// The announced body is larger than the listener accepts.
    BodyTooLarge,
}

/// Reads until the blank line that ends the headers, however many packets
/// that takes, and never more than `max_head_bytes` of head. Returns the head
/// without its blank line, and whatever of the body arrived with it.
pub async fn read_head<S>(
    stream: &mut S,
    max_head_bytes: usize,
) -> Result<(String, Vec<u8>), LoopbackReadError>
where
    S: AsyncRead + Unpin,
{
    let mut received: Vec<u8> = Vec::with_capacity(1024);
    let mut chunk = [0_u8; 2048];
    loop {
        let read = stream
            .read(&mut chunk)
            .await
            .map_err(|_| LoopbackReadError::Closed)?;
        if read == 0 {
            return Err(LoopbackReadError::Closed);
        }
        let search_from = received.len().saturating_sub(HEAD_END.len() - 1);
        received.extend_from_slice(&chunk[..read]);
        let end = received[search_from..]
            .windows(HEAD_END.len())
            .position(|window| window == HEAD_END)
            .map(|found| search_from + found);
        match end {
            Some(end) if end > max_head_bytes => return Err(LoopbackReadError::HeadTooLarge),
            Some(end) => {
                let body = received.split_off(end + HEAD_END.len());
                received.truncate(end);
                return Ok((String::from_utf8_lossy(&received).into_owned(), body));
            }
            None if received.len() > max_head_bytes => return Err(LoopbackReadError::HeadTooLarge),
            None => {}
        }
    }
}

/// Reads exactly `length` body bytes, starting from the `early` bytes that
/// came with the head. A length over `max_body_bytes` is refused before
/// anything more is read.
pub async fn read_body<S>(
    stream: &mut S,
    mut early: Vec<u8>,
    length: usize,
    max_body_bytes: usize,
) -> Result<Vec<u8>, LoopbackReadError>
where
    S: AsyncRead + Unpin,
{
    if length > max_body_bytes {
        return Err(LoopbackReadError::BodyTooLarge);
    }
    if early.len() >= length {
        early.truncate(length);
        return Ok(early);
    }
    let already = early.len();
    early.resize(length, 0);
    stream
        .read_exact(&mut early[already..])
        .await
        .map_err(|_| LoopbackReadError::Closed)?;
    Ok(early)
}

/// The value of the first header named `name` (any case) in a head returned
/// by [`read_head`].
pub fn header<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    head.split("\r\n").skip(1).find_map(|line| {
        let (key, value) = line.split_once(':')?;
        key.trim()
            .eq_ignore_ascii_case(name)
            .then_some(value.trim())
    })
}

/// The announced body length: `Some(0)` when there is no `Content-Length`,
/// `None` when it is not a number, is given twice with different values, or
/// comes with `Transfer-Encoding`, which these listeners do not accept.
pub fn content_length(head: &str) -> Option<usize> {
    let mut length: Option<usize> = None;
    for line in head.split("\r\n").skip(1) {
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        let key = key.trim();
        if key.eq_ignore_ascii_case("transfer-encoding") {
            return None;
        }
        if key.eq_ignore_ascii_case("content-length") {
            let parsed: usize = value.trim().parse().ok()?;
            if length.is_some_and(|known| known != parsed) {
                return None;
            }
            length = Some(parsed);
        }
    }
    Some(length.unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::AsyncWriteExt;

    #[tokio::test]
    async fn a_head_split_across_packets_is_read_whole_with_its_early_body() {
        let (mut client, mut server) = tokio::io::duplex(64);
        let writer = tokio::spawn(async move {
            client.write_all(b"POST /x HTTP/1.1\r\nHo").await.unwrap();
            client
                .write_all(b"st: a\r\nContent-Length: 4\r\n\r\nab")
                .await
                .unwrap();
            client.write_all(b"cd").await.unwrap();
        });

        let (head, early) = read_head(&mut server, 1024).await.unwrap();
        let body = read_body(&mut server, early, 4, 16).await.unwrap();
        writer.await.unwrap();

        assert_eq!(head, "POST /x HTTP/1.1\r\nHost: a\r\nContent-Length: 4");
        assert_eq!(body, b"abcd");
        assert_eq!(header(&head, "host"), Some("a"));
        assert_eq!(content_length(&head), Some(4));
    }

    #[tokio::test]
    async fn a_head_past_the_cap_is_refused_without_its_blank_line() {
        let (mut client, mut server) = tokio::io::duplex(4096);
        client
            .write_all(format!("POST / HTTP/1.1\r\nX: {}", "a".repeat(200)).as_bytes())
            .await
            .unwrap();

        assert_eq!(
            read_head(&mut server, 64).await,
            Err(LoopbackReadError::HeadTooLarge)
        );
    }

    #[tokio::test]
    async fn an_oversized_body_is_refused_before_any_of_it_is_read() {
        let (_client, mut server) = tokio::io::duplex(64);

        assert_eq!(
            read_body(&mut server, Vec::new(), 17, 16).await,
            Err(LoopbackReadError::BodyTooLarge)
        );
    }

    #[test]
    fn an_unbounded_or_contradictory_length_is_refused() {
        assert_eq!(content_length("POST / HTTP/1.1\r\nHost: a"), Some(0));
        assert_eq!(
            content_length("POST / HTTP/1.1\r\nTransfer-Encoding: chunked"),
            None
        );
        assert_eq!(
            content_length("POST / HTTP/1.1\r\nContent-Length: 2\r\nContent-Length: 3"),
            None
        );
        assert_eq!(content_length("POST / HTTP/1.1\r\nContent-Length: x"), None);
    }
}
