from html.parser import HTMLParser

from app import create_app
from tools.build_pages import build


class ModelOptions(HTMLParser):
    def __init__(self, markup):
        super().__init__()
        self.urls = {}
        self.feed(markup)

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "option" and "data-url" in attributes:
            self.urls[attributes["value"]] = attributes["data-url"]


def test_blender_exports_are_selectable_and_packaged(tmp_path):
    build(tmp_path, "/preview")
    exported = ModelOptions((tmp_path / "city" / "index.html").read_text(encoding="utf-8")).urls
    with create_app().test_client() as client:
        local = ModelOptions(client.get("/city").get_data(as_text=True)).urls
        assert len(local) == 17
        assert "mark-iii" in local
        assert sum(key.startswith("helmet-") for key in local) == 5
        assert exported == {key: "/preview" + url for key, url in local.items()}

        for url in local.values():
            with client.get(url, headers={"Range": "bytes=0-3"}) as response:
                assert response.status_code == 206
                assert response.data == b"glTF"
            with (tmp_path / url.lstrip("/")).open("rb") as asset:
                assert asset.read(4) == b"glTF"
