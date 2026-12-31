// Un salon vocal, dans le navigateur. La base dit qui est là (collection « voice », un document par personne) et sert à se donner
// rendez-vous (« calls », un document par paire d'appareils) ; les voix, elles, vont directement d'un appareil à l'autre.
// Même langage que l'app Android 1.4 (VoiceRoom.java et VoicePeer.java) : les deux se parlent. Ne rien y changer d'un seul côté.
import { backend } from './backend.js';

const BEAT = 180000; // chacun confirme sa présence toutes les 3 minutes…
const STALE = 420000; // …et passe pour parti au bout de 7
const ALONE = 30 * 60000; // seul dans le salon
const QUIET = 120 * 60000; // personne n'a parlé
// Ces serveurs disent seulement à l'appareil quelle est son adresse vue de l'extérieur : aucune voix n'y passe
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const ABC = 'abcdefghijkmnpqrstuvwxyz23456789';

const clock = () => performance.now();
const newSid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => ABC[x % ABC.length]).join('');

export class Room {
  // o : { id, me, name, person, muted, gains, sink, ctx, changed(), left(raison) } ; le micro arrive par use()
  constructor(o) {
    Object.assign(this, o, { sid: newSid(), peers: new Map(), seats: new Map(), calls: new Map(), online: false, speaking: false, skew: 0, ticks: 0, said: '' });
    this.company = this.talk = clock();
    this.beat();
    this.stops = [backend().onSeats((l) => this.arrived(l)), backend().watchCalls((c) => {
      if (this.closed) return;
      this.calls = c;
      for (const p of this.peers.values()) this.follow(p);
    }, () => this.out('refused'))];
    this.timer = setInterval(() => this.tick(), 1000);
  }

  /* ---------- Présence ---------- */

  async beat() {
    this.beatAt = Infinity; // une seule demande à la fois
    const sent = Date.now();
    try {
      await (this.acked ? backend().keepSeat() : backend().sit({ room: this.id, sid: this.sid, name: this.name, person: this.person }));
      this.wrote = this.acked ? null : (sent + Date.now()) / 2;
      this.acked = true;
      this.beatAt = clock() + BEAT;
      if (!this.closed) this.arrived();
    } catch (e) {
      if (e.code === 'permission-denied') this.out('refused');
      this.beatAt = clock() + 15000;
    }
  }

  arrived(list = this.all || []) {
    if (this.closed) return;
    this.all = list;
    const mine = list.find((s) => s.uid === this.me);
    if (mine?.sid === this.sid) {
      if (this.acked) this.seated = true;
      if (this.wrote && mine.at) { this.skew = mine.at - this.wrote; this.wrote = null; } // heure de la base moins celle de l'appareil
    } else if (this.seated) { this.out('removed'); return; }
    this.online = this.acked;
    this.seats = new Map(list.filter((s) => s.room === this.id).map((s) => [s.uid, s]));
    this.meet();
    this.changed();
  }

  present(seat) { return Date.now() + this.skew - (seat.at || 0) < STALE; }

  // Ouvre une liaison avec chaque arrivant, ferme celles de ceux qui sont partis
  meet() {
    for (const [uid, p] of this.peers) {
      const seat = this.seats.get(uid);
      if (seat?.sid === p.sid && (p.connected || this.present(seat))) continue;
      this.peers.delete(uid);
      p.close();
      this.linked();
    }
    for (const [uid, seat] of this.seats) {
      if (uid === this.me || this.peers.has(uid) || !this.present(seat) || this.peers.size >= 9) continue;
      const p = new Peer(this, uid, seat);
      this.peers.set(uid, p);
      this.follow(p);
      if (p.caller) p.offer(true);
    }
  }

  pair(uid) { return this.me < uid ? `${this.me}_${uid}` : `${uid}_${this.me}`; }

  // Donne à la liaison sa fiche d'échange, si elle parle bien de nos deux présences actuelles
  follow(p) {
    const d = this.calls.get(this.pair(p.uid));
    if (d && d.as === (p.caller ? this.sid : p.sid) && d.bs === (p.caller ? p.sid : this.sid)) p.update(d);
  }

  // whole : première écriture d'un échange, elle efface ce que contenait la fiche
  async write(p, values, whole) {
    const both = { who: p.caller ? [this.me, p.uid] : [p.uid, this.me], as: p.caller ? this.sid : p.sid, bs: p.caller ? p.sid : this.sid };
    try {
      await backend().writeCall(this.pair(p.uid), whole ? { ...values, ...both } : values, whole);
      return true;
    } catch (e) {
      if (e.code === 'permission-denied') this.out('refused');
      return false;
    }
  }

  /* ---------- Vie du salon ---------- */

  tick() {
    const now = clock();
    this.ticks += 1;
    if (now > this.beatAt) this.beat();
    if (this.ticks % 5 === 0) this.meet();
    for (const p of this.peers.values()) p.tick(now);
    if (!document.hidden && this.ticks % 2 === 0) for (const p of this.peers.values()) p.measure();
    if (this.ticks === 15) this.tidy();
    if (this.peers.size) this.company = now;
    if (this.speaking || [...this.peers.values()].some((p) => p.speaking)) this.talk = now;
    if (now - this.company > ALONE) this.out('alone');
    else if (now - this.talk > QUIET) this.out('quiet');
  }

  // Efface les fiches d'échange laissées par une ancienne présence, par exemple après un arrêt brutal
  tidy() {
    for (const [id, d] of this.calls) if (d.as !== this.sid && d.bs !== this.sid) backend().eraseCall(id);
  }

  // Le réseau vient de changer, ou la page revient à l'écran : inutile d'attendre
  hurry() {
    for (const p of this.peers.values()) p.hurry();
    this.beatAt = Math.min(this.beatAt, clock() + 1000);
  }

  // Une liaison s'est faite ou défaite
  linked() {
    this.announce();
    this.changed();
  }

  /* ---------- Voix ---------- */

  mute(on) {
    this.muted = on;
    if (this.track) this.track.enabled = !on;
    if (on) this.speaking = false;
    this.linked();
  }

  talks(on) {
    if ((on && this.muted) || on === this.speaking) return;
    this.speaking = on;
    this.linked();
  }

  // Autre micro, ou micro enfin autorisé : chaque liaison le prend sans se couper
  use(track) {
    this.track = track;
    if (track) track.enabled = !this.muted;
    for (const p of this.peers.values()) p.sender?.replaceTrack(track).catch((e) => console.warn('Micro non changé', e));
    this.linked();
  }

  words() { return JSON.stringify({ m: this.muted || !this.track, s: this.speaking, l: [...this.peers.values()].filter((p) => p.connected).map((p) => p.uid) }); }

  // Dit aux autres ce qui a changé chez moi
  announce() {
    const now = this.words();
    if (now === this.said) return;
    this.said = now;
    for (const p of this.peers.values()) p.say(now);
  }

  // Écouteurs ou haut-parleurs choisis
  speaker(id) {
    this.sink = id;
    this.ctx.setSinkId?.(id).catch(() => {});
    for (const p of this.peers.values()) p.el?.setSinkId?.(id).catch(() => {});
  }

  gain(uid) { return Math.min(4, Math.max(0, (this.gains.all ?? 1) * (this.gains[uid] ?? 1))); }
  setGains(g) {
    this.gains = g;
    for (const p of this.peers.values()) p.volume();
  }

  // Deux téléphones Android qui ne peuvent pas se joindre passent par un coéquipier : en tête de chaque paquet, 8 lettres pour le destinataire.
  // Un navigateur sait le faire suivre, pas s'en servir pour lui.
  carry(buf) {
    if (buf.byteLength < 17) return;
    const to = new TextDecoder().decode(new Uint8Array(buf, 0, 8));
    for (const p of this.peers.values()) {
      if (p.sid !== to) continue;
      if (p.connected && p.pipe?.readyState === 'open' && p.pipe.bufferedAmount < 30000) p.pipe.send(buf);
      return;
    }
  }

  state() {
    return {
      room: this.id, me: this.me, online: this.online, muted: this.muted, speaking: this.speaking, tap: silent.size > 0,
      peers: [...this.peers.values()].map((p) => ({ uid: p.uid, name: p.name, person: p.person, state: p.state(), muted: p.muted, speaking: p.speaking, rtt: p.rtt, lost: p.lost })),
    };
  }

  out(why) { if (!this.closed) this.left(why); }

  // Raccroche sans rien dire à la base
  hang() {
    this.closed = true;
    clearInterval(this.timer);
    this.stops.forEach((f) => f());
    for (const p of this.peers.values()) p.close();
  }

  close() {
    if (this.closed) return;
    this.hang();
    for (const p of this.peers.values()) if (this.calls.has(this.pair(p.uid))) backend().eraseCall(this.pair(p.uid));
    const seat = (this.all || []).find((s) => s.uid === this.me);
    if (!seat || seat.sid === this.sid) backend().freeSeat(this.me); // sinon la place est à un autre appareil
  }
}

/* ---------- Une liaison directe ---------- */

// Voix nette et complète (48 kHz), protégée contre les paquets perdus, et presque rien d'envoyé pendant les silences.
// Des paquets de 40 ms au lieu de 20, sans mesures de débit dedans : deux fois moins de réveils de l'appareil et de place prise au jeu.
function tune(sdp) {
  const id = /a=rtpmap:(\d+) opus\/48000\/2/.exec(sdp)?.[1];
  if (!id) return sdp;
  return sdp.replace(new RegExp(`a=(extmap:|rtcp-fb:${id} transport-cc)[^\r\n]*\r\n`, 'g'), '')
    .replace(new RegExp(`(a=fmtp:${id} [^\r\n]*)`), `$1;usedtx=1;maxaveragebitrate=40000\r\na=rtcp-fb:${id} nack\r\na=ptime:40`);
}

// Lecteurs que le navigateur refuse de lancer sans un geste : le prochain appui les lance
const silent = new Set();
document.addEventListener('pointerdown', () => { for (const el of silent) el.play().then(() => silent.delete(el), () => {}); });

// Des deux comptes, le premier par ordre alphabétique appelle toujours l'autre. La base n'échange que les deux descriptions (« offre » et « réponse »).
class Peer {
  constructor(room, uid, seat) {
    Object.assign(this, { room, uid, sid: seat.sid, name: seat.name, person: seat.person, caller: room.me < uid, muted: false, speaking: false, connected: false, rtt: -1, lost: 0 });
    this.life = 0; // change à chaque nouvelle liaison : les réponses en retard de l'ancienne sont ignorées
    this.build = 0; // marque de la liaison, tirée par l'appelant : si elle change, l'autre repart de zéro aussi
    this.other = 0; // la même chose dans l'autre sens
    this.round = 0; // numéro de l'échange de descriptions en cours
    this.text = null; // ma description pour cet échange
    this.mine = []; // mes adresses
    this.theirs = new Set();
    this.asked = this.tries = this.lostAt = this.connectedAt = this.received = this.missed = 0;
    this.arrivedAt = this.since = clock();
  }

  // on, wait (premier essai), back (coupure), far (toujours rien après 20 secondes)
  state() {
    const t = clock() - (this.before ? this.lostAt : this.arrivedAt);
    return this.connected ? 'on' : t > 20000 ? 'far' : this.before ? 'back' : 'wait';
  }

  open() {
    this.drop();
    const { life } = this;
    const live = (fn) => (e) => { if (life === this.life) fn(e); };
    this.build = 1 + Math.floor(Math.random() * 2e9);
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' });
    this.mots = pc.createDataChannel('mots', { negotiated: true, id: 1 });
    this.mots.onopen = live(() => this.say(this.room.words()));
    this.mots.onmessage = live((e) => this.heard(e.data));
    this.pipe = pc.createDataChannel('passage', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
    this.pipe.binaryType = 'arraybuffer';
    this.pipe.onmessage = live((e) => this.room.carry(e.data));
    // Même sans micro, la place de la voix est prévue : il pourra être ajouté sans refaire la liaison
    if (this.caller) this.sender = pc.addTransceiver(this.room.track || 'audio', { direction: 'sendrecv' }).sender;
    pc.ontrack = live((e) => this.listen(e.track));
    pc.onicecandidate = live((e) => this.address(e.candidate));
    pc.onconnectionstatechange = live(() => {
      const now = pc.connectionState === 'connected';
      if (now === this.connected) return;
      if (now) {
        this.connected = this.before = true;
        this.connectedAt = clock();
      } else this.cut();
      this.room.linked();
    });
  }

  drop() {
    this.life += 1;
    clearTimeout(this.pushTimer);
    this.hush();
    this.sender = null;
    if (!this.pc) return;
    this.pc.close();
    this.pc = null;
    if (this.connected) this.cut();
  }

  cut() {
    this.connected = this.speaking = false;
    this.lostAt = clock();
  }

  close() {
    this.drop();
    this.connected = false;
  }

  /* ----- Échange des descriptions ----- */

  start() {
    this.text = null;
    this.ready = this.told = false;
    this.busy = true;
    this.mine = [];
    this.theirs.clear();
    this.since = clock();
  }

  // Une suite d'étapes avec le navigateur, abandonnée si la liaison change entre-temps. En cas de refus, tick() repart de zéro.
  async work(steps) {
    const { life, pc } = this;
    const same = () => life === this.life;
    try { await steps(pc, same); } catch (e) {
      if (!same()) return;
      console.warn('Liaison refusée', e);
      this.busy = this.ready = false;
    }
  }

  // fresh : nouvelle liaison ; sinon la même cherche un autre chemin, sans couper ce qui marche encore
  offer(fresh) {
    this.fresh = fresh || !this.pc;
    if (this.fresh) this.open();
    this.round = Math.max(this.round, this.last?.n || 0) + 1;
    this.start();
    this.work(async (pc, same) => {
      const d = await pc.createOffer({ iceRestart: !this.fresh });
      if (same()) await this.describe(pc, same, d);
    });
  }

  async describe(pc, same, d) {
    await pc.setLocalDescription(d);
    if (!same()) return;
    this.text = d.sdp;
    this.busy = false;
    // Les adresses arrivent dans la foulée : on les attend un peu pour tout écrire d'un coup
    this.pushIn(this.mine.some((c) => c.includes(' typ srflx')) ? 60 : 700);
    this.advance();
  }

  update(d) {
    this.last = d;
    this.advance();
  }

  advance() {
    const d = this.last;
    if (this.busy || !d) return;
    if (this.caller) {
      if (this.text === null || d.n !== this.round) return;
      if (!this.ready && d.an === this.round && d.answer) {
        if (!this.fresh && d.q !== this.other) { this.offer(true); return; } // il a perdu notre liaison entre-temps
        this.other = d.q;
        this.hear('answer', d.answer, () => { this.busy = false; });
      } else if (this.ready && d.ask === this.round) this.offer(false);
      else if (this.ready) this.addresses(d.bc);
    } else if (d.n > this.round && d.offer) {
      if (!this.pc || d.p !== this.other) this.open();
      this.other = d.p;
      this.round = d.n;
      this.start();
      this.hear('offer', d.offer, async (pc, same) => {
        const t = pc.getTransceivers()[0];
        if (t && !this.sender) {
          t.direction = 'sendrecv';
          this.sender = t.sender;
          if (this.room.track) await t.sender.replaceTrack(this.room.track);
        }
        const a = await pc.createAnswer();
        if (same()) await this.describe(pc, same, a);
      });
    } else if (d.n === this.round && this.ready) this.addresses(d.ac);
  }

  hear(type, sdp, next) {
    this.busy = true;
    this.work(async (pc, same) => {
      await pc.setRemoteDescription({ type, sdp: tune(sdp) });
      if (!same()) return;
      this.ready = true;
      await next(pc, same);
      if (same()) this.advance();
    });
  }

  addresses(list) {
    for (const c of list || []) {
      if (this.theirs.has(c)) continue;
      this.theirs.add(c);
      this.pc.addIceCandidate({ candidate: c, sdpMid: '0', sdpMLineIndex: 0 }).catch(() => {});
    }
  }

  address(c) {
    const text = c?.candidate;
    if (!text || this.mine.includes(text) || this.mine.length >= 30) return;
    this.mine.push(text);
    if (this.text === null) return;
    if (this.told || this.sending) this.pushIn(350);
    else if (text.includes(' typ srflx')) this.pushIn(100);
  }

  /* ----- Ce que j'écris dans la base ----- */

  pushIn(wait) {
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.push(), wait);
  }

  async push() {
    if (this.text === null || !this.pc) return;
    if (this.sending) { this.again = true; return; }
    this.sending = true;
    this.again = false;
    const { round } = this;
    const v = { [this.caller ? 'ac' : 'bc']: [...this.mine] };
    if (!this.caller) Object.assign(v, { answer: this.text, an: round, q: this.build, ask: this.asked });
    else if (!this.told) Object.assign(v, { offer: this.text, n: round, p: this.build });
    const done = await this.room.write(this, v, this.caller && !this.told);
    this.sending = false;
    if (done && round === this.round) this.told = true;
    if (!this.pc) return;
    if (!done) this.pushIn(3000);
    else if (this.again) this.push();
  }

  /* ----- Surveillance, une fois par seconde ----- */

  tick(now) {
    if (this.connected) {
      if (this.tries && now - this.connectedAt > 10000) this.tries = 0;
      return;
    }
    const patience = (this.lostAt > this.since ? 2500 : this.ready ? 12000 : 9000) + Math.min(this.tries, 4) * 8000;
    if (now - Math.max(this.since, this.lostAt) < patience) return;
    this.tries += 1;
    if (this.caller) this.offer(!this.ready || this.busy || this.tries % 3 === 0);
    else if (this.text !== null) { // c'est toujours l'autre qui rappelle : je le lui demande
      this.asked = this.round;
      this.since = now;
      this.push();
    }
  }

  hurry() {
    this.tries = 0;
    if (!this.connected && this.ready) this.lostAt = clock() - 2000;
    if (this.el?.paused) this.el.play().catch(() => silent.add(this.el));
  }

  /* ----- Mots de service : micro coupé, qui parle, qui je joins ----- */

  say(text) { if (this.mots?.readyState === 'open') this.mots.send(text); }

  heard(text) {
    try {
      const o = JSON.parse(text);
      this.muted = o.m === true;
      this.speaking = o.s === true && !this.muted;
      this.room.changed();
    } catch { /* message illisible */ }
  }

  /* ----- Sa voix ----- */

  listen(track) {
    this.hush();
    const el = this.el = new Audio();
    el.srcObject = new MediaStream([track]);
    document.body.append(el);
    if (this.room.sink) el.setSinkId?.(this.room.sink).catch(() => {});
    el.play().catch(() => silent.add(el));
    this.volume();
  }

  // Un simple lecteur suffit jusqu'à 100 %. Au-delà, ou sur un iPhone qui refuse qu'on règle un lecteur, la voix passe par un amplificateur.
  volume() {
    const { el } = this;
    if (!el) return;
    const g = this.room.gain(this.uid);
    const { ctx } = this.room;
    el.volume = Math.min(1, g);
    const amplify = g > 0 && Math.abs(el.volume - g) > 0.01 && ctx?.state === 'running';
    if (amplify && !this.amp) {
      this.amp = ctx.createGain();
      this.source = ctx.createMediaStreamSource(el.srcObject);
      this.source.connect(this.amp).connect(ctx.destination);
    }
    if (this.amp) this.amp.gain.value = amplify ? g : 0;
    el.muted = amplify || g === 0;
  }

  hush() {
    if (this.el) {
      silent.delete(this.el);
      this.el.pause();
      this.el.srcObject = null;
      this.el.remove();
    }
    this.source?.disconnect();
    this.amp?.disconnect();
    this.el = this.amp = this.source = null;
  }

  // Délai et pertes, demandés seulement quand la page est à l'écran
  async measure() {
    const { pc, life } = this;
    if (!pc || !this.connected) return;
    const all = new Map(await pc.getStats().catch(() => []));
    if (life !== this.life) return;
    let got = 0;
    let gone = 0;
    for (const s of all.values()) {
      const pair = s.type === 'transport' ? all.get(s.selectedCandidatePairId) : s.type === 'candidate-pair' && s.selected ? s : null;
      if (pair?.currentRoundTripTime !== undefined) this.rtt = Math.round(pair.currentRoundTripTime * 1000);
      if (s.type === 'inbound-rtp') { got = s.packetsReceived || 0; gone = s.packetsLost || 0; }
    }
    const total = got - this.received + gone - this.missed;
    this.lost = total > 0 ? Math.max(0, Math.round((100 * (gone - this.missed)) / total)) : 0;
    this.received = got;
    this.missed = gone;
    this.room.changed();
  }
}
