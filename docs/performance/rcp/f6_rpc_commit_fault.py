"""Disposable test-only fault injection: discard a real PostgreSQL COMMIT acknowledgment.
No SQL, credentials or frame contents are logged. Never use against hosted services.
"""
import socket
import socketserver
import struct
import threading
import urllib.parse

def exact(sock, size):
    data = bytearray()
    while len(data) < size:
        part = sock.recv(size - len(data))
        if not part:
            raise EOFError()
        data.extend(part)
    return bytes(data)

def shutdown(sock):
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass

class Relay(socketserver.BaseRequestHandler):
    def handle(self):
        client = self.request
        client.settimeout(8)
        with socket.create_connection(self.server.target, timeout=5) as backend:
            backend.settimeout(8)
            with self.server.guard:
                self.server.connections += 1
                ordinal = self.server.connections
            def upstream():
                try:
                    while True:
                        data = client.recv(65536)
                        if not data:
                            break
                        backend.sendall(data)
                except OSError:
                    pass
                finally:
                    shutdown(backend)
            worker = threading.Thread(target=upstream, daemon=True)
            worker.start()
            try:
                # SSL and GSS negotiation are disabled for this loopback-only fixture.
                # Backend frames begin with type byte and network-order length.
                while True:
                    header = exact(backend, 5)
                    length = struct.unpack("!I", header[1:])[0]
                    if not 4 <= length <= 16 * 1024 * 1024:
                        raise ValueError("unexpected frame length")
                    payload = exact(backend, length - 4)
                    if header[:1] == b"C" and payload == b"COMMIT\x00":
                        with self.server.guard:
                            self.server.commits += 1
                            drop = ordinal == self.server.drop_connection
                            if drop:
                                self.server.dropped += 1
                        if drop:
                            # PostgreSQL executed COMMIT, but psql never receives the acknowledgment.
                            return
                    client.sendall(header + payload)
            except (OSError, EOFError, ValueError):
                pass
            finally:
                shutdown(client)
                shutdown(backend)
                worker.join(timeout=1)

class CommitFaultProxy(socketserver.ThreadingTCPServer):
    daemon_threads = True
    def __init__(self, db_url, drop_connection):
        p = urllib.parse.urlsplit(db_url)
        assert p.hostname in ("127.0.0.1", "localhost")
        assert p.username == "starship_gateway_experiment" and p.password is None
        assert drop_connection in (1, 2)
        self.target = (p.hostname, p.port)
        self.drop_connection = drop_connection
        self.guard = threading.Lock()
        self.connections = self.commits = self.dropped = 0
        super().__init__(("127.0.0.1", 0), Relay)
        self.url = urllib.parse.urlunsplit((p.scheme,
            p.username + "@127.0.0.1:" + str(self.server_address[1]),
            p.path, "sslmode=disable&gssencmode=disable", ""))
    def __enter__(self):
        self.worker = threading.Thread(target=self.serve_forever, daemon=True)
        self.worker.start()
        return self
    def __exit__(self, *_):
        self.shutdown()
        self.server_close()
        self.worker.join(timeout=2)
