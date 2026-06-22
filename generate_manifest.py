from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent
TENDERS_DIR = ROOT / "tenders"
MANIFEST = TENDERS_DIR / "index.json"
DATA_JS = ROOT / "data.js"


def main() -> None:
    tenders = sorted(path.name for path in TENDERS_DIR.iterdir() if path.is_dir())
    MANIFEST.write_text(
        json.dumps({"tenders": tenders}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    data = {"tenders": {}}
    for tender_id in tenders:
        tender_dir = TENDERS_DIR / tender_id
        data["tenders"][tender_id] = {
            "conclusion": _read_json(tender_dir / "conclusion.json"),
            "criteria_results": _read_json(tender_dir / "criteria_results.json"),
            "table_results": _read_json(tender_dir / "table_results.json"),
        }

    DATA_JS.write_text(
        "window.AGENT_PREVIEW_DATA = "
        + json.dumps(data, ensure_ascii=False, indent=2)
        + ";\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(tenders)} tenders to {MANIFEST.relative_to(ROOT)} and {DATA_JS.name}")


def _read_json(path: Path) -> dict:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    main()
