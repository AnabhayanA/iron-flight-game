from pathlib import Path

from flask import Flask, abort, render_template, send_from_directory

from .armor import CATALOG
from .players import blackout_progress, init_players


def create_app(config=None):
    app = Flask(__name__)
    if config:
        app.config.update(config)
    init_players(app)

    @app.get("/city")
    @app.get("/")
    def home():
        return render_template("city.html", armor_catalog=CATALOG, midtown_v3=True, blackout=blackout_progress())

    @app.get("/architecture-lab/")
    def architecture_lab():
        return render_template("architecture-lab.html")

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
