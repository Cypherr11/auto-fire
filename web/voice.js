// AUTO FIRE — squad voice chat. Audio goes directly between teammates' browsers (WebRTC, peer-to-peer);
// the game server only passes the short "how to connect" messages between players on the same team.
// Push-to-talk: your mic is silent unless you hold V / the 🎙 button (or turn on open mic).
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export class Voice {
  setMuted(m) { for (const p of this.peers.values()) if (p.audio) p.audio.muted = m; }
  constructor(send, myId) {
    this.send = send; this.myId = myId;
    this.peers = new Map(); // id -> { pc, audio, analyser }
    this.track = null; this.ptt = false; this.open = false; this.enabled = false;
    this.ctx = null; this.buf = new Uint8Array(256);
  }
  get supported() { return !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }

  // ask for the microphone (browser shows a permission prompt once)
  async enableMic() {
    if (this.track) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.track = stream.getAudioTracks()[0];
      this.track.enabled = false;
      this.local = this.watch(stream);
      for (const p of this.peers.values()) this.attachTrack(p);
      return true;
    } catch (err) { console.warn('mic blocked', err); return false; }
  }
  setPTT(on) { this.ptt = on; this.apply(); }
  setOpenMic(on) { this.open = on; this.apply(); }
  apply() { if (this.track) this.track.enabled = this.ptt || this.open; }
  get talking() { return !!(this.track && this.track.enabled); }

  // connect to every human teammate (the lower id makes the offer, so only one side starts)
  join(teammateIds) {
    this.enabled = true;
    for (const id of teammateIds) if (!this.peers.has(id) && id !== this.myId) { this.make(id); if (this.myId < id) this.offer(id); }
  }
  make(id) {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const p = { pc, audio: null, analyser: null };
    this.peers.set(id, p);
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'rtc', to: id, data: { ice: e.candidate.toJSON() } }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      p.audio = new Audio(); p.audio.srcObject = stream; p.audio.autoplay = true; p.audio.play().catch(() => {});
      p.analyser = this.watch(stream);
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.drop(id); };
    return p;
  }
  attachTrack(p) {
    const tr = p.pc.getTransceivers()[0];
    if (tr && this.track) { tr.direction = 'sendrecv'; tr.sender.replaceTrack(this.track).catch(() => {}); }
  }
  async offer(id) {
    const p = this.peers.get(id);
    p.pc.addTransceiver('audio', { direction: 'sendrecv' });
    this.attachTrack(p);
    const o = await p.pc.createOffer();
    await p.pc.setLocalDescription(o);
    this.send({ t: 'rtc', to: id, data: { sdp: { type: p.pc.localDescription.type, sdp: p.pc.localDescription.sdp } } });
  }
  async onSignal(from, data) {
    if (!this.enabled || !data) return;
    const p = this.peers.get(from) || this.make(from);
    try {
      if (data.sdp) {
        await p.pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          const tr = p.pc.getTransceivers()[0]; if (tr) tr.direction = 'sendrecv';
          this.attachTrack(p);
          const a = await p.pc.createAnswer();
          await p.pc.setLocalDescription(a);
          this.send({ t: 'rtc', to: from, data: { sdp: { type: p.pc.localDescription.type, sdp: p.pc.localDescription.sdp } } });
        }
      } else if (data.ice) await p.pc.addIceCandidate(data.ice);
    } catch (err) { console.warn('voice signal', err); }
  }
  // speaking indicator: measure loudness of a stream
  watch(stream) {
    try {
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      const src = this.ctx.createMediaStreamSource(stream), an = this.ctx.createAnalyser();
      an.fftSize = 256; src.connect(an);
      return an;
    } catch { return null; }
  }
  level(an) {
    if (!an) return 0;
    an.getByteTimeDomainData(this.buf);
    let s = 0; for (const v of this.buf) s += (v - 128) * (v - 128);
    return Math.sqrt(s / this.buf.length) / 128;
  }
  speaking(id) { const p = this.peers.get(id); return !!p && this.level(p.analyser) > 0.04; }
  connected(id) { const p = this.peers.get(id); return !!p && p.pc.connectionState === 'connected'; }
  drop(id) { const p = this.peers.get(id); if (!p) return; try { p.pc.close(); } catch { /* closed */ } if (p.audio) p.audio.srcObject = null; this.peers.delete(id); }
  close() { for (const id of [...this.peers.keys()]) this.drop(id); if (this.track) this.track.stop(); this.enabled = false; }
}
