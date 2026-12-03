
from pathlib import Path

from flask import Flask, abort, render_template, send_from_directory

from .city_assets import DEFAULT_SUIT, HELMETS, SUITS


def create_app():
    app = Flask(__name__)

    @app.get("/")
    def home():
        return render_template("index.html")

    @app.get("/city")
    def city_flight():
        return render_template(
            "city.html", suits=SUITS, helmets=HELMETS, default_suit=DEFAULT_SUIT
        )

    @app.get("/static/midtown/<name>")
    def authored_midtown_asset(name):
        exports = {"authored.glb": "midtown.glb", "authored-collision.json": "midtown-collision.json"}
        if name in {"district.json", "brick-diff.jpg", "brick-nor_gl.jpg", "brick-rough.jpg"}:
            return app.send_static_file("midtown/" + name)
        if name not in exports:
            abort(404)
        directory = Path(app.root_path).parent / "blender" / "exports"
        return send_from_directory(directory, exports[name])

    return app
