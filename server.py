#!/usr/bin/env python3
"""Local / Replit dev server for the Tasbih PWA (static files in ./public).

Run:  python3 server.py         then open http://localhost:8000
On Replit, press Run, then open the preview in a NEW TAB (the mic is blocked inside the preview pane).
"""
import http.server, os, socketserver, functools

PORT = int(os.environ.get("PORT", 8000))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json",
                      ".png": "image/png", ".svg": "image/svg+xml", ".css": "text/css", ".html": "text/html"}
    def end_headers(self):
        # always serve fresh files while developing
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Permissions-Policy", "microphone=(self)")
        super().end_headers()

socketserver.TCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(("0.0.0.0", PORT), functools.partial(Handler, directory=ROOT)) as httpd:
    print(f"Tasbih running on http://localhost:{PORT}")
    httpd.serve_forever()
