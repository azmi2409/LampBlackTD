"""Serve only the files deployed to play, never the checkout's credentials."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Game(SimpleHTTPRequestHandler):
    def send_head(self):
        file = Path(self.translate_path(self.path)).resolve()
        root = Path.cwd()
        if file == root:
            file = root / 'index.html'
        if (file == root / 'index.html' or any(file.is_relative_to(root / folder) for folder in ('js', 'css', 'sounds'))) and file.is_file():
            return super().send_head()
        self.send_error(404)


ThreadingHTTPServer(('127.0.0.1', 8000), Game).serve_forever()
