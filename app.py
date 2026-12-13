"""Flask application for the IvRevver portfolio and Yandex ID login."""

import json
import os
import secrets
from urllib.error import URLError, HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import Flask, abort, redirect, render_template, request, session, url_for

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


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/magic")
def magic():
    if "yandex_user" not in session:
        return render_template("magic.html", user=None)
    return render_template("magic.html", user=session["yandex_user"])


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
    session.clear()
    session["yandex_user"] = {
        "id": profile["id"],
        "name": profile.get("display_name") or profile.get("login") or "Пользователь Яндекса",
    }
    return redirect(url_for("magic"))


@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("magic"))


if __name__ == "__main__":
    app.run(debug=True)
