"""Loopback-only research gateway. Not a hosted service or production configuration."""
import base64, http.server, json, os, re, socket, subprocess, threading, time, urllib.error, urllib.parse, urllib.request, uuid

ROUTES = {"/rpc/logbook": ("logbook", "starship_logbook_device"),
          "/rpc/performance": ("performance", "starship_aircraft_performance")}
ORIGIN = "https://starship-disposable.invalid"
MAX_BYTES = 65536  # synthetic only; gate C must determine compatible limits
MAX_ACTIVE = 4
MAX_REQUEST_SECONDS = 10  # research only, below existing client timeout
MAX_INGRESS_SECONDS = 3
DB = os.environ["GATEWAY_DB_URL"]
AUTH = os.environ["GATEWAY_AUTH_URL"]
ANON = os.environ["GATEWAY_ANON_KEY"]
assert urllib.parse.urlsplit(DB).hostname in ("127.0.0.1", "localhost")
assert urllib.parse.urlsplit(DB).username == "starship_gateway_experiment"
assert urllib.parse.urlsplit(DB).password is None
assert urllib.parse.urlsplit(AUTH).hostname in ("127.0.0.1", "localhost")
assert os.environ.get("PGPASSWORD")
assert not any(os.environ.get(k) for k in ("SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD", "SUPABASE_PROJECT_ID"))
SAFE_MESSAGES = frozenset((
    "DEVICE NOT LINKED", "DEVICE REVOKED", "RCP NOT QUALIFIED",
    "INVALID RECOVERY KEY", "INVALID PAIRING CODE", "PAIRING CODE EXPIRED",
    "DEVICE LINKED TO ANOTHER LOGBOOK", "SAMPLE ID CONFLICT", "REFRESH ACTIVE FACTOR",
    "CORRECTION CONFLICTS WITH CRUISE SAMPLE UTC",
    "CORRECTION CONFLICTS WITH CRUISE SAMPLE FOB",
    "PERFORMANCE RESET REOPEN F6", "LOGBOOK RESET REFRESH",
    "PERFORMANCE RESET RELOAD EFB", "RESET CONFIRMATION STALE",
    "CHECK CRUISE CHECKPOINT ORDER", "CHECK CRUISE SAMPLE FOB",
    "CONFIRM ACTUAL STABLE MNOP INTERVAL", "INVALID CALIBRATION PROTOCOL",
    "INVALID PERFORMANCE REQUEST", "RCP NOT QUALIFIED OR INVALID REGIME",
    "CONFIRM CALIBRATION REGIME",
    "INVALID FLIGHT ID",
    "INVALID UTC OR FUEL",
    "POINT NOT CONFIRMED",
    "FLIGHT POINT CHANGED",
    "CONFIRM PREVIOUS POINT FIRST",
    "CHECK UTC POINT ORDER",
    "CHECK FOB POINT ORDER",
    "POINT ALREADY CONFIRMED",
    "FOB EXCEEDS PREVIOUS POINT",
    "TOD PRECEDES LAST CRUISE SAMPLE",
    "INVALID SAMPLE TAIL",
    "INVALID SAMPLE",
    "CONFIRM TOC FIRST",
    "CRUISE CLOSED BY TOD",
    "INVALID PERFORMANCE ACTION",
))
def expr(value):
    encoded = base64.b64encode(json.dumps(value, ensure_ascii=True, separators=(",", ":")).encode()).decode()
    return "convert_from(decode('" + encoded + "','base64'),'UTF8')::jsonb"

def remaining(deadline, cap):
    value = min(cap, deadline - time.monotonic())
    if value <= 0:
        raise TimeoutError("deadline")
    return value

def tx(sql, uid=None, *, deadline):
    claims = json.dumps({"sub": uid, "role": "authenticated"} if uid else {"role": "anon"})
    script = ("begin; set local statement_timeout='1500ms'; "
              "set local lock_timeout='1200ms'; "
              "set local idle_in_transaction_session_timeout='2500ms'; "
              "set local \"request.jwt.claim.sub\"='" + (uid or "") + "'; "
              "set local \"request.jwt.claims\"='" + claims + "'; "
              "select " + sql + "; commit;")
    try:
        p = subprocess.run(["psql", "-X", DB, "-Atq", "-v", "ON_ERROR_STOP=1",
                            "-v", "VERBOSITY=verbose", "-f", "-"],
                           input=script, text=True, capture_output=True, timeout=remaining(deadline, 4))
        if p.returncode:
            # Never expose stderr, SQL, CONTEXT or arbitrary database messages.
            m = re.search(r"ERROR:\s+P0001:\s+([A-Z ]{3,48})\s*$", p.stderr, re.M)
            if m and m.group(1) in SAFE_MESSAGES:
                return 400, {"message": m.group(1)}
            return 503, {"message": "REQUEST FAILED"}
        result = json.loads(p.stdout.strip())
        if not isinstance(result, dict):
            return 503, {"message": "REQUEST FAILED"}
        return 200, result
    except (OSError, subprocess.TimeoutExpired, ValueError):
        return 503, {"message": "REQUEST FAILED"}

def verify(header, *, deadline):
    if header is None:
        return 200, None
    if not re.fullmatch(r"Bearer [A-Za-z0-9_.-]{1,8192}", header):
        return 401, None
    req = urllib.request.Request(AUTH + "/auth/v1/user",
        headers={"apikey": ANON, "Authorization": header})
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=remaining(deadline, 2)) as r:
            return 200, str(uuid.UUID(json.load(r)["id"]))
    except urllib.error.HTTPError as e:
        return (401 if e.code in (400, 401, 403, 422) else 503), None
    except (OSError, ValueError, KeyError):
        return 503, None

def unique_object(pairs):
    result = {}
    for k, v in pairs:
        if k in result:
            raise ValueError("duplicate key")
        result[k] = v
    return result

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    def setup(self):
        self.deadline = time.monotonic() + MAX_REQUEST_SECONDS
        self.request.settimeout(2)
        super().setup()
        self.total_timer = threading.Timer(MAX_REQUEST_SECONDS, self.abort_socket)
        self.ingress_timer = threading.Timer(MAX_INGRESS_SECONDS, self.abort_socket)
        for timer in (self.total_timer, self.ingress_timer):
            timer.daemon = True
            timer.start()
    def abort_socket(self):
        # Interrupt a slow drip across multiple otherwise successful reads.
        try:
            self.request.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
    def finish(self):
        self.ingress_timer.cancel()
        self.total_timer.cancel()
        super().finish()
    def log_message(self, *_):
        pass
    def send_error(self, code, message=None, explain=None):
        self.reply(code, {"message": "REQUEST FAILED"})
    def reply(self, status, body=None, retry=None):
        raw = b"" if body is None else json.dumps(body, separators=(",", ":")).encode()
        try:
            self.send_response(status)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Connection", "close")
            self.send_header("Vary", "Origin")
            if getattr(self, "headers", {}).get("Origin") == ORIGIN:
                self.send_header("Access-Control-Allow-Origin", ORIGIN)
                self.send_header("Access-Control-Expose-Headers", "Retry-After")
                self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, apikey")
            if retry is not None:
                self.send_header("Retry-After", str(retry))
            self.end_headers()
            if raw:
                self.wfile.write(raw)
        except OSError:
            pass  # no replay after a lost response
        self.close_connection = True
    def route(self):
        if self.headers.get("Origin") not in (None, ORIGIN):
            self.reply(403, {"message": "REQUEST FAILED"})
            return None
        result = ROUTES.get(self.path)
        if result is None:
            self.reply(404, {"message": "REQUEST FAILED"})
        return result
    def do_OPTIONS(self):
        if self.route():
            self.reply(204)
    def do_GET(self):
        self.reply(405, {"message": "REQUEST FAILED"})
    def do_POST(self):
        route = self.route()
        if not route:
            return
        if self.headers.get("Transfer-Encoding") or len(self.headers.get_all("Content-Length", [])) != 1:
            return self.reply(400, {"message": "INVALID REQUEST"})
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,10}", length):
            return self.reply(400, {"message": "INVALID REQUEST"})
        n = int(length)
        if n > MAX_BYTES:
            return self.reply(413, {"message": "REQUEST TOO LARGE"})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"message": "INVALID REQUEST"})
        try:
            raw = self.rfile.read(n)
            if len(raw) != n:
                raise ValueError("truncated")
            envelope = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object,
                                  parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
            if not isinstance(envelope, dict) or set(envelope) != {"p"}:
                raise ValueError("envelope")
            p = envelope["p"]
            if not isinstance(p, dict) or not isinstance(p.get("secret"), str) or not re.fullmatch(r"[a-f0-9]{64}", p["secret"]):
                raise ValueError("credential")
            if not isinstance(p.get("action"), str) or not re.fullmatch(r"[a-z-]{1,40}", p["action"]):
                raise ValueError("action")
        except (ValueError, OSError, RecursionError):
            return self.reply(400, {"message": "INVALID REQUEST"})
        if len(self.headers.get_all("Authorization", [])) > 1:
            return self.reply(400, {"message": "INVALID REQUEST"})
        self.ingress_timer.cancel()
        status, uid = verify(self.headers.get("Authorization"), deadline=self.deadline)
        if status != 200:
            return self.reply(status, {"message": "REQUEST FAILED"})
        endpoint, name = route
        payload = expr(p)
        status, admission = tx("starship_private.rpc_admission_experiment(" + payload + ",'" + endpoint + "')", deadline=self.deadline)
        if status != 200:
            return self.reply(503, {"message": "REQUEST FAILED"})
        if admission.get("allowed") is False:
            retry = admission.get("retryAfter")
            if type(retry) is not int or not 1 <= retry <= 60:
                return self.reply(503, {"message": "REQUEST FAILED"})
            return self.reply(429, {"message": "TRY AGAIN LATER"}, retry)
        if admission.get("allowed") is not True:
            return self.reply(503, {"message": "REQUEST FAILED"})
        # Admission COMMIT already confirmed. Never retry the business transaction.
        status, result = tx("starship_private." + name + "(" + payload + ")", uid, deadline=self.deadline)
        self.reply(status, result)

class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 8
    slots = threading.BoundedSemaphore(MAX_ACTIVE)
    def process_request(self, request, address):
        if not self.slots.acquire(blocking=False):
            try:
                request.settimeout(.2)
                request.sendall(b"HTTP/1.0 503 Service Unavailable\r\nCache-Control: no-store\r\nContent-Type: application/json\r\nContent-Length: 28\r\nConnection: close\r\n\r\n{\"message\":\"REQUEST FAILED\"}")
            except OSError:
                pass
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.slots.release()
            raise
    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()
    def handle_error(self, *_):
        pass

if __name__ == "__main__":
    with Server(("127.0.0.1", 0), Handler) as server:
        print(server.server_port, flush=True)
        server.serve_forever()
