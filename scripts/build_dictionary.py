"""Run python3 scripts/build_dictionary.py /path/to/ecdict.csv to rebuild the glosses.
Source and MIT license in public/ECDICT-LICENSE.txt.
"""

from pathlib import Path
import csv
import json
import re
import string
import sys

dest = Path(__file__).resolve().parents[1] / "public" / "dictionary"
dest.mkdir(parents=True, exist_ok=True)
entries, variants = {}, {}
with open(sys.argv[1], encoding="utf-8") as f:
    for r in csv.DictReader(f):
        w = r["word"]
        if not re.fullmatch("[a-z]+(?:'[a-z]+)?", w) or not (
            r["tag"]
            or r["definition"]
            or r["exchange"]
            or r["bnc"] != "0"
            or r["frq"] != "0"
        ):
            continue
        senses = []
        for line in r["translation"].split("\\n"):
            if line.startswith("[网络]") and senses:
                break
            line = re.sub(r"^(?:[a-z.]+\.\s*|\[.*?\]\s*)+", "", line.strip())
            line = re.sub(r"\([^)]*\)|（[^）]*）", "", line)
            for t in re.split("[;；，,、]", line):
                s = t.strip()
                if 0 < len(s) <= 18 and re.search("[一-龥]", s) and s not in senses:
                    senses.append(s)
            if len(senses) >= 2:
                break
        if not senses:
            continue
        entries[w] = "；".join(senses[:2])
        for k, v in re.findall(r"([pdi3str]):([a-z]+)(?:/|$)", r["exchange"]):
            variants.setdefault(v, w)
for v, w in variants.items():
    if v not in entries or re.search("过去式|复数|分词|第三人称|过去时", entries[v]):
        entries[v] = entries[w]
for c in string.ascii_lowercase:
    with open(dest / (c + ".json"), "w", encoding="utf-8") as f:
        json.dump(
            {w: t for w, t in entries.items() if w.startswith(c)},
            f,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=True,
        )
print(len(entries), "entries")
