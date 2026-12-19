import io
import json
import threading
import time
import unittest
from unittest import mock
import urllib.error
import urllib.request

import server


class ServerMultiplayerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd, cls.port = server.create_server(18800)
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def _req(self, path, method="GET", body=None, headers=None):
        url = self.base_url + path
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req_headers = {"Content-Type": "application/json"} if body is not None else {}
        if headers:
            req_headers.update(headers)
        req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
        with urllib.request.urlopen(req, timeout=5) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, resp.headers, raw

    def test_static_assets_served(self):
        for path, expected_ct in [
            ("/", "text/html"),
            ("/index.html", "text/html"),
            ("/css/terminal.css", "text/css"),
            ("/js/main.js", "application/javascript"),
            ("/js/net/multiplayer.js", "application/javascript"),
        ]:
            status, headers, raw = self._req(path)
            self.assertEqual(status, 200)
            self.assertIn(expected_ct, headers.get("Content-Type", ""))
            self.assertTrue(len(raw) > 20)

    def test_server_info(self):
        status, headers, raw = self._req("/api/server-info")
        self.assertEqual(status, 200)
        self.assertIn("no-store", headers.get("Cache-Control", ""))
        info = json.loads(raw)
        self.assertTrue(info["serverMode"])
        self.assertEqual(info["port"], self.port)

    def test_room_lifecycle_reconnect_and_anti_peek(self):
        # 1. Host creates room
        status, _, raw = self._req("/api/rooms", method="POST", body={"name": "Alice"})
        self.assertEqual(status, 201)
        created = json.loads(raw)
        code = created["roomCode"]
        host_token = created["hostToken"]
        self.assertEqual(len(code), 5)
        self.assertEqual(created["seatIndex"], 0)

        # 2. Guest joins room
        status, _, raw = self._req(f"/api/rooms/{code}/join", method="POST", body={"name": "Bob"})
        self.assertEqual(status, 200)
        joined = json.loads(raw)
        guest_token = joined["clientToken"]
        self.assertEqual(joined["seatIndex"], 1)
        self.assertEqual(joined["role"], "guest")

        # 3. Guest reconnects with reconnectToken -> restores exact seatIndex 1
        status, _, raw = self._req(
            f"/api/rooms/{code}/join",
            method="POST",
            body={"name": "Bob", "reconnectToken": guest_token},
        )
        rejoined = json.loads(raw)
        self.assertEqual(rejoined["seatIndex"], 1)
        self.assertEqual(rejoined["clientToken"], guest_token)

        # 4. Host updates lobby config & Guest syncs it
        _, _, raw = self._req(
            f"/api/rooms/{code}/lobby",
            method="POST",
            body={
                "clientToken": host_token,
                "seatCount": 3,
                "config": {"seed": "42", "expansions": {"abbot": True, "river": True}},
            },
        )
        lobby_resp = json.loads(raw)
        self.assertEqual(len(lobby_resp["lobby"]["seats"]), 3)

        _, _, raw = self._req(f"/api/rooms/{code}/sync?token={guest_token}&sinceVersion=0")
        sync_guest = json.loads(raw)
        self.assertEqual(sync_guest["lobby"]["config"]["seed"], "42")

        # 5. Host starts match with sanitized state (no mainDeck tile IDs)
        sanitized_state = {
            "phase": "PLACE_TILE",
            "currentPlayerIndex": 1,
            "remainingMain": 70,
            "remainingRiver": 10,
            "mainDeck": [],
            "riverDeck": [],
            "board": [["0,0", {"x": 0, "y": 0, "tileId": "RIV-01", "rot": 0}]],
        }
        _, _, raw = self._req(
            f"/api/rooms/{code}/start",
            method="POST",
            body={"clientToken": host_token, "state": sanitized_state},
        )
        self.assertEqual(json.loads(raw)["version"], 1)

        # 6. Guest submits action -> Host polls actionQueue -> Host pushes version 2
        _, _, raw = self._req(
            f"/api/rooms/{code}/action",
            method="POST",
            body={"clientToken": guest_token, "action": {"type": "PLACE_TILE", "payload": {"x": 0, "y": 1, "rot": 0}}},
        )
        seq = json.loads(raw)["seq"]
        self.assertEqual(seq, 1)

        _, _, raw = self._req(f"/api/rooms/{code}/sync?token={host_token}&sinceVersion=1&sinceSeq=0")
        host_sync = json.loads(raw)
        self.assertEqual(len(host_sync["actions"]), 1)
        self.assertEqual(host_sync["actions"][0]["seatIndex"], 1)

        # Host pushes updated state & acks seq=1
        sanitized_state["currentPlayerIndex"] = 0
        _, _, raw = self._req(
            f"/api/rooms/{code}/state",
            method="POST",
            body={"clientToken": host_token, "state": sanitized_state, "lastProcessedSeq": 1},
        )
        self.assertEqual(json.loads(raw)["version"], 2)

        # Guest polls sync with sinceVersion=1 -> receives version 2 and empty mainDeck
        _, _, raw = self._req(f"/api/rooms/{code}/sync?token={guest_token}&sinceVersion=1")
        guest_sync = json.loads(raw)
        self.assertTrue(guest_sync["changed"])
        self.assertEqual(guest_sync["version"], 2)
        self.assertEqual(guest_sync["state"]["mainDeck"], [])
        self.assertEqual(guest_sync["state"]["remainingMain"], 70)

    def test_saboteur_multi_game_and_private_state_isolation(self):
        # 1. Host creates a Saboteur room
        status, _, raw = self._req("/api/rooms", method="POST", body={"name": "HostA", "gameId": "saboteur"})
        self.assertEqual(status, 201)
        created = json.loads(raw)
        code = created["roomCode"]
        host_token = created["hostToken"]
        self.assertEqual(created["gameId"], "saboteur")

        # 2. Guest joins seat 1
        _, _, raw = self._req(f"/api/rooms/{code}/join", method="POST", body={"name": "GuestB"})
        joined = json.loads(raw)
        guest_token = joined["clientToken"]
        self.assertEqual(joined["gameId"], "saboteur")
        self.assertEqual(joined["seatIndex"], 1)

        # 3. Host starts match with split publicState + privateBySeat
        pub = {"gameId": "saboteur", "round": 1, "phase": "PLAY_TURN", "players": [{"id": 0}, {"id": 1}]}
        priv = {
            "0": {"seatIndex": 0, "role": "SABOTEUR", "hand": ["S1-D01"], "knownGoals": {"0": "GOLD"}},
            "1": {"seatIndex": 1, "role": "MINER", "hand": ["S1-P01"], "knownGoals": {}},
        }
        _, _, raw = self._req(
            f"/api/rooms/{code}/start",
            method="POST",
            body={"clientToken": host_token, "publicState": pub, "privateBySeat": priv},
        )
        self.assertEqual(json.loads(raw)["version"], 1)

        # 4. Spectator joins (seat 2 open -> wait, Saboteur starts with 3 seats! Fill seat 2 first, then Spectator)
        _, _, raw = self._req(f"/api/rooms/{code}/join", method="POST", body={"name": "GuestC"})
        _, _, raw = self._req(f"/api/rooms/{code}/join", method="POST", body={"name": "SpecD"})
        spec = json.loads(raw)
        self.assertEqual(spec["role"], "spectator")
        spec_token = spec["clientToken"]

        # 5. Verify strict per-seat privateState filtering on /sync
        _, _, raw0 = self._req(f"/api/rooms/{code}/sync?token={host_token}&sinceVersion=0")
        s0 = json.loads(raw0)
        self.assertEqual(s0["privateState"]["role"], "SABOTEUR")
        self.assertEqual(s0["privateState"]["knownGoals"], {"0": "GOLD"})
        self.assertNotIn("privateBySeat", s0)

        _, _, raw1 = self._req(f"/api/rooms/{code}/sync?token={guest_token}&sinceVersion=0")
        s1 = json.loads(raw1)
        self.assertEqual(s1["privateState"]["role"], "MINER")
        self.assertEqual(s1["privateState"]["hand"], ["S1-P01"])
        self.assertEqual(s1["privateState"]["knownGoals"], {})
        self.assertNotIn("privateBySeat", s1)

        _, _, raw_sp = self._req(f"/api/rooms/{code}/sync?token={spec_token}&sinceVersion=0")
        ssp = json.loads(raw_sp)
        self.assertIsNone(ssp["privateState"])
        self.assertNotIn("privateBySeat", ssp)

    def test_all_seven_game_ids_and_lobby_switching(self):
        all_games = ["carcassonne", "saboteur", "loveletter", "skull", "coup", "azul", "deepsea"]
        _, _, raw = self._req("/api/rooms", method="POST", body={"name": "HubHost", "gameId": "coup"})
        created = json.loads(raw)
        code = created["roomCode"]
        host_token = created["hostToken"]
        self.assertEqual(created["gameId"], "coup")

        for gid in all_games:
            _, _, raw = self._req(
                f"/api/rooms/{code}/lobby",
                method="POST",
                body={"clientToken": host_token, "gameId": gid},
            )
            res = json.loads(raw)
            self.assertEqual(res["lobby"]["gameId"], gid)
            self.assertEqual(res["lobby"]["roomCode"], code)

    def test_tunnel_endpoints_and_localhost_security(self):
        # 1. Server info includes new fields
        status, _, raw = self._req("/api/server-info")
        self.assertEqual(status, 200)
        info = json.loads(raw)
        for key in ("isLocalHost", "tunnelStatus", "publicUrl", "lanUrl", "cloudflaredInstalled", "tunnelError"):
            self.assertIn(key, info)
        self.assertTrue(info["isLocalHost"])
        self.assertEqual(info["tunnelStatus"], "offline")

        # 2. Proxied request is NOT localhost & gets 403 on tunnel endpoints
        _, _, raw_proxy = self._req("/api/server-info", headers={"X-Forwarded-For": "203.0.113.5"})
        self.assertFalse(json.loads(raw_proxy)["isLocalHost"])
        for ep in ("/api/tunnel/start", "/api/tunnel/stop"):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                self._req(ep, method="POST", body={}, headers={"X-Forwarded-For": "203.0.113.5"})
            self.assertEqual(ctx.exception.code, 403)

        # 3. Missing cloudflared returns 400 + error status gracefully
        with mock.patch("server.shutil.which", return_value=None):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                self._req("/api/tunnel/start", method="POST", body={})
            self.assertEqual(ctx.exception.code, 400)
            err_body = json.loads(ctx.exception.read().decode("utf-8"))
            self.assertEqual(err_body["tunnelStatus"], "error")
            self.assertTrue(err_body["tunnelError"])

        # Stop resets to offline
        status, _, raw_stop = self._req("/api/tunnel/stop", method="POST", body={})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw_stop)["tunnelStatus"], "offline")

        # 4. Mocked cloudflared subprocess parses public URL and stops cleanly
        class FakeProc:
            def __init__(self):
                self.stdout = io.StringIO("INF +---+\nINF | https://mock-razvy.trycloudflare.com |\n")
                self._done = threading.Event()

            def poll(self):
                return 0 if self._done.is_set() else None

            def wait(self, timeout=None):
                self._done.wait(timeout=timeout)
                return 0

            def terminate(self):
                self._done.set()

            def kill(self):
                self._done.set()

        with mock.patch("server.shutil.which", return_value="/usr/local/bin/cloudflared"), mock.patch(
            "server.subprocess.Popen", return_value=FakeProc()
        ):
            status, _, raw_start = self._req("/api/tunnel/start", method="POST", body={})
            self.assertEqual(status, 200)
            time.sleep(0.15)
            _, _, raw_info = self._req("/api/server-info")
            live_info = json.loads(raw_info)
            self.assertEqual(live_info["tunnelStatus"], "online")
            self.assertEqual(live_info["publicUrl"], "https://mock-razvy.trycloudflare.com")

            status, _, raw_stop2 = self._req("/api/tunnel/stop", method="POST", body={})
            self.assertEqual(status, 200)
            stop2 = json.loads(raw_stop2)
            self.assertEqual(stop2["tunnelStatus"], "offline")
            self.assertIsNone(stop2["publicUrl"])

    def test_sse_events_wakeup_and_no_secrets(self):
        _, _, raw = self._req("/api/rooms", method="POST", body={"name": "SSEHost", "gameId": "carcassonne"})
        created = json.loads(raw)
        code = created["roomCode"]
        host_token = created["hostToken"]

        _, _, raw_j = self._req(f"/api/rooms/{code}/join", method="POST", body={"name": "SSEGuest"})
        guest_token = json.loads(raw_j)["clientToken"]

        # Unauthorized token rejected
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._req(f"/api/rooms/{code}/events?token=invalid")
        self.assertEqual(ctx.exception.code, 403)

        # Open streaming SSE connection in background thread
        received = []
        ready = threading.Event()
        done = threading.Event()

        def reader():
            req = urllib.request.Request(f"{self.base_url}/api/rooms/{code}/events?token={guest_token}")
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertIn("text/event-stream", resp.headers.get("Content-Type", ""))
                while not done.is_set():
                    line = resp.readline()
                    if not line:
                        break
                    text = line.decode("utf-8", errors="ignore")
                    received.append(text)
                    if "event: connected" in text:
                        ready.set()
                    if "data: state:" in text:
                        done.set()
                        break

        t = threading.Thread(target=reader, daemon=True)
        t.start()
        self.assertTrue(ready.wait(timeout=3.0), "SSE stream did not connect")

        self._req(f"/api/rooms/{code}/lobby", method="POST", body={"clientToken": host_token, "config": {"seed": "sse"}})
        self._req(f"/api/rooms/{code}/action", method="POST", body={"clientToken": guest_token, "action": {"type": "SKIP_FIGURE", "payload": {"secret": "NO_LEAK"}}})
        self._req(f"/api/rooms/{code}/state", method="POST", body={"clientToken": host_token, "publicState": {"v": 1}, "privateBySeat": {"0": {"secret": "HOST_ONLY"}}, "lastProcessedSeq": 1})

        self.assertTrue(done.wait(timeout=3.0), "SSE stream did not receive state wake")
        t.join(timeout=2.0)
        joined = "".join(received)
        self.assertIn("data: lobby:", joined)
        self.assertIn("data: action:", joined)
        self.assertIn("data: state:", joined)
        self.assertNotIn("HOST_ONLY", joined)
        self.assertNotIn("NO_LEAK", joined)


if __name__ == "__main__":
    unittest.main()
