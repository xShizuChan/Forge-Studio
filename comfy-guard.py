# Forge Studio: starts the video engine (ComfyUI) with a guard in front of it, run by the engine's own Python:
#   python.exe -s comfy-guard.py ComfyUI\main.py --port N ...
# The engine itself accepts a request for any host name, so a web page that points its own name at 127.0.0.1 could use it.
# The guard answers 403 unless the Host header is exactly 127.0.0.1:N or localhost:N and the browser (if any) says the request
# comes from the engine's own page (Sec-Fetch-Site absent, none or same-origin). Studio's own calls send no Sec-Fetch-Site.
import os
import runpy
import sys

from aiohttp import web

main = os.path.abspath(sys.argv[1])
port = sys.argv[sys.argv.index('--port') + 1] if '--port' in sys.argv[:-1] else '8188'
HOSTS = {f'127.0.0.1:{port}', f'localhost:{port}'}
SITES = {'none', 'same-origin'}


@web.middleware
async def guard(request, handler):
    hosts, sites = request.headers.getall('Host', []), request.headers.getall('Sec-Fetch-Site', [])
    if len(hosts) != 1 or hosts[0] not in HOSTS or any(s not in SITES for s in sites):
        return web.Response(status=403, text='Forbidden')
    return await handler(request)


_init = web.Application.__init__


def _guarded_init(self, *a, middlewares=(), **k):  # the guard goes first on every web app the engine makes
    _init(self, *a, middlewares=(guard, *middlewares), **k)


web.Application.__init__ = _guarded_init

# sys.path as when main.py runs by itself: its own folder wins, and this file's folder (it has a comfy\ folder of its
# own, the install folder) is never on it. The engine's ._pth file already keeps a script's folder off sys.path (safe_path).
here = os.path.dirname(os.path.abspath(__file__))
if not sys.flags.safe_path and sys.path and os.path.abspath(sys.path[0] or '.') == here:
    sys.path[0] = os.path.dirname(main)
sys.argv = sys.argv[1:]
runpy.run_path(main, run_name='__main__')
