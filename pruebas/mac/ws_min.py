"""Cliente WebSocket mínimo para las pruebas (sin dependencias). Guarda lo recibido en un búfer y solo
interpreta tramas completas, así un mensaje largo que llega en pedazos no desordena la lectura."""
import base64
import json
import os
import socket
import struct
import time


class WS:
    def __init__(self, host, port, query):
        self.s = socket.create_connection((host, port), timeout=8)
        k = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /ws?{query} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Key: {k}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        b = b""
        while b"\r\n\r\n" not in b:
            b += self.s.recv(1)
        self.buf = b""

    def _frame(self):
        """Saca una trama completa del búfer (o None si falta algo)."""
        b = self.buf
        if len(b) < 2:
            return None
        n, pos = b[1] & 0x7F, 2
        if n == 126:
            if len(b) < 4:
                return None
            n, pos = struct.unpack("!H", b[2:4])[0], 4
        elif n == 127:
            if len(b) < 10:
                return None
            n, pos = struct.unpack("!Q", b[2:10])[0], 10
        if len(b) < pos + n:
            return None
        opcode, data = b[0] & 0x0F, b[pos:pos + n]
        self.buf = b[pos + n:]
        return opcode, data

    def recv_until(self, pred, timeout=4):
        end = time.time() + timeout
        while True:
            fr = self._frame()
            while fr:
                opcode, data = fr
                if opcode == 1:
                    try:
                        m = json.loads(data)
                        if pred(m):
                            return m
                    except ValueError:
                        pass
                fr = self._frame()
            left = end - time.time()
            if left <= 0:
                return None
            self.s.settimeout(left)
            try:
                chunk = self.s.recv(65536)
            except socket.timeout:
                return None
            if not chunk:
                return None
            self.buf += chunk

    @classmethod
    def mando(cls, host, port, slot, cid, pin, espera=60):
        """Celular simulado que queda sí o sí como J`slot`. El servidor le guarda 45 s el puesto a un celular
        que se desconecta (por si vuelve): si la prueba anterior dejó ese jugador reservado, espera y reintenta."""
        fin = time.time() + espera
        while True:
            w = cls(host, port, f"role=pad&cid={cid}&slot={slot}&pin={pin}")
            m = w.recv_until(lambda m: m.get("t") == "welcome", 8)
            if m and m.get("slot") == slot:
                return w
            w.s.close()
            if time.time() > fin:
                raise RuntimeError(f"J{slot} sigue reservado por otro celular")
            time.sleep(3)

    def send(self, obj):
        p = json.dumps(obj).encode()
        m = os.urandom(4)
        hdr = struct.pack("!BB", 0x81, 0x80 | len(p)) if len(p) < 126 else struct.pack("!BBH", 0x81, 0x80 | 126, len(p))
        self.s.sendall(hdr + m + bytes(b ^ m[i % 4] for i, b in enumerate(p)))
