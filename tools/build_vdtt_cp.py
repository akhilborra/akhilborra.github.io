"""Build assets/data/vdtt-cp.json for the interactive C_P plot on projects/pressurized-tunnel.html.

Source: ~/Documents/MoWeTo/Nov 2025 Campaign/processed/mowito_cp_combined.csv
(Nov 2025 campaign + Fabian 2024, one row per operating point).
Nov 2025 keeps only down-sweeps (the README's main results; up-sweeps show hysteresis).
"""
import csv, json, os

SRC = os.path.expanduser("~/Documents/MoWeTo/Nov 2025 Campaign/processed/mowito_cp_combined.csv")
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "data", "vdtt-cp.json")

DS = {"Nov2025": 0, "Fabian2024": 1}
GAS = {"SF6": 0, "air": 1}

rows = []
for r in csv.DictReader(open(SRC)):
    if r["dataset"] == "Nov2025" and r["pitch_method"] != "sweep_down":
        continue
    rows.append([
        DS[r["dataset"]], GAS[r["gas"]], float(r["pressure_bar"]),
        round(float(r["U_mps"]), 3), round(float(r["TSR"]), 2),
        round(float(r["Cp_max"]), 4), round(float(r["optimal_pitch_deg"]), 2),
        round(float(r["Re_D"])), round(float(r["Re_c"])),
    ])

out = {
    "fields": ["dataset", "gas", "p_bar", "U", "TSR", "Cp", "pitch", "Re_D", "Re_c"],
    "datasets": ["Nov 2025", "Fabian 2024"],
    "gases": ["SF6", "air"],
    "rows": rows,
}
with open(OUT, "w") as f:
    json.dump(out, f, separators=(",", ":"))
print(len(rows), "points ->", os.path.relpath(OUT), os.path.getsize(OUT), "bytes")
