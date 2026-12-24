import { Decoder, Encoder, type Packet } from "socket.io-parser";
import { withoutNationalIds } from "@/lib/privacy/strip-national-ids";

/**
 * Socket.IO's standard encoder, except that every outgoing packet (a
 * broadcast, an emit to one device, a reply) has its players' EBU numbers
 * removed first. See `withoutNationalIds`. Incoming packets are untouched:
 * a pair joining still sends its numbers for the duplicate check.
 */
class PrivateEncoder extends Encoder {
  override encode(packet: Packet) {
    return super.encode({ ...packet, data: withoutNationalIds(packet.data) });
  }
}

/** The parser the Socket.IO server is created with (its `parser` option). */
export const privateParser = { Encoder: PrivateEncoder, Decoder };
