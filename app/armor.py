import json
from pathlib import Path

CATALOG = json.loads((Path(__file__).parent / "static" / "armor-catalog.json").read_text(encoding="utf-8-sig"))
DEFAULT_SUIT = CATALOG["defaultSuit"]
DEFAULT_SKIN = CATALOG["defaultSkin"]
SKINS = {skin["id"]: skin for skin in CATALOG["skins"]}

SCHEMA = """
CREATE TABLE IF NOT EXISTS armor_loadouts (
    player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    suit TEXT NOT NULL,
    skin TEXT NOT NULL
);
"""


def collection(db, owner):
    # Saved runs are the progression ledger. Retries cannot award progress twice.
    flights = db.execute(
        "SELECT COUNT(*) FROM flight_runs WHERE player_id = ? AND saved_at IS NOT NULL",
        (owner,),
    ).fetchone()[0]
    unlocked_suits = [DEFAULT_SUIT]
    unlocked_skins = [skin["id"] for skin in SKINS.values() if skin["flights"] <= flights]
    row = db.execute("SELECT suit, skin FROM armor_loadouts WHERE player_id = ?", (owner,)).fetchone()
    equipped = (
        dict(row) if row and row["suit"] in unlocked_suits and row["skin"] in unlocked_skins
        else {"suit": DEFAULT_SUIT, "skin": DEFAULT_SKIN}
    )
    return {
        "equipped": equipped,
        "unlockedSuits": unlocked_suits,
        "unlockedSkins": unlocked_skins,
        "savedFlights": flights,
        "achievements": [
            achievement["id"] for achievement in CATALOG["achievements"]
            if achievement["flights"] <= flights
        ],
    }
