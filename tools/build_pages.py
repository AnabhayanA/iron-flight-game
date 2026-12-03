"""Export the Flask templates and runtime assets for GitHub Pages."""
import argparse
import shutil
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import create_app
from app.city_assets import HELMETS, SUITS


def build(destination: Path, base: str) -> None:
    app = create_app()
    pages = {"/": "index.html", "/city": "city/index.html"}
    with app.test_client() as client:
        for route, filename in pages.items():
            response = client.get(route, environ_overrides={"SCRIPT_NAME": base})
            if response.status_code != 200:
                raise RuntimeError(f"Unable to render {route}: HTTP {response.status_code}")
            output = destination / filename
            output.parent.mkdir(parents=True, exist_ok=True)
            markup = response.get_data(as_text=True)
            markup = markup.replace(f'href="{base}/city"', f'href="{base}/city/"')
            markup = markup.replace(f'href="{base}/city?', f'href="{base}/city/?')
            output.write_text(markup, encoding="utf-8")

    static = ROOT / "app" / "static"
    for name in ("js", "css"):
        shutil.copytree(static / name, destination / "static" / name, dirs_exist_ok=True)
    for name in (
        "midtown/district.json",
        "midtown/brick-diff.jpg",
        "midtown/brick-nor_gl.jpg",
        "midtown/brick-rough.jpg",
        *(f"models/{file}" for _, _, file in [*SUITS, *HELMETS]),
        "models/wire-reference-bulk-v001/runtime/anchors.json",
        "models/wire-reference-bulk-v001/runtime/fire.png",
        "models/wire-reference-bulk-v001/runtime/hover.png",
    ):
        output = destination / "static" / name
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(static / name, output)
    midtown = ROOT / "blender" / "exports"
    for source, target in (("midtown.glb", "authored.glb"), ("midtown-collision.json", "authored-collision.json")):
        shutil.copy2(midtown / source, destination / "static" / "midtown" / target)
    (destination / ".nojekyll").touch()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "build" / "iron-flight-game")
    parser.add_argument("--base", default="/iron-flight-game")
    args = parser.parse_args()
    if args.base and (not args.base.startswith("/") or args.base.endswith("/")):
        parser.error("--base must start with a slash and have no trailing slash")
    build(args.output, args.base)
