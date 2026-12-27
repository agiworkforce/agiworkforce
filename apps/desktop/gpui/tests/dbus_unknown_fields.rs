//! The connection to D-Bus must outlive a message from a newer or a hostile peer
//! (RUSTSEC-2026-0724). The window toolkit reaches the bus through zbus 5, for which no fixed
//! release exists, so this runs against the repaired copy in `patches/zbus`.
#![cfg(target_os = "linux")]

use std::io::Write;
use std::net::Shutdown;
use std::os::fd::OwnedFd;
use std::os::unix::net::UnixStream;
use std::sync::Arc;

use async_io::{block_on, Async};
use zbus::blocking::{connection::Builder, MessageIterator};
use zbus::connection::socket::ReadHalf;
use zbus::message::Flags;
use zbus::{Guid, Message};

const PATH: u8 = 1;
const INTERFACE: u8 = 2;
const MEMBER: u8 = 3;
const REPLY_SERIAL: u8 = 5;
const SIGNATURE: u8 = 8;
const UNIX_FDS: u8 = 9;
/// The first code that the D-Bus specification leaves undefined.
const UNKNOWN: u8 = 10;

fn text_field(code: u8, kind: u8, text: &str) -> Vec<u8> {
    let mut field = vec![code, 1, kind, 0];
    field.extend(u32::try_from(text.len()).unwrap().to_le_bytes());
    field.extend(text.as_bytes());
    field.push(0);
    field
}

fn pad(bytes: &mut Vec<u8>) {
    bytes.resize(bytes.len().next_multiple_of(8), 0);
}

/// A signal whose body is the number 7, with `extra` between the fields that every signal has.
fn signal(member: &str, flags: u8, extra: &[Vec<u8>]) -> Vec<u8> {
    let first = [text_field(PATH, b'o', "/org/example")];
    let last = [
        text_field(INTERFACE, b's', "org.example.Test"),
        text_field(MEMBER, b's', member),
        vec![SIGNATURE, 1, b'g', 0, 1, b'u', 0],
    ];
    let mut fields = Vec::new();
    for field in first.iter().chain(extra).chain(&last) {
        pad(&mut fields);
        fields.extend(field);
    }

    let mut message = vec![b'l', 4, flags, 1];
    message.extend(4u32.to_le_bytes());
    message.extend(1u32.to_le_bytes());
    message.extend(u32::try_from(fields.len()).unwrap().to_le_bytes());
    message.extend(fields);
    pad(&mut message);
    message.extend(7u32.to_le_bytes());
    message
}

/// What a connection reads of `messages` before the peer hangs up, which it reads as an error.
fn received(messages: &[Vec<u8>]) -> Vec<zbus::Result<Message>> {
    let (socket, mut peer) = UnixStream::pair().unwrap();
    let connection = Builder::authenticated_socket(Async::new(socket).unwrap(), Guid::generate())
        .unwrap()
        .p2p()
        .build()
        .unwrap();
    let received = MessageIterator::from(&connection);
    peer.write_all(&messages.concat()).unwrap();
    peer.shutdown(Shutdown::Write).unwrap();
    received.collect()
}

fn assert_read(what: &str, message: &zbus::Result<Message>, member: &str) {
    let message = message
        .as_ref()
        .unwrap_or_else(|error| panic!("{what} ended the connection: {error}"));
    let header = message.header();
    assert_eq!(header.path().unwrap().as_str(), "/org/example", "{what}");
    assert_eq!(
        header.interface().unwrap().as_str(),
        "org.example.Test",
        "{what}"
    );
    assert_eq!(header.member().unwrap().as_str(), member, "{what}");
    assert_eq!(message.body().deserialize::<u32>().unwrap(), 7, "{what}");
}

/// 32 arrays, the most that a signature can have, one in another.
fn nested_arrays() -> Vec<u8> {
    let mut field = vec![UNKNOWN, 33];
    field.extend([b'a'; 32]);
    field.extend([b'y', 0]);
    for inner in (0..32u32).rev() {
        field.extend((inner * 4).to_le_bytes());
    }
    field
}

/// As many variants, one in another, as fit in the 64 containers that a message can nest. The
/// array of the fields and the structure of this one are two of those.
fn nested_variants() -> Vec<u8> {
    let mut field = vec![UNKNOWN];
    for _ in 0..61 {
        field.extend([1, b'v', 0]);
    }
    field.extend([1, b'y', 0, 7]);
    field
}

#[test]
fn a_header_field_with_an_unknown_code_is_ignored() {
    let text = text_field(UNKNOWN, b's', "new");
    let dict = [
        &[UNKNOWN, 5][..],
        b"a{sv}\0",
        &[10, 0, 0, 0, 0, 0, 0, 0],
        &[1, 0, 0, 0, b'k', 0, 1, b'y', 0, 9],
    ]
    .concat();
    let structure = [&[UNKNOWN, 4][..], b"(yg)\0\0", &[7, 1, b'u', 0]].concat();
    for (what, fields) in [
        ("a text", vec![text.clone()]),
        ("the last code", vec![text_field(u8::MAX, b's', "new")]),
        ("a text and a dictionary", vec![text, dict]),
        ("a structure", vec![structure]),
        // It names a file descriptor that did not come along, which nobody but its reader needs.
        ("a handle", vec![vec![UNKNOWN, 1, b'h', 0, 7, 0, 0, 0]]),
        ("nested arrays", vec![nested_arrays()]),
        ("nested variants", vec![nested_variants()]),
    ] {
        let messages = received(&[signal("New", 0, &fields), signal("Next", 0, &[])]);
        assert_read(what, &messages[0], "New");
        assert_read(what, &messages[1], "Next");
    }
}

/// When file descriptors came along with the handshake, the header fields are read a first time, to
/// tell how many of those belong to the message.
#[test]
fn an_unknown_field_is_ignored_where_descriptors_came_with_the_handshake() {
    let descriptors = vec![UNIX_FDS, 1, b'u', 0, 1, 0, 0, 0];
    let handle = vec![UNKNOWN, 1, b'h', 0, 7, 0, 0, 0];
    let mut bytes = signal("New", 0, &[descriptors, handle]);
    let (socket, peer) = UnixStream::pair().unwrap();
    let mut socket = Arc::new(Async::new(socket).unwrap());
    let mut received = vec![OwnedFd::from(peer)];

    let message = block_on(socket.receive_message(0, &mut bytes, &mut received));

    assert_read("a handle", &message, "New");
    assert_eq!(message.unwrap().data().fds().len(), 1);
    assert!(received.is_empty());
}

#[test]
fn an_unknown_header_flag_is_ignored() {
    let messages = received(&[signal("New", 0x81, &[]), signal("Next", 0, &[])]);
    assert_read("an unknown flag", &messages[0], "New");
    assert_read("an unknown flag", &messages[1], "Next");
    let flags = messages[0].as_ref().unwrap().primary_header().flags();
    assert_eq!(flags, Flags::NoReplyExpected);
}

#[test]
fn a_broken_header_field_still_ends_the_connection() {
    let unknown = text_field(UNKNOWN, b's', "new");
    let zero = text_field(0, b's', "new");
    let bad_path = text_field(PATH, b's', "/org");
    let bad_serial = vec![REPLY_SERIAL, 1, b'u', 0, 0, 0, 0, 0];
    let mut endless = unknown.clone();
    endless[4..8].fill(0xff);
    let mut repeated = vec![text_field(PATH, b'o', "/org/example"); 9];
    repeated.push(unknown.clone());
    for (what, fields) in [
        ("code 0", vec![zero.clone()]),
        ("a path that is a text", vec![bad_path.clone()]),
        ("a reply to serial 0", vec![bad_serial]),
        ("a value past the end", vec![endless]),
        ("a path that comes ten times", repeated),
        ("code 0 after an unknown one", vec![unknown.clone(), zero]),
        ("a bad path after an unknown one", vec![unknown, bad_path]),
    ] {
        let messages = received(&[signal("New", 0, &fields), signal("Next", 0, &[])]);
        assert!(matches!(messages[..], [Err(_)]), "{what}: {messages:?}");
    }
}
