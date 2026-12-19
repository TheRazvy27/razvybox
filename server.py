#!/usr/bin/env python3
"""
Carcassonne ASCII — Zero-Dependency Self-Hosted LAN & Cloudflared Multiplayer Server
Compatible with Python 3.8+ standard library only (zero pip packages).
"""

import argparse
import atexit
import http.server
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.parse

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOM_TTL_SECONDS = 6 * 3600  # 6 hours idle expiration
ROOM_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # avoids 0/O/1/I

ROOMS = {}
ROOMS_LOCK = threading.Lock()
TUNNEL_LOCK = threading.Lock()
TUNNEL_PROC = None

SERVER_INFO = {
    "port": 8080,
    "localUrl": "http://localhost:8080",
    "lanUrl": "http://127.0.0.1:8080",
    "publicUrl": None,
    "tunnelStatus": "offline",
    "tunnelError": None,
    "serverMode": True,
}

PLAYER_COLORS = [
    {"name": "Red", "color": "#ff4d6d", "colorIndex": 0},
    {"name": "Blue", "color": "#38bdf8", "colorIndex": 1},
    {"name": "Green", "color": "#4ade80", "colorIndex": 2},
    {"name": "Yellow", "color": "#facc15", "colorIndex": 3},
    {"name": "Pink", "color": "#e879f9", "colorIndex": 4},
    {"name": "White", "color": "#f8fafc", "colorIndex": 5},
    {"name": "Orange", "color": "#fb923c", "colorIndex": 6},
    {"name": "Teal", "color": "#2dd4bf", "colorIndex": 7},
]


def detect_lan_ip():
    """Detect local LAN IPv4 via non-transmitting UDP socket probe."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def make_room_code():
    for _ in range(50):
        code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(5))
        if code not in ROOMS:
            return code
    return "".join(secrets.choice(ROOM_ALPHABET) for _ in range(6))


def cleanup_expired_rooms():
    now = time.time()
    expired = [k for k, r in ROOMS.items() if now - r["lastActivity"] > ROOM_TTL_SECONDS]
    for k in expired:
        del ROOMS[k]


def sanitize_lobby(room):
    now = time.time()
    seats = []
    for s in room["seats"]:
        connected = (now - s["lastSeen"] < 8.0) if s["lastSeen"] > 0 else False
        seats.append({
            "seatIndex": s["seatIndex"],
            "name": s["name"],
            "colorIndex": s["colorIndex"],
            "isBot": s["isBot"],
            "claimed": s["claimed"],
            "connected": True if s["isBot"] else connected,
        })
    return {
        "roomCode": room["roomCode"],
        "gameId": room.get("gameId", "carcassonne"),
        "status": room["status"],
        "config": room["config"],
        "seats": seats,
        "version": room["version"],
    }


def find_client_in_room(room, token):
    if not token:
        return None
    if token == room["hostToken"]:
        return {"role": "host", "seatIndex": 0}
    for s in room["seats"]:
        if s["clientToken"] == token:
            return {"role": "host" if s["seatIndex"] == 0 else "guest", "seatIndex": s["seatIndex"]}
    for spec in room["spectators"]:
        if spec["clientToken"] == token:
            return {"role": "spectator", "seatIndex": -1}
    return None


def notify_room_wake(room, payload):
    """Must be called while holding ROOMS_LOCK. Never include secrets in payload."""
    room["wakeId"] = room.get("wakeId", 0) + 1
    room["lastWake"] = str(payload or "update")
    cond = room.get("cond")
    if cond is not None:
        cond.notify_all()


class CarcassonneHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def log_message(self, format, *args):
        # Suppress noisy polling logs for /api/rooms/*/sync
        if args and isinstance(args[0], str) and "/sync" in args[0]:
            return
        super().log_message(format, *args)

    def send_json(self, status, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def end_headers(self):
        # Ensure .mjs and .js always serve with proper JS MIME type
        super().end_headers()

    def guess_type(self, path):
        if path.endswith(".mjs") or path.endswith(".js"):
            return "application/javascript; charset=utf-8"
        if path.endswith(".css"):
            return "text/css; charset=utf-8"
        return super().guess_type(path)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/server-info":
            self.send_json(200, get_server_info_payload(self))
            return

        m_ev = re.match(r"^/api/rooms/([A-Z0-9]+)/events$", path)
        if m_ev:
            self.handle_events(m_ev.group(1), urllib.parse.parse_qs(parsed.query))
            return

        m = re.match(r"^/api/rooms/([A-Z0-9]+)/sync$", path)
        if m:
            self.handle_sync(m.group(1), urllib.parse.parse_qs(parsed.query))
            return

        # Serve index.html for root or /?room=CODE
        if path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            body = self.read_json_body()
        except Exception:
            self.send_json(400, {"error": "Invalid JSON body"})
            return

        if path == "/api/tunnel/start":
            if not is_localhost_request(self):
                self.send_json(403, {"error": "Forbidden: tunnel control is restricted to localhost"})
                return
            ok, payload = start_tunnel(SERVER_INFO["port"])
            self.send_json(200 if ok else 400, {**payload, "isLocalHost": True, "cloudflaredInstalled": bool(shutil.which("cloudflared"))})
            return

        if path == "/api/tunnel/stop":
            if not is_localhost_request(self):
                self.send_json(403, {"error": "Forbidden: tunnel control is restricted to localhost"})
                return
            payload = stop_tunnel()
            self.send_json(200, {**payload, "isLocalHost": True, "cloudflaredInstalled": bool(shutil.which("cloudflared"))})
            return

        if path == "/api/rooms":
            self.handle_create_room(body)
            return

        m = re.match(r"^/api/rooms/([A-Z0-9]+)/(join|lobby|start|action|state)$", path)
        if not m:
            self.send_json(404, {"error": "Endpoint not found"})
            return

        code, action_name = m.group(1), m.group(2)
        if action_name == "join":
            self.handle_join(code, body)
        elif action_name == "lobby":
            self.handle_lobby(code, body)
        elif action_name == "start":
            self.handle_start(code, body)
        elif action_name == "action":
            self.handle_action(code, body)
        elif action_name == "state":
            self.handle_state(code, body)

    VALID_GAME_IDS = (
        "carcassonne",
        "saboteur",
        "loveletter",
        "skull",
        "coup",
        "azul",
        "deepsea",
        "wavelength",
        "incangold",
        "hanabi",
        "scout",
        "splendor",
        "cartographers",
        "shadowchancellor",
        "signalintruder",
        "whist",
    )

    def handle_create_room(self, body):
        host_name = str(body.get("name") or "Host").strip()[:24] or "Host"
        game_id = str(body.get("gameId") or "carcassonne").strip().lower()
        if game_id not in self.VALID_GAME_IDS:
            game_id = "carcassonne"

        with ROOMS_LOCK:
            cleanup_expired_rooms()
            code = make_room_code()
            host_token = secrets.token_urlsafe(16)
            now = time.time()
            default_config = (
                {
                    "seed": "",
                    "saboteur2": False,
                    "privacyCurtain": False,
                }
                if game_id == "saboteur"
                else {
                    "seed": "",
                    "expansions": {
                        "abbot": True,
                        "river": False,
                        "innsCathedrals": False,
                        "tradersBuilders": False,
                        "princessDragon": False,
                        "tower": False,
                        "abbeyMayor": False,
                        "anniversary20": False,
                    },
                    "options": {
                        "showLegalHints": True,
                        "enableFarmers": True,
                    },
                }
            )
            default_seats = [
                {
                    "seatIndex": 0,
                    "name": host_name,
                    "colorIndex": 0,
                    "isBot": False,
                    "claimed": True,
                    "clientToken": host_token,
                    "lastSeen": now,
                },
                {
                    "seatIndex": 1,
                    "name": "Player 2",
                    "colorIndex": 1,
                    "isBot": False,
                    "claimed": False,
                    "clientToken": None,
                    "lastSeen": 0,
                },
            ]
            if game_id in ("saboteur", "skull", "incangold"):
                default_seats.append({
                    "seatIndex": 2,
                    "name": "Player 3",
                    "colorIndex": 2,
                    "isBot": False,
                    "claimed": False,
                    "clientToken": None,
                    "lastSeen": 0,
                })

            room = {
                "roomCode": code,
                "gameId": game_id,
                "hostToken": host_token,
                "status": "LOBBY",
                "createdAt": now,
                "lastActivity": now,
                "version": 0,
                "nextSeq": 1,
                "lastProcessedSeq": 0,
                "state": None,
                "publicState": None,
                "privateBySeat": None,
                "actionQueue": [],
                "spectators": [],
                "config": default_config,
                "seats": default_seats,
                "cond": threading.Condition(ROOMS_LOCK),
                "wakeId": 0,
                "lastWake": "",
            }
            ROOMS[code] = room
            lobby = sanitize_lobby(room)

        self.send_json(201, {
            "roomCode": code,
            "gameId": game_id,
            "hostToken": host_token,
            "clientToken": host_token,
            "seatIndex": 0,
            "role": "host",
            "lobby": lobby,
        })

    def handle_join(self, code, body):
        name = str(body.get("name") or "Guest").strip()[:24] or "Guest"
        reconnect_token = body.get("reconnectToken")

        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(404, {"error": "Room not found"})
                return

            now = time.time()
            room["lastActivity"] = now

            # 1. Check reconnectToken
            if reconnect_token:
                existing = find_client_in_room(room, reconnect_token)
                if existing:
                    if existing["seatIndex"] >= 0:
                        room["seats"][existing["seatIndex"]]["lastSeen"] = now
                    else:
                        for sp in room["spectators"]:
                            if sp["clientToken"] == reconnect_token:
                                sp["lastSeen"] = now
                    self.send_json(200, {
                        "roomCode": code,
                        "gameId": room.get("gameId", "carcassonne"),
                        "clientToken": reconnect_token,
                        "seatIndex": existing["seatIndex"],
                        "role": existing["role"],
                        "lobby": sanitize_lobby(room),
                    })
                    return

            # 2. Assign next open human seat (or auto-expand up to game max in LOBBY)
            if room["status"] == "LOBBY":
                for seat in room["seats"]:
                    if not seat["isBot"] and not seat["claimed"]:
                        token = secrets.token_urlsafe(16)
                        seat["claimed"] = True
                        seat["name"] = name
                        seat["clientToken"] = token
                        seat["lastSeen"] = now
                        notify_room_wake(room, f"join:{seat['seatIndex']}")
                        self.send_json(200, {
                            "roomCode": code,
                            "gameId": room.get("gameId", "carcassonne"),
                            "clientToken": token,
                            "seatIndex": seat["seatIndex"],
                            "role": "guest",
                            "lobby": sanitize_lobby(room),
                        })
                        return
                gid = room.get("gameId", "carcassonne")
                cfg = room.get("config") or {}
                max_p = {
                    "carcassonne": 6 if (cfg.get("expansions") or {}).get("innsCathedrals") else 5,
                    "saboteur": 12 if cfg.get("saboteur2") else 10,
                    "azul": 4, "splendor": 4,
                    "hanabi": 5, "scout": 5,
                    "loveletter": 6, "skull": 6, "coup": 6, "deepsea": 6, "whist": 6,
                    "incangold": 8,
                    "cartographers": 10, "shadowchancellor": 10, "signalintruder": 10,
                    "wavelength": 12,
                }.get(gid, 6)
                if len(room["seats"]) < max_p:
                    token = secrets.token_urlsafe(16)
                    used_colors = {s.get("colorIndex", 0) for s in room["seats"]}
                    color_idx = next((c for c in range(8) if c not in used_colors), len(room["seats"]) % 8)
                    new_seat = {
                        "seatIndex": len(room["seats"]),
                        "name": name,
                        "colorIndex": color_idx,
                        "isBot": False,
                        "claimed": True,
                        "clientToken": token,
                        "lastSeen": now,
                    }
                    room["seats"].append(new_seat)
                    notify_room_wake(room, f"join:{new_seat['seatIndex']}")
                    self.send_json(200, {
                        "roomCode": code,
                        "gameId": gid,
                        "clientToken": token,
                        "seatIndex": new_seat["seatIndex"],
                        "role": "guest",
                        "lobby": sanitize_lobby(room),
                    })
                    return

            # 3. Spectator fallback
            token = secrets.token_urlsafe(16)
            room["spectators"].append({"clientToken": token, "name": name, "lastSeen": now})
            self.send_json(200, {
                "roomCode": code,
                "gameId": room.get("gameId", "carcassonne"),
                "clientToken": token,
                "seatIndex": -1,
                "role": "spectator",
                "lobby": sanitize_lobby(room),
            })

    def handle_lobby(self, code, body):
        token = body.get("clientToken")
        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(404, {"error": "Room not found"})
                return
            caller = find_client_in_room(room, token)
            if not caller:
                self.send_json(403, {"error": "Unauthorized"})
                return

            room["lastActivity"] = time.time()

            if caller["role"] == "host":
                if "gameId" in body and room["status"] == "LOBBY":
                    new_gid = str(body["gameId"]).strip().lower()
                    if new_gid in self.VALID_GAME_IDS and new_gid != room.get("gameId"):
                        room["gameId"] = new_gid
                if "config" in body and isinstance(body["config"], dict):
                    room["config"] = body["config"]
                if "seatCount" in body:
                    max_allowed = 12 if room.get("gameId") == "saboteur" else 6
                    target_count = max(2, min(max_allowed, int(body["seatCount"])))
                    while len(room["seats"]) < target_count:
                        idx = len(room["seats"])
                        room["seats"].append({
                            "seatIndex": idx,
                            "name": f"Player {idx + 1}",
                            "colorIndex": idx % 8,
                            "isBot": False,
                            "claimed": False,
                            "clientToken": None,
                            "lastSeen": 0,
                        })
                    while len(room["seats"]) > target_count:
                        removed = room["seats"].pop()
                        if removed.get("clientToken"):
                            room["spectators"].append({
                                "clientToken": removed["clientToken"],
                                "name": removed["name"],
                                "lastSeen": removed["lastSeen"],
                            })
                if body.get("addBot") and len(room["seats"]) < 12:
                    idx = len(room["seats"])
                    room["seats"].append({
                        "seatIndex": idx,
                        "name": f"Bot {idx + 1}",
                        "colorIndex": idx % 8,
                        "isBot": True,
                        "claimed": False,
                        "clientToken": None,
                        "lastSeen": 0,
                    })
                if "seatUpdate" in body and isinstance(body["seatUpdate"], dict):
                    su = body["seatUpdate"]
                    idx = int(su.get("seatIndex", -1))
                    if 0 <= idx < len(room["seats"]):
                        seat = room["seats"][idx]
                        if "isBot" in su and idx > 0:
                            seat["isBot"] = bool(su["isBot"])
                            if seat["isBot"]:
                                seat["claimed"] = False
                                seat["clientToken"] = None
                                if seat["name"].startswith("Player "):
                                    seat["name"] = f"Bot {idx + 1}"
                            else:
                                if seat["name"].startswith("Bot "):
                                    seat["name"] = f"Player {idx + 1}"
                        if "name" in su:
                            seat["name"] = str(su["name"])[:24]
                        if "colorIndex" in su:
                            new_c = int(su["colorIndex"]) % 8
                            # Swap if taken by another seat
                            for other in room["seats"]:
                                if other["seatIndex"] != idx and other["colorIndex"] == new_c:
                                    other["colorIndex"] = seat["colorIndex"]
                                    break
                            seat["colorIndex"] = new_c
                        if su.get("kick") and idx > 0:
                            seat["claimed"] = False
                            seat["clientToken"] = None
                            seat["lastSeen"] = 0
                            seat["name"] = f"Player {idx + 1}"
            else:
                # Guest can update their own name or unclaimed colorIndex in lobby
                idx = caller["seatIndex"]
                if 0 <= idx < len(room["seats"]):
                    seat = room["seats"][idx]
                    if "name" in body:
                        seat["name"] = str(body["name"])[:24]
                    if "colorIndex" in body:
                        new_c = int(body["colorIndex"]) % 8
                        taken = any(o["seatIndex"] != idx and o["colorIndex"] == new_c for o in room["seats"])
                        if not taken:
                            seat["colorIndex"] = new_c

            notify_room_wake(room, f"lobby:{int(time.time() * 1000)}")
            self.send_json(200, {"ok": True, "lobby": sanitize_lobby(room)})

    def handle_start(self, code, body):
        token = body.get("clientToken")
        state = body.get("state")
        public_state = body.get("publicState")
        private_by_seat = body.get("privateBySeat")
        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(404, {"error": "Room not found"})
                return
            if token != room["hostToken"]:
                self.send_json(403, {"error": "Only host can start match"})
                return
            room["status"] = "PLAYING"
            room["state"] = state
            room["publicState"] = public_state
            room["privateBySeat"] = private_by_seat
            room["version"] = 1
            room["actionQueue"] = []
            room["lastActivity"] = time.time()
            notify_room_wake(room, f"start:{room['version']}")
            self.send_json(200, {"ok": True, "version": room["version"], "lobby": sanitize_lobby(room)})

    def handle_action(self, code, body):
        token = body.get("clientToken")
        action = body.get("action")
        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(404, {"error": "Room not found"})
                return
            caller = find_client_in_room(room, token)
            if not caller or caller["seatIndex"] < 0:
                self.send_json(403, {"error": "Only seated players can submit actions"})
                return
            seq = room["nextSeq"]
            room["nextSeq"] += 1
            room["lastActivity"] = time.time()
            room["actionQueue"].append({
                "seq": seq,
                "seatIndex": caller["seatIndex"],
                "action": action,
                "timestamp": time.time(),
            })
            notify_room_wake(room, f"action:{seq}")
            self.send_json(200, {"ok": True, "seq": seq})

    def handle_state(self, code, body):
        token = body.get("clientToken")
        state = body.get("state")
        public_state = body.get("publicState")
        private_by_seat = body.get("privateBySeat")
        last_seq = int(body.get("lastProcessedSeq", 0))
        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(404, {"error": "Room not found"})
                return
            if token != room["hostToken"]:
                self.send_json(403, {"error": "Only host can publish state"})
                return
            if public_state is not None:
                room["publicState"] = public_state
                room["privateBySeat"] = private_by_seat or {}
                room["state"] = None
            else:
                room["state"] = state
                room["publicState"] = None
                room["privateBySeat"] = None
            room["version"] += 1
            room["lastActivity"] = time.time()
            if last_seq > room["lastProcessedSeq"]:
                room["lastProcessedSeq"] = last_seq
                room["actionQueue"] = [a for a in room["actionQueue"] if a["seq"] > last_seq]
            notify_room_wake(room, f"state:{room['version']}")
            self.send_json(200, {"ok": True, "version": room["version"]})

    def handle_events(self, code, query):
        token = (query.get("token") or [""])[0]
        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(404, {"error": "Room not found"})
                return
            caller = find_client_in_room(room, token)
            if not caller:
                self.send_json(403, {"error": "Unauthorized"})
                return
            cond = room["cond"]
            last_seen_wake = room["wakeId"]

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-store, no-transform")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        self.close_connection = True

        try:
            self.wfile.write(b"retry: 500\nevent: connected\ndata: ok\n\n")
            self.wfile.flush()
            deadline = time.time() + 240.0
            while time.time() < deadline:
                with ROOMS_LOCK:
                    if code not in ROOMS:
                        break
                    if room["wakeId"] == last_seen_wake:
                        cond.wait(timeout=20.0)
                    if code not in ROOMS:
                        break
                    if room["wakeId"] > last_seen_wake:
                        last_seen_wake = room["wakeId"]
                        payload = room["lastWake"] or "update"
                    else:
                        payload = None
                if payload is not None:
                    msg = f"event: wake\ndata: {payload}\n\n".encode("utf-8")
                    self.wfile.write(msg)
                    self.wfile.flush()
                else:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def handle_sync(self, code, query):
        token = (query.get("token") or [""])[0]
        since_version = int((query.get("sinceVersion") or ["0"])[0])
        since_seq = int((query.get("sinceSeq") or ["0"])[0])

        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(404, {"error": "Room not found"})
                return

            now = time.time()
            caller = find_client_in_room(room, token)
            if caller:
                if caller["seatIndex"] >= 0:
                    room["seats"][caller["seatIndex"]]["lastSeen"] = now
                else:
                    for sp in room["spectators"]:
                        if sp["clientToken"] == token:
                            sp["lastSeen"] = now

            changed = room["version"] > since_version
            resp = {
                "roomCode": code,
                "gameId": room.get("gameId", "carcassonne"),
                "status": room["status"],
                "version": room["version"],
                "changed": changed,
                "lobby": sanitize_lobby(room),
            }
            if changed:
                if room.get("publicState") is not None:
                    resp["publicState"] = room["publicState"]
                    seat_idx = caller["seatIndex"] if caller else -1
                    priv_map = room.get("privateBySeat") or {}
                    resp["privateState"] = priv_map.get(str(seat_idx)) if seat_idx >= 0 else None
                else:
                    resp["state"] = room["state"]
            if caller and caller["role"] == "host":
                resp["actions"] = [a for a in room["actionQueue"] if a["seq"] > since_seq]

            self.send_json(200, resp)


def is_localhost_request(handler):
    client_ip = handler.client_address[0] if handler and handler.client_address else ""
    if client_ip not in ("127.0.0.1", "::1", "::ffff:127.0.0.1"):
        return False
    if handler.headers.get("Cf-Connecting-Ip") or handler.headers.get("X-Forwarded-For"):
        return False
    host = (handler.headers.get("Host") or "").lower()
    if "trycloudflare.com" in host:
        return False
    return True


def get_server_info_payload(handler=None):
    with TUNNEL_LOCK:
        snap = dict(SERVER_INFO)
    snap["isLocalHost"] = is_localhost_request(handler) if handler else False
    snap["cloudflaredInstalled"] = bool(shutil.which("cloudflared"))
    return snap


def stop_tunnel():
    global TUNNEL_PROC
    with TUNNEL_LOCK:
        proc = TUNNEL_PROC
        TUNNEL_PROC = None
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except Exception:
                proc.kill()
        SERVER_INFO["publicUrl"] = None
        SERVER_INFO["tunnelStatus"] = "offline"
        SERVER_INFO["tunnelError"] = None
        return dict(SERVER_INFO)


def start_tunnel(port):
    global TUNNEL_PROC
    with TUNNEL_LOCK:
        if TUNNEL_PROC and TUNNEL_PROC.poll() is None:
            return True, dict(SERVER_INFO)

        cf_bin = shutil.which("cloudflared")
        if not cf_bin:
            SERVER_INFO["publicUrl"] = None
            SERVER_INFO["tunnelStatus"] = "error"
            SERVER_INFO["tunnelError"] = "cloudflared is not installed or not in PATH"
            return False, dict(SERVER_INFO)

        print("[*] Starting Cloudflare Quick Tunnel...")
        proc = subprocess.Popen(
            [cf_bin, "tunnel", "--url", f"http://localhost:{port}"],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
        TUNNEL_PROC = proc
        SERVER_INFO["publicUrl"] = None
        SERVER_INFO["tunnelStatus"] = "starting"
        SERVER_INFO["tunnelError"] = None

        def reader():
            global TUNNEL_PROC
            pattern = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")
            for line in proc.stdout:
                m = pattern.search(line)
                if m:
                    with TUNNEL_LOCK:
                        if TUNNEL_PROC is proc and not SERVER_INFO["publicUrl"]:
                            SERVER_INFO["publicUrl"] = m.group(0)
                            SERVER_INFO["tunnelStatus"] = "online"
                            SERVER_INFO["tunnelError"] = None
                            print(f"\n[PUBLIC URL] {SERVER_INFO['publicUrl']}")
                            print("             Share this link with friends anywhere on the Internet!\n")
            proc.wait()
            with TUNNEL_LOCK:
                if TUNNEL_PROC is proc:
                    TUNNEL_PROC = None
                    if SERVER_INFO["tunnelStatus"] == "starting":
                        SERVER_INFO["tunnelStatus"] = "error"
                        SERVER_INFO["tunnelError"] = "cloudflared exited before providing a public URL"
                    elif SERVER_INFO["tunnelStatus"] == "online":
                        SERVER_INFO["tunnelStatus"] = "offline"
                        SERVER_INFO["publicUrl"] = None

        threading.Thread(target=reader, daemon=True).start()
        return True, dict(SERVER_INFO)


atexit.register(stop_tunnel)


def start_cloudflared(port):
    ok, _ = start_tunnel(port)
    if not ok:
        print("\n[!] 'cloudflared' was not found in PATH.")
        print("    Install it for free remote internet play (no account needed):")
        print("      Windows : winget install -e --id Cloudflare.cloudflared")
        print("      macOS   : brew install cloudflared")
        print("      Linux   : https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/")
        print("    Continuing in Local + LAN Wi-Fi mode...\n")
    return TUNNEL_PROC


def create_server(preferred_port=8080):
    for p in range(preferred_port, preferred_port + 20):
        try:
            httpd = http.server.ThreadingHTTPServer(("0.0.0.0", p), CarcassonneHandler)
            lan_ip = detect_lan_ip()
            SERVER_INFO["port"] = p
            SERVER_INFO["localUrl"] = f"http://localhost:{p}"
            SERVER_INFO["lanUrl"] = f"http://{lan_ip}:{p}"
            return httpd, p
        except OSError:
            continue
    raise RuntimeError(f"Could not bind to any port in {preferred_port}..{preferred_port + 19}")


def main():
    parser = argparse.ArgumentParser(description="Carcassonne ASCII Multiplayer Server")
    parser.add_argument("--port", type=int, default=8080, help="Starting port (default: 8080)")
    parser.add_argument("--public", action="store_true", help="Also start a cloudflared Quick Tunnel")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser")
    args = parser.parse_args()

    httpd, port = create_server(args.port)
    lan_ip = detect_lan_ip()
    SERVER_INFO["port"] = port
    SERVER_INFO["localUrl"] = f"http://localhost:{port}"
    SERVER_INFO["lanUrl"] = f"http://{lan_ip}:{port}"

    print("=" * 60)
    print("  CARCASSONNE ASCII — Cross-Platform & Multiplayer Server")
    print("=" * 60)
    print(f"  Local URL : {SERVER_INFO['localUrl']}")
    print(f"  LAN URL   : {SERVER_INFO['lanUrl']}  (same Wi-Fi)")

    if args.public:
        start_cloudflared(port)

    if not args.no_browser:
        try:
            import webbrowser
            threading.Timer(0.6, lambda: webbrowser.open(SERVER_INFO["localUrl"])).start()
        except Exception:
            pass

    print("\n  Press Ctrl+C to stop the server.\n")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server...")
    finally:
        httpd.shutdown()
        httpd.server_close()
        stop_tunnel()


if __name__ == "__main__":
    main()
