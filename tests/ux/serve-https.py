"""Loopback-only HTTPS server for WebKit CI.

The site deliberately sends CSP upgrade-insecure-requests. WebKit correctly
upgrades HTTP subresources to HTTPS, so an HTTP-only test server causes false
failures (missing styles, application scripts and DOCX handlers).
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import ssl
import sys

if len(sys.argv) != 3:
    raise SystemExit("Usage: python3 tests/ux/serve-https.py CERT_PATH KEY_PATH")

server = ThreadingHTTPServer(("127.0.0.1", 8766), SimpleHTTPRequestHandler)
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.load_cert_chain(certfile=sys.argv[1], keyfile=sys.argv[2])
server.socket = context.wrap_socket(server.socket, server_side=True)
print("EasyFile HTTPS test origin running at https://127.0.0.1:8766", flush=True)
try:
    server.serve_forever()
finally:
    server.server_close()
