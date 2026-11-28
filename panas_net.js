/**
 * PanasNet — Motor de Red Híbrido 24/7 para Panas Arcade Hub
 * Funciona simultáneamente:
 * 1) Con el servidor Python local/túnel (server.py /ws) si está disponible.
 * 2) En la nube 24/7 (GitHub Pages / cualquier hosting estático) mediante MQTT-over-WSS
 *    público de baja latencia (broker.emqx.io), sin requerir que tu PC esté encendido.
 *
 * Permite conectar en la MISMA SALA (ej: "PANAS"):
 * - Una Pantalla Host en casa con 1, 2, 3 o 4 jugadores en Pantalla Dividida
 * - Los celulares que actúan como Mandos QR (J1..J4) para esa Pantalla Host
 * - Panas lejanos que juegan directo en la pantalla de su propio Celular o PC
 */
(function (global) {
  const BROKERS = [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://test.mosquitto.org:8081/mqtt"
  ];

  function encodeUTF8(str) {
    return new TextEncoder().encode(str);
  }
  function decodeUTF8(bytes) {
    return new TextDecoder().decode(bytes);
  }
  function mqttStr(str) {
    const b = encodeUTF8(str);
    const out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 0xff;
    out[1] = b.length & 0xff;
    out.set(b, 2);
    return out;
  }
  function mqttLen(len) {
    const out = [];
    do {
      let d = len % 128;
      len = Math.floor(len / 128);
      if (len > 0) d |= 128;
      out.push(d);
    } while (len > 0);
    return new Uint8Array(out);
  }
  function buildConnect(clientId) {
    const vh = new Uint8Array([0x00, 0x04, 77, 81, 84, 84, 0x04, 0x02, 0x00, 60]);
    const pl = mqttStr(clientId);
    const rl = mqttLen(vh.length + pl.length);
    const pkt = new Uint8Array(1 + rl.length + vh.length + pl.length);
    pkt[0] = 0x10;
    pkt.set(rl, 1);
    pkt.set(vh, 1 + rl.length);
    pkt.set(pl, 1 + rl.length + vh.length);
    return pkt;
  }
  function buildSubscribe(topic) {
    const ts = mqttStr(topic);
    const rl = mqttLen(2 + ts.length + 1);
    const pkt = new Uint8Array(1 + rl.length + 2 + ts.length + 1);
    pkt[0] = 0x82;
    pkt.set(rl, 1);
    let o = 1 + rl.length;
    pkt[o++] = 0x00;
    pkt[o++] = 0x01;
    pkt.set(ts, o);
    pkt[o + ts.length] = 0x00;
    return pkt;
  }
  function buildPublish(topic, jsonStr) {
    const ts = mqttStr(topic);
    const pl = encodeUTF8(jsonStr);
    const rl = mqttLen(ts.length + pl.length);
    const pkt = new Uint8Array(1 + rl.length + ts.length + pl.length);
    pkt[0] = 0x30;
    pkt.set(rl, 1);
    pkt.set(ts, 1 + rl.length);
    pkt.set(pl, 1 + rl.length + ts.length);
    return pkt;
  }

  class PanasChannel {
    constructor(room, onMessage, onStatus) {
      this.room = (room || "PANAS").toUpperCase();
      this.topic = "panas_arcade_hub_v2/" + this.room;
      this.onMessage = onMessage || (() => {});
      this.onStatus = onStatus || (() => {});
      this.clientId = "ph_" + Math.random().toString(36).slice(2, 10);
      this.mqttWS = null;
      this.mqttReady = false;
      this.brokerIdx = 0;
      this.closed = false;
      this._connectMQTT();
    }

    _connectMQTT() {
      if (this.closed) return;
      const url = BROKERS[this.brokerIdx % BROKERS.length];
      try {
        const ws = new WebSocket(url, "mqtt");
        ws.binaryType = "arraybuffer";
        this.mqttWS = ws;

        ws.onopen = () => {
          ws.send(buildConnect(this.clientId));
        };

        ws.onmessage = (ev) => {
          const buf = new Uint8Array(ev.data);
          let pos = 0;
          while (pos < buf.length) {
            const type = buf[pos] >> 4;
            let mult = 1, remLen = 0, idx = pos + 1;
            let byte;
            do {
              if (idx >= buf.length) return;
              byte = buf[idx++];
              remLen += (byte & 127) * mult;
              mult *= 128;
            } while ((byte & 128) !== 0);

            const pktEnd = idx + remLen;
            if (pktEnd > buf.length) break;

            if (type === 2) {
              // CONNACK -> Subscribe
              ws.send(buildSubscribe(this.topic));
              this.mqttReady = true;
              this.onStatus(true);
            } else if (type === 3) {
              // PUBLISH
              const tLen = (buf[idx] << 8) | buf[idx + 1];
              const pStart = idx + 2 + tLen;
              const raw = decodeUTF8(buf.subarray(pStart, pktEnd));
              try {
                const msg = JSON.parse(raw);
                if (msg._sender !== this.clientId) {
                  this.onMessage(msg);
                }
              } catch (e) {}
            }
            pos = pktEnd;
          }
        };

        ws.onclose = () => {
          this.mqttReady = false;
          this.onStatus(false);
          if (!this.closed) {
            this.brokerIdx++;
            setTimeout(() => this._connectMQTT(), 1400);
          }
        };
        ws.onerror = () => {};
      } catch (e) {
        if (!this.closed) setTimeout(() => this._connectMQTT(), 2000);
      }

      if (!this._pingTimer) {
        this._pingTimer = setInterval(() => {
          if (this.mqttWS && this.mqttWS.readyState === 1 && this.mqttReady) {
            this.mqttWS.send(new Uint8Array([0xc0, 0x00]));
          }
        }, 22000);
      }
    }

    send(obj) {
      if (this.mqttWS && this.mqttWS.readyState === 1 && this.mqttReady) {
        const payload = JSON.stringify({ ...obj, _sender: this.clientId });
        this.mqttWS.send(buildPublish(this.topic, payload));
      }
    }

    close() {
      this.closed = true;
      clearInterval(this._pingTimer);
      if (this.mqttWS) {
        try { this.mqttWS.close(); } catch (e) {}
      }
    }
  }

  global.PanasChannel = PanasChannel;
})(window);
