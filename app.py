"""Flask application for the IvRevver portfolio and Yandex ID login."""

import json
import os
import re
import secrets
from http.client import HTTPException
from urllib.error import URLError, HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import Flask, Response, abort, redirect, render_template, request, session, url_for

app = Flask(__name__, static_folder="assets", static_url_path="/assets")
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "local-development-key-change-me")
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("FLASK_ENV") == "production",
)
YANDEX_CLIENT_ID = os.environ.get("YANDEX_CLIENT_ID")
YANDEX_CLIENT_SECRET = os.environ.get("YANDEX_CLIENT_SECRET")
YANDEX_AUTHORIZE_URL = "https://oauth.yandex.ru/authorize"
YANDEX_TOKEN_URL = "https://oauth.yandex.ru/token"
YANDEX_PROFILE_URL = "https://login.yandex.ru/info?format=json"
YANDEX_AVATAR_BASE_URL = "https://avatars.yandex.net/get-yapic"
AVATAR_ID_PATTERN = re.compile(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*")
AVATAR_MIME_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"}
MAX_AVATAR_BYTES = 1024 * 1024


def valid_avatar_id(avatar_id):
    return (
        isinstance(avatar_id, str)
        and len(avatar_id) <= 200
        and AVATAR_ID_PATTERN.fullmatch(avatar_id) is not None
    )


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/magic")
def magic():
    if "yandex_user" not in session:
        return render_template("magic.html", user=None)
    return render_template("magic.html", user=session["yandex_user"])


@app.get("/magic/avatar")
def magic_avatar():
    user = session.get("yandex_user")
    avatar_id = user.get("avatar_id") if user else None
    if not valid_avatar_id(avatar_id):
        abort(404)

    avatar_url = f"{YANDEX_AVATAR_BASE_URL}/{avatar_id}/islands-200"
    try:
        with urlopen(avatar_url, timeout=5) as response:
            content_type = response.headers.get_content_type()
            if content_type not in AVATAR_MIME_TYPES:
                abort(502)
            image = response.read(MAX_AVATAR_BYTES + 1)
    except (OSError, HTTPException):
        abort(502)

    if not image or len(image) > MAX_AVATAR_BYTES:
        abort(502)
    return Response(
        image,
        mimetype=content_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@app.get("/login/yandex")
def yandex_login():
    if not YANDEX_CLIENT_ID:
        abort(503, description="Вход через Яндекс пока не настроен.")
    state = secrets.token_urlsafe(32)
    session["oauth_state"] = state
    params = {
        "response_type": "code",
        "client_id": YANDEX_CLIENT_ID,
        "redirect_uri": url_for("yandex_callback", _external=True),
        "state": state,
    }
    return redirect(f"{YANDEX_AUTHORIZE_URL}?{urlencode(params)}")


@app.get("/login/yandex/callback")
def yandex_callback():
    expected_state = session.pop("oauth_state", None)
    if not expected_state or request.args.get("state") != expected_state:
        abort(400, description="Не удалось проверить ответ авторизации. Попробуйте войти ещё раз.")
    if request.args.get("error"):
        return redirect(url_for("magic"))
    code = request.args.get("code")
    if not code or not YANDEX_CLIENT_ID or not YANDEX_CLIENT_SECRET:
        abort(400, description="Яндекс не вернул код авторизации.")

    redirect_uri = url_for("yandex_callback", _external=True)
    try:
        token_request = Request(
            YANDEX_TOKEN_URL,
            data=urlencode({
                "grant_type": "authorization_code",
                "code": code,
                "client_id": YANDEX_CLIENT_ID,
                "client_secret": YANDEX_CLIENT_SECRET,
                "redirect_uri": redirect_uri,
            }).encode(),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        with urlopen(token_request, timeout=10) as response:
            access_token = json.load(response)["access_token"]
        profile_request = Request(
            YANDEX_PROFILE_URL,
            headers={"Authorization": f"OAuth {access_token}"},
        )
        with urlopen(profile_request, timeout=10) as response:
            profile = json.load(response)
    except (HTTPError, URLError, TimeoutError, ValueError, KeyError):
        abort(502, description="Не удалось завершить вход через Яндекс. Попробуйте позже.")

    if not profile.get("id"):
        abort(502, description="Яндекс не вернул идентификатор пользователя.")
    user = {
        "id": profile["id"],
        "name": profile.get("display_name") or profile.get("login") or "Пользователь Яндекса",
    }
    avatar_id = profile.get("default_avatar_id")
    if profile.get("is_avatar_empty") is False and valid_avatar_id(avatar_id):
        user["avatar_id"] = avatar_id
    session.clear()
    session["yandex_user"] = user
    return redirect(url_for("magic"))


@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("magic"))


if __name__ == "__main__":
    app.run(debug=True)
