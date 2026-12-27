#!/usr/bin/env python3
"""Build the Spanish SmartMeasure reference catalog from the pinned USDA archive."""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[2]
URL = "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip"
SHA256 = "b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0"
OUTPUT = ROOT / "frontend/src/lib/smartmeasure/data/usda-sr-legacy-2018.json"
TERMS = Path(__file__).with_name("terms-es.json")
# These are literal USDA portion descriptions. No inferred spoon level or density.
MEASURES = {
    "cup": ("cup", None),
    "tbsp": ("tablespoon", None),
    "tablespoon": ("tablespoon", None),
    "tsp": ("teaspoon", None),
    "teaspoon": ("teaspoon", None),
    "cup, chopped": ("cup", "chopped"),
    "cup, diced": ("cup", "diced"),
    "cup, sliced": ("cup", "sliced"),
    "cup, shredded": ("cup", "shredded"),
    "cup, cooked": ("cup", "cooked"),
    "cup, mashed": ("cup", "mashed"),
    "cup, grated": ("cup", "grated"),
    "cup chopped": ("cup", "chopped"), "cup grated": ("cup", "grated"),
    "cup slices": ("cup", "sliced"), "cup, chopped or sliced": ("cup", "chopped-or-sliced"),
    "tbsp chopped": ("tablespoon", "chopped"),
    "cup pieces": ("cup", "pieces"),
    "cup whole kernels": ("cup", "whole-kernels"),
}
CATEGORIES = ["11", "9", "20", "16", "1", "2", "4", "12", "19", "15", "5", "13", "10", "14", "6"]
COUNT_MEASURES = {
    "piece": ("piece", None), "slice": ("slice", None), "clove": ("clove", None),
    "fillet": ("fillet", None), "breast": ("breast", None), "thigh": ("thigh", None),
    "drumstick": ("drumstick", None), "steak": ("steak", None),
    "small": ("item", "small"), "medium": ("item", "medium"),
    "large": ("item", "large"), "extra large": ("item", "extra-large"),
    "jumbo": ("item", "jumbo"),
}
# Frequently used ingredients with verified USDA portions, included before other variants.
PREFERRED_IDS = ("170457", "170026", "170393", "170000", "169230", "171287", "168936",
                 "169655", "171413", "173468", "169640", "168877", "171265", "173430",
                 "173410", "167747", "173944", "173734", "173756", "169698", "171320",
                 "170108", "168462")
NAME_OVERRIDES = {'167747': 'Jugo de limón, en crudo', '168462': 'Espinaca, en crudo', '168877': 'Arroz blanco de grano largo, regular, en crudo, enriquecido', '168936': 'Harina de trigo blanca de todo uso, enriquecida, sin blanquear', '169230': 'Ajo, en crudo', '169640': 'Miel', '169655': 'Azúcar granulada', '169698': 'Almidón de maíz', '170000': 'Cebollas, en crudo', '170026': 'Papas, pulpa y piel, en crudo', '170108': 'Pimientos dulces rojos, en crudo', '170393': 'Zanahorias, en crudo', '170457': 'Tomates rojos maduros, en crudo, promedio anual', '171265': 'Leche entera, 3,25% de grasa láctea, con vitamina D añadida', '171287': 'Huevo entero, fresco, en crudo', '171320': 'Canela molida', '171413': 'Aceite de oliva para ensaladas o cocinar', '173410': 'Mantequilla con sal', '173430': 'Mantequilla sin sal', '173468': 'Sal de mesa', '173734': 'Porotos negros maduros, en crudo', '173944': 'Bananas, en crudo', '168369': 'Pieza tierna de paleta de cerdo sin hueso, carne y grasa separables, cruda', '168609': 'Bife de vacío vacuno, magro, sin grasa exterior, calidad Choice, crudo', '171077': 'Pechuga de pollo sin piel ni hueso, carne cruda', '171098': 'Pechuga de pavo entero, solo carne, cruda', '171134': 'Muslo inferior de pavo, carne y piel, crudo', '171955': 'Bacalao atlántico, crudo', '173686': 'Salmón atlántico salvaje, crudo', '175156': 'Atún listado fresco, crudo', '175167': 'Salmón atlántico de cultivo, crudo'}
PREFERRED_IDS = ('168369', '168609', '171077', '171098', '171134', '171955', '173686', '175156', '175167') + PREFERRED_IDS
LIMIT = 500

def read_table(archive, name):
    matches = [n for n in archive.namelist() if n.endswith("/" + name + ".csv")]
    if len(matches) != 1:
        raise ValueError("Missing or ambiguous USDA table: " + name)
    with archive.open(matches[0]) as stream:
        return list(csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig")))

def localized_name(description, terms):
    # Only translate fully reviewed comma-separated terms. Unknown segments are excluded.
    parts = [part.strip().lower() for part in description.split(",")]
    if not parts or any(part not in terms for part in parts):
        return None
    if parts[0] == "rice" and len(parts) > 1 and parts[1] == "brown":
        parts[1] = "integral"
        return ", ".join(["Arroz", "integral"] + [terms[p] for p in parts[2:]])
    if parts[0] in ("sugar", "sugars") and "brown" in parts:
        return None  # Brown sugar requires a separate reviewed translation.
    # Reorder common USDA inverted names into Spanish culinary names.
    if len(parts) > 1 and parts[0] in {"spices", "nuts", "seeds"}:
        label = [terms[parts[1]]] + [terms[p] for p in parts[2:]]
    elif len(parts) > 1 and parts[0] == "oil" and parts[1] in {"olive", "corn", "peanut", "soybean", "sunflower", "flaxseed"}:
        label = ["Aceite " + terms[parts[1]]] + [terms[p] for p in parts[2:]]
    else:
        first = {"corn": "Maíz", "sugars": "Azúcar", "cheese": "Queso", "peas and onions": "Arvejas y cebollas",
                 "peas and carrots": "Arvejas y zanahorias"}.get(parts[0], terms[parts[0]])
        label = [first] + [terms[p] for p in parts[1:]]
        if parts[0] == "cheese" and len(parts) > 1 and parts[1] == "cream":
            label = ["Queso crema"] + [terms[p] for p in parts[2:]]
    result = ", ".join(label)
    return result[:1].upper() + result[1:]

def build(archive_path):
    if hashlib.sha256(archive_path.read_bytes()).hexdigest() != SHA256:
        raise ValueError("USDA archive checksum mismatch")
    terms = json.loads(TERMS.read_text(encoding="utf-8"))
    with zipfile.ZipFile(archive_path) as archive:
        foods = {r["fdc_id"]: r for r in read_table(archive, "food")}
        portions = read_table(archive, "food_portion")
    by_food = {}
    for row in portions:
        measure = MEASURES.get(row["modifier"])
        size = None
        if not measure and row["modifier"] in COUNT_MEASURES:
            unit, size = COUNT_MEASURES[row["modifier"]]
            measure = (unit, None)
        if not measure or row["portion_description"] or row["measure_unit_id"] != "9999":
            continue
        try:
            from decimal import Decimal
            amount = Decimal(row["amount"])
            grams = Decimal(row["gram_weight"])
            if not amount.is_finite() or not grams.is_finite() or amount <= 0 or grams <= 0:
                continue
        except (ValueError, ArithmeticError):
            continue
        by_food.setdefault(row["fdc_id"], []).append({
            "id": row["id"], "amount": row["amount"], "unit": measure[0],
            "preparation": measure[1], "size": size, "grams": row["gram_weight"],
            "sourceDescription": row["modifier"],
        })
    groups = {category: [] for category in CATEGORIES}
    for food_id, food in foods.items():
        category = food["food_category_id"]
        if category not in groups or food_id not in by_food:
            continue
        name = NAME_OVERRIDES.get(food_id) or localized_name(food["description"], terms)
        if not name:
            continue
        # Prefer simpler, generic foods when selecting the first 500.
        parts = food["description"].split(",")
        groups[category].append({
            "fdcId": food_id, "nameEs": name, "sourceName": food["description"],
            "categoryId": category,
            "portions": sorted(by_food[food_id], key=lambda p: int(p["id"])),
        })
    # Alternate food families within each category before adding more variants.
    # A family is a selection aid, never an equivalence between foods.
    def family(item):
        parts = [p.strip().lower() for p in item["sourceName"].split(",")]
        generic = {"nuts", "seeds", "spices", "oil", "cheese", "beans", "fish", "sugars"}
        return ",".join(parts[:2]) if parts[0] in generic and len(parts) > 1 else parts[0]
    for category in CATEGORIES:
        families = {}
        for item in sorted(groups[category], key=lambda i: (len(i["sourceName"].split(",")), i["sourceName"], int(i["fdcId"]))):
            families.setdefault(family(item), []).append(item)
        ordered = []
        while any(families.values()):
            for key in sorted(families):
                if families[key]:
                    ordered.append(families[key].pop(0))
        groups[category] = ordered
    eligible = sum(len(group) for group in groups.values())
    selected = []
    seen = set()
    for food_id in PREFERRED_IDS:
        for category in CATEGORIES:
            match = next((item for item in groups[category] if item["fdcId"] == food_id), None)
            if match:
                groups[category].remove(match)
                if match["nameEs"].casefold() not in seen:
                    selected.append(match)
                    seen.add(match["nameEs"].casefold())
                break
    while len(selected) < LIMIT and any(groups.values()):
        for category in CATEGORIES:
            if not groups[category] or len(selected) >= LIMIT:
                continue
            item = groups[category].pop(0)
            if item["nameEs"].casefold() in seen:
                continue
            seen.add(item["nameEs"].casefold())
            selected.append(item)
    selected.sort(key=lambda item: int(item["fdcId"]))
    return {
        "schemaVersion": 1,
        "source": {
            "name": "USDA FoodData Central, SR Legacy",
            "release": "2018-04", "url": URL, "sha256": SHA256,
            "license": "CC0-1.0", "attribution": "U.S. Department of Agriculture, Agricultural Research Service, FoodData Central",
            "measureProfile": "US customary household measures",
        },
        "eligibleBeforeSelection": eligible,
        "foods": selected,
    }

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--download", action="store_true", help="Download the public USDA archive if absent")
    parser.add_argument("--check", action="store_true", help="Compare output without writing")
    args = parser.parse_args()
    if not args.archive.exists() and args.download:
        args.archive.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(URL, timeout=60) as response:
            args.archive.write_bytes(response.read())
    result = build(args.archive)
    rendered = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != rendered:
            raise SystemExit("Catalog differs from reproducible output")
    else:
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_text(rendered, encoding="utf-8")
    print("Selected:", len(result["foods"]), "Eligible:", result["eligibleBeforeSelection"])
    print("Portions:", sum(len(food["portions"]) for food in result["foods"]))

if __name__ == "__main__":
    main()
