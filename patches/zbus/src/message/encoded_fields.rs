//! The encoded header fields, of which only those with a code that zbus knows are decoded.
//!
//! This file is not part of zbus 5.19.0. Skipping a field follows the header parser of zbus 6.9.0,
//! in its `src/message/parser/fields.rs`. Decoding an unknown field with zvariant to drop its value
//! wouldn't do: that looks up the file descriptors of its handles, and allows it one array and one
//! structure fewer than the D-Bus specification does, so a valid field could still end the
//! connection.

use zvariant::{
    Endian, Signature,
    serialized::{Data, Format},
};

use super::{FieldCode, Fields};
use crate::Result;

/// The header fields of a message, from the length of their array on.
pub(crate) struct EncodedFields<'bytes, 'fds> {
    all: Data<'bytes, 'fds>,
    /// The fields to decode one by one, where some of the others have an unknown code.
    known: Option<Vec<Data<'bytes, 'fds>>>,
}

impl<'bytes, 'fds> EncodedFields<'bytes, 'fds> {
    pub fn new(all: Data<'bytes, 'fds>) -> Self {
        let known = known_fields(&all);

        Self { all, known }
    }

    pub fn decode(&self) -> Result<Fields<'_>> {
        let fields = match &self.known {
            Some(known) => {
                let mut known = known.iter();
                Fields::collect(|| match known.next() {
                    Some(field) => field.deserialize().map(|(field, _)| Some(field)),
                    None => Ok(None),
                })?
            }
            None => self.all.deserialize()?.0,
        };

        Ok(fields)
    }
}

/// The fields that are not to be skipped, or `None` if that is all of them.
///
/// It is also `None` if a field can't be skipped, or if more of them have a known code than there
/// are such codes, as then one comes twice, which a bus refuses. Decoding all of them then tells
/// what is wrong, or takes the last of its kind, as zbus 5.19.0 did.
fn known_fields<'bytes, 'fds>(all: &Data<'bytes, 'fds>) -> Option<Vec<Data<'bytes, 'fds>>> {
    let context = all.context();
    let len = read_len(all.bytes(), 0, context.endian())?;
    let input = Input {
        bytes: all.bytes().get(..LEN_SIZE.checked_add(len)?)?,
        position: context.position(),
        endian: context.endian(),
    };

    let mut known = Vec::new();
    let mut unknown = false;
    let mut pos = LEN_SIZE;
    while pos < input.bytes.len() {
        let field = input.skip_padding(pos, 8)?;
        let code = *input.bytes.get(field)?;
        // The variant is in the array of the fields, and in the structure of its field.
        pos = input.skip_variant(field + 1, 2)?;
        if code > FieldCode::UnixFDs as u8 {
            unknown = true;
        } else if known.len() < MAX_KNOWN {
            // Code 0 is an error, which decoding the field tells.
            known.push(field..pos);
        } else {
            return None;
        }
    }

    unknown.then(|| known.into_iter().map(|field| all.slice(field)).collect())
}

/// The bytes of the header fields. Its methods tell where what they skip ends.
struct Input<'b> {
    bytes: &'b [u8],
    /// Where the bytes start in the message, on which the padding depends.
    position: usize,
    endian: Endian,
}

impl Input<'_> {
    /// Skip a variant in `depth` containers: the signature of its value, then the value.
    fn skip_variant(&self, pos: usize, depth: u8) -> Option<usize> {
        let end = pos + 1 + usize::from(*self.bytes.get(pos)?);
        let signature = self.bytes.get(pos + 1..end)?;
        // An empty signature is of no type, and D-Bus has no maybe type.
        if signature.is_empty() || signature.contains(&b'm') {
            return None;
        }
        let signature = Signature::from_bytes(signature).ok()?;

        // The length of the signature doesn't count the 0 that ends it.
        self.skip_value(end + 1, &signature, depth + 1)
    }

    /// Skip a value of the type of `signature`, in `depth` containers, reading no more of it than
    /// its padding and what tells where it ends.
    fn skip_value(&self, pos: usize, signature: &Signature, depth: u8) -> Option<usize> {
        // A value can be in no more containers, which also keeps the recursion bounded.
        if depth > MAX_DEPTH {
            return None;
        }
        let alignment = signature.alignment(Format::DBus);
        let pos = self.skip_padding(pos, alignment)?;

        match signature {
            // The length of a string, or of a signature, doesn't count the 0 that ends it.
            Signature::Str | Signature::ObjectPath => {
                let len = read_len(self.bytes, pos, self.endian)?;
                self.skip(pos + LEN_SIZE, len.checked_add(1)?)
            }
            Signature::Signature => self.skip(pos + 1, usize::from(*self.bytes.get(pos)?) + 1),
            Signature::Variant => self.skip_variant(pos, depth),
            Signature::Array(element) => self.skip_array(pos, element.alignment(Format::DBus)),
            Signature::Dict { .. } => self.skip_array(pos, 8),
            Signature::Structure(fields) => fields
                .iter()
                .try_fold(pos, |pos, field| self.skip_value(pos, field, depth + 1)),
            // The values of any other type are of a fixed size, which is their alignment.
            _ => self.skip(pos, alignment),
        }
    }

    /// Skip an array. Its length doesn't count the padding before its first element.
    fn skip_array(&self, pos: usize, element_alignment: usize) -> Option<usize> {
        let len = read_len(self.bytes, pos, self.endian)?;
        let first = self.skip_padding(pos + LEN_SIZE, element_alignment)?;

        self.skip(first, len)
    }

    /// Skip the padding up to the next multiple of `alignment` from the start of the message, all
    /// of whose bytes must be 0.
    fn skip_padding(&self, pos: usize, alignment: usize) -> Option<usize> {
        let end = pos + (self.position + pos).wrapping_neg() % alignment;
        let padding = self.bytes.get(pos..end)?;

        padding.iter().all(|byte| *byte == 0).then_some(end)
    }

    fn skip(&self, pos: usize, len: usize) -> Option<usize> {
        pos.checked_add(len).filter(|end| *end <= self.bytes.len())
    }
}

/// The length of a string or an array, at `pos` in `bytes`.
fn read_len(bytes: &[u8], pos: usize, endian: Endian) -> Option<usize> {
    let len = bytes.get(pos..pos + LEN_SIZE)?;

    Some(endian.read_u32(len) as usize)
}

/// The size of the length of a string or an array.
const LEN_SIZE: usize = 4;
/// The most containers that a value can be in.
const MAX_DEPTH: u8 = 64;
/// How many fields have a known code, which bounds what a peer can have kept in memory.
const MAX_KNOWN: usize = FieldCode::UnixFDs as usize;
