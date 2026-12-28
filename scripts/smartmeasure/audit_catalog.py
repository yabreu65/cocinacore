#!/usr/bin/env python3
"""Independently compare published SmartMeasure references with the pinned USDA CSVs."""
import argparse
import csv
import hashlib
import io
import json
from decimal import Decimal
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/src/lib/smartmeasure/data/usda-sr-legacy-2018.json"
SHA256 = "b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0"
# Independent transcription of the source descriptions supported by the importer.
DESCRIPTIONS = {
    "cup": ("cup", None, None), "tbsp": ("tablespoon", None, None),
    "tablespoon": ("tablespoon", None, None), "tsp": ("teaspoon", None, None),
    "teaspoon": ("teaspoon", None, None),
    "cup, chopped": ("cup", "chopped", None), "cup, diced": ("cup", "diced", None),
    "cup, sliced": ("cup", "sliced", None), "cup, shredded": ("cup", "shredded", None),
    "cup, cooked": ("cup", "cooked", None), "cup, mashed": ("cup", "mashed", None),
    "cup, grated": ("cup", "grated", None), "cup chopped": ("cup", "chopped", None),
    "cup grated": ("cup", "grated", None), "cup slices": ("cup", "sliced", None),
    "cup, chopped or sliced": ("cup", "chopped-or-sliced", None),
    "tbsp chopped": ("tablespoon", "chopped", None), "cup pieces": ("cup", "pieces", None),
    "cup whole kernels": ("cup", "whole-kernels", None),
    **{x: (x, None, None) for x in ("piece", "slice", "clove", "fillet", "breast", "thigh", "drumstick", "steak")},
    **{x: ("item", None, x.replace(" ", "-")) for x in ("small", "medium", "large", "extra large", "jumbo")},
}

def table(archive, filename):
    names = [name for name in archive.namelist() if name.endswith("/" + filename + ".csv")]
    if len(names) != 1:
        raise ValueError("Ambiguous source table: " + filename)
    with archive.open(names[0]) as stream:
        return {row["id"] if filename == "food_portion" else row["fdc_id"]: row
                for row in csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig"))}

def audit(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != SHA256:
        raise ValueError("USDA archive checksum mismatch")
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    if catalog["source"]["sha256"] != SHA256:
        raise ValueError("Catalog checksum mismatch")
    with zipfile.ZipFile(path) as archive:
        foods, portions = table(archive, "food"), table(archive, "food_portion")
    seen_foods, seen_portions = set(), set()
    for food in catalog["foods"]:
        fid = food["fdcId"]
        row = foods[fid]
        if fid in seen_foods or (row["description"], row["food_category_id"]) != (food["sourceName"], food["categoryId"]):
            raise ValueError("Food mismatch: " + fid)
        seen_foods.add(fid)
        for portion in food["portions"]:
            pid = portion["id"]
            src = portions[pid]
            expected = DESCRIPTIONS.get(src["modifier"])
            actual = (portion["unit"], portion["preparation"], portion["size"])
            if (pid in seen_portions or src["fdc_id"] != fid or src["measure_unit_id"] != "9999"
                or src["portion_description"] or expected != actual
                or src["modifier"] != portion["sourceDescription"]
                or src["amount"] != portion["amount"] or src["gram_weight"] != portion["grams"]
                or Decimal(portion["amount"]) <= 0 or Decimal(portion["grams"]) <= 0):
                raise ValueError("Portion mismatch: " + pid)
            seen_portions.add(pid)
    if len(seen_foods) != 500 or len(seen_portions) != 653:
        raise ValueError("Unexpected catalog coverage")
    print(f"PASS: {len(seen_foods)} foods and {len(seen_portions)} portions match the pinned USDA source")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    audit(parser.parse_args().archive)
