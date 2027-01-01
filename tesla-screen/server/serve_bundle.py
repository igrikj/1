#!/usr/bin/env python3
"""Hands the car certificate to the phone: GET /bundle over https with a bearer token."""
import hmac
import os
import ssl
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BUNDLE = os.environ["BUNDLE"]
TOKEN = open(os.environ["TOKEN_FILE"]).read().strip()


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def do_GET(self):
        sent = self.headers.get("Authorization", "").encode()
        if self.path != "/bundle" or not hmac.compare_digest(sent, b"Bearer " + TOKEN.encode()):
            self.send_error(404)
            return
        with open(BUNDLE, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", "application/x-pem-file")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        print(self.client_address[0], fmt % args, file=sys.stderr)


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def finish_request(self, request, client_address):
        # The handshake happens here, in the request's own thread, so a silent client cannot block the others.
        request.settimeout(10)
        with context.wrap_socket(request, server_side=True) as tls:
            super().finish_request(tls, client_address)

    def handle_error(self, request, client_address):
        print(client_address[0], sys.exc_info()[1], file=sys.stderr)


if len(TOKEN) < 32:
    sys.exit("token is too short")
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.load_cert_chain(BUNDLE)
Server(("", int(os.environ["PORT"])), Handler).serve_forever()
