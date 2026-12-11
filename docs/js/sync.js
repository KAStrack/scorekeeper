// Peer-to-peer sharing between phones on the same Wi-Fi.
//
// No server of any kind is involved: the WebRTC offer/answer is carried by QR
// codes (or a copied link/code), and only local network ("host") candidates
// are used, so both phones must be able to reach each other directly.

const RTC_CONFIG = { iceServers: [] };
const CHANNEL = 'score';

// ---- Encoding SDP into a short text code -------------------------------

function toBase64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '==='.slice((b.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function canCompress(format) {
  try { new CompressionStream(format); return true; } catch { return false; }
}

// Lines that only matter for audio/video and are safe to drop for a
// data-channel-only connection; keeps the QR code smaller.
function slimSdp(sdp) {
  return sdp.split(/\r?\n/).filter(l => l && !/^a=(extmap-allow-mixed|msid-semantic)/.test(l)).join('\r\n') + '\r\n';
}

export async function encodeSdp(sdp) {
  const bytes = new TextEncoder().encode(slimSdp(sdp));
  if (canCompress('deflate-raw')) return 'z' + toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
  if (canCompress('deflate')) return 'd' + toBase64Url(await pipe(bytes, new CompressionStream('deflate')));
  return 'r' + toBase64Url(bytes);
}

export async function decodeSdp(code) {
  code = String(code || '').trim();
  const m = code.match(/[#&?]join=([A-Za-z0-9_-]+)/);
  if (m) code = m[1];
  const kind = code[0];
  const bytes = fromBase64Url(code.slice(1));
  let out;
  if (kind === 'z') out = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (kind === 'd') out = await pipe(bytes, new DecompressionStream('deflate'));
  else if (kind === 'r') out = bytes;
  else throw new Error('Not a valid code');
  const sdp = new TextDecoder().decode(out);
  if (!sdp.startsWith('v=0')) throw new Error('Not a valid code');
  return sdp;
}

function waitForIce(pc, ms = 3000) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    const t = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

function wireChannel(ch, peer, handlers) {
  ch.onopen = () => { peer.status = 'open'; handlers.onStatus?.(peer); };
  ch.onclose = () => { peer.status = 'closed'; handlers.onStatus?.(peer); };
  ch.onerror = () => {};
  ch.onmessage = ev => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handlers.onMessage?.(msg, peer);
  };
}

function watchConnection(pc, peer, handlers) {
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'failed' || s === 'closed') {
      if (peer.status !== 'closed') { peer.status = 'closed'; handlers.onStatus?.(peer); }
    } else if (s === 'disconnected') {
      if (peer.status === 'open') { peer.status = 'unstable'; handlers.onStatus?.(peer); }
    } else if (s === 'connected' && peer.status === 'unstable') {
      peer.status = 'open'; handlers.onStatus?.(peer);
    }
  };
}

function send(peer, msg) {
  if (peer.channel && peer.channel.readyState === 'open') {
    try { peer.channel.send(JSON.stringify(msg)); return true; } catch { /* ignore */ }
  }
  return false;
}

// ---- Main phone --------------------------------------------------------

export class Host {
  constructor(handlers) {
    this.handlers = handlers; // { onMessage(msg, peer), onStatus(peer) }
    this.peers = new Set();
  }

  // Create an invitation for one more phone. Returns { peer, code }.
  async invite() {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const peer = { pc, status: 'waiting', channel: null };
    peer.channel = pc.createDataChannel(CHANNEL, { ordered: true });
    wireChannel(peer.channel, peer, this.handlers);
    watchConnection(pc, peer, this.handlers);
    this.peers.add(peer);
    await pc.setLocalDescription(await pc.createOffer());
    await waitForIce(pc);
    return { peer, code: await encodeSdp(pc.localDescription.sdp) };
  }

  async acceptReply(peer, code) {
    const sdp = await decodeSdp(code);
    await peer.pc.setRemoteDescription({ type: 'answer', sdp });
  }

  drop(peer) {
    try { peer.channel?.close(); } catch { /* ignore */ }
    try { peer.pc.close(); } catch { /* ignore */ }
    this.peers.delete(peer);
  }

  get connectedCount() {
    let n = 0;
    for (const p of this.peers) if (p.status === 'open' || p.status === 'unstable') n++;
    return n;
  }

  send(peer, msg) { return send(peer, msg); }

  broadcast(msg) {
    for (const p of this.peers) send(p, msg);
  }

  closeAll(msg) {
    if (msg) this.broadcast(msg);
    for (const p of [...this.peers]) this.drop(p);
  }
}

// ---- Joining phone -----------------------------------------------------

export class Guest {
  constructor(handlers) {
    this.handlers = handlers;
    this.peer = null;
  }

  // Accept the main phone's invitation; returns the reply code to show it.
  async accept(inviteCode) {
    this.close();
    const sdp = await decodeSdp(inviteCode);
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const peer = { pc, status: 'waiting', channel: null };
    this.peer = peer;
    pc.ondatachannel = ev => {
      peer.channel = ev.channel;
      wireChannel(ev.channel, peer, this.handlers);
      if (ev.channel.readyState === 'open') { peer.status = 'open'; this.handlers.onStatus?.(peer); }
    };
    watchConnection(pc, peer, this.handlers);
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await waitForIce(pc);
    return encodeSdp(pc.localDescription.sdp);
  }

  get connected() { return !!this.peer && (this.peer.status === 'open' || this.peer.status === 'unstable'); }

  send(msg) { return this.peer ? send(this.peer, msg) : false; }

  close() {
    if (!this.peer) return;
    const p = this.peer;
    this.peer = null;
    try { p.channel?.close(); } catch { /* ignore */ }
    try { p.pc.close(); } catch { /* ignore */ }
  }
}

export const sharingSupported = () => typeof RTCPeerConnection === 'function';
