from app import create_app
from tools.build_pages import build


def test_master_remains_public_and_historical_suits_are_not_exported(tmp_path):
    build(tmp_path, "/preview")
    master = "static/models/mark3-v004/iron-man-mark3-v004.glb"
    page = (tmp_path / "city" / "index.html").read_text(encoding="utf-8")
    with create_app().test_client() as client:
        with client.get("/" + master, headers={"Range": "bytes=0-3"}) as response:
            assert response.status_code == 206
            assert response.data == b"glTF"
    assert (tmp_path / master).read_bytes()[:4] == b"glTF"
    assert 'id="city-suit"' not in page
    assert not (tmp_path / "static/models/helmet-review-v001").exists()
