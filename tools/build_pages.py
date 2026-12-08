"""Export the Flask templates and runtime assets for GitHub Pages."""
import argparse
import hashlib
import shutil
from pathlib import Path
from flask import render_template
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import create_app


def build(destination: Path, base: str) -> None:
    app = create_app({"STATIC_PREVIEW": True})
    static = ROOT / "app" / "static"
    entry = static / "js" / "city-flight.js"
    revision = hashlib.sha256(entry.read_bytes()).hexdigest()[:12]
    entry_name = f"city-flight.{revision}.js"
    pages = [("/", "index.html"), ("/city", "city/index.html"),
             ("/architecture-lab/", "architecture-lab/index.html"), ("/city", "preview/v3/index.html")]
    with app.test_client() as client:
        for route, filename in pages:
            response = client.get(route, environ_overrides={"SCRIPT_NAME": base})
            if response.status_code != 200:
                raise RuntimeError(f"Unable to render {route}: HTTP {response.status_code}")
            output = destination / filename
            output.parent.mkdir(parents=True, exist_ok=True)
            markup = response.get_data(as_text=True)
            markup = markup.replace(f'href="{base}/city"', f'href="{base}/city/"')
            markup = markup.replace(f'href="{base}/city?', f'href="{base}/city/?')
            markup = markup.replace(f"/static/js/{entry.name}", f"/static/js/{entry_name}")
            output.write_text(markup, encoding="utf-8")

    with app.test_request_context(environ_overrides={"SCRIPT_NAME": base}):
        output = destination / "demo" / "index.html"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(render_template("browser-demo.html"), encoding="utf-8")

    for name in ("js", "css", "environment-assets", "vendor", "cinematic"):
        shutil.copytree(static / name, destination / "static" / name, dirs_exist_ok=True)
    exported_entry = destination / "static" / "js" / entry.name
    exported_entry.replace(exported_entry.with_name(entry_name))
    # Cached Pages HTML can still import the original entry URL.
    exported_entry.write_text(f'export {{ startCityFlight }} from "./{entry_name}";\n', encoding="utf-8")
    for name in (
        "armor-catalog.json",
        "midtown/district.json",
        "midtown/brick-diff.jpg",
        "midtown/brick-nor_gl.jpg",
        "midtown/brick-rough.jpg",
        "models/mark3-v004/iron-man-mark3-v004.glb",
    ):
        output = destination / "static" / name
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(static / name, output)
    shutil.copytree(static / "models" / "civilians", destination / "static" / "models" / "civilians", dirs_exist_ok=True)
    midtown = ROOT / "blender" / "exports"
    if not (midtown / "midtown.glb").is_file():
        midtown = ROOT / "iron-flight-game" / "blender" / "exports"
    for source, target in (("midtown.glb", "authored.glb"), ("midtown-collision.json", "authored-collision.json")):
        shutil.copy2(midtown / source, destination / "static" / "midtown" / target)
    shutil.copy2(ROOT / "docs" / "ENVIRONMENT-ASSET-MANIFEST.md", destination / "environment-credits.md")
    shutil.copy2(midtown / "NYC-DATA.md", destination / "original-midtown-credits.md")
    (destination / ".nojekyll").touch()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "build" / "iron-flight-game")
    parser.add_argument("--base", default="/iron-flight-game")
    args = parser.parse_args()
    if args.base and (not args.base.startswith("/") or args.base.endswith("/")):
        parser.error("--base must start with a slash and have no trailing slash")
    build(args.output, args.base)
