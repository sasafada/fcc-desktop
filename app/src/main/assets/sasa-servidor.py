"""Liga o FCC Server com porteiro: só o Sasa AI e a IA aberta por ele são atendidos.

Sem isto, qualquer app do celular poderia usar 127.0.0.1:8082 para gastar a cota da pessoa ou mudar a configuração.
As senhas ficam em ~/.fcc/sasa.json, criado pelo app: "dono" abre tudo; "ia" só abre o que gera respostas (/v1).
"""
import hashlib
import hmac
import json
import os
import sys

with open(os.path.expanduser("~/.fcc/sasa.json"), encoding="utf-8") as f:
    _k = json.load(f)
DONO, IA = _k["dono"].encode(), _k["ia"].encode()
if len(DONO) < 32 or len(IA) < 32 or DONO == IA:
    raise SystemExit("senhas internas inválidas")


def _igual(a, b):
    return hmac.compare_digest(a, b)


def _cookie(raw):
    for p in raw.split(b";"):
        n, _, v = p.strip().partition(b"=")
        if n == b"sasa" and _igual(v, DONO):
            return True
    return False


class Porteiro:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        kind = scope["type"]
        if kind == "lifespan":
            return await self.app(scope, receive, send)
        if kind != "http":
            return await send({"type": "websocket.close", "code": 1008})
        head = {}
        for n, v in scope["headers"]:
            head.setdefault(n.lower(), v)
        path, method = scope["path"], scope["method"]
        if path == "/health" and method in ("GET", "HEAD"):
            # o app manda um desafio; só este servidor sabe responder, então um impostor na porta é descoberto
            d = head.get(b"x-sasa-desafio", b"")
            if 16 <= len(d) <= 128:
                prova = hmac.new(DONO, d, hashlib.sha256).hexdigest().encode()
                real = send

                async def send(m):
                    if m["type"] == "http.response.start":
                        m = {**m, "headers": [*m.get("headers", []), (b"x-sasa-prova", prova)]}
                    await real(m)
            return await self.app(scope, receive, send)
        ok = _igual(head.get(b"x-sasa-chave", b""), DONO) or _cookie(head.get(b"cookie", b""))
        if not ok and (path == "/v1" or path.startswith("/v1/")):
            auth = head.get(b"authorization", b"")
            tok = auth[7:].strip() if auth[:7].lower() == b"bearer " else head.get(b"x-api-key", b"")
            ok = _igual(tok, IA)
        if not ok and path == "/" and method in ("HEAD", "OPTIONS"):
            ok = True  # o Claude Code só confere se há alguém na porta
        if ok:
            return await self.app(scope, receive, send)
        body = b'{"type":"error","error":{"type":"authentication_error","message":"Acesso negado."}}'
        await send({"type": "http.response.start", "status": 401, "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
        await send({"type": "http.response.body", "body": body})


import uvicorn  # noqa: E402

_init = uvicorn.Config.__init__


def _config(self, app, *a, **k):
    _init(self, Porteiro(app), *a, **k)


uvicorn.Config.__init__ = _config

from free_claude_code.cli.entrypoints import serve  # noqa: E402

sys.argv[0] = "fcc-server"
sys.exit(serve())
