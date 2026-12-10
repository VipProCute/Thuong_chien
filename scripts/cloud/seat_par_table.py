# Merge seat-par run logs (summary rows "seat | occupancy | n | mean | ...") into betaSeatPar rows, averaging every log given.
#   python scripts/cloud/seat_par_table.py <run.log>... > rows.txt   (stderr: coverage and nonpositive cells)
# Kaggle lines carry an "HH:MM:SS " prefix, Actions lines do not. Each log's summary mean is one sample per cell (one seed).
import re, sys
samples = {}
for path in sys.argv[1:]:
    for line in open(path, encoding='utf-8', errors='replace'):
        m = re.match(r'^(?:\S+ )?(\w+-C\d+) \| ([123]) \| (\d+) \| (-?[\d.]+) \|', line.strip())
        if m: samples.setdefault((m.group(1), int(m.group(2))), {})[path] = float(m.group(4))
seats = sorted({s for s, _ in samples})
missing = [(s, o) for s in seats for o in (1, 2, 3) if (s, o) not in samples]
counts = sorted({len(v) for v in samples.values()})
print(f'// {len(seats)} seats, {len(samples)} cells, samples per cell {counts}, missing {missing}', file=sys.stderr)
means = {k: sum(v.values()) / len(v) for k, v in samples.items()}
print(f'// nonpositive {[(k, round(v)) for k, v in means.items() if v <= 0]}', file=sys.stderr)
for (s, o), v in sorted(means.items()):
    r, c = s.rsplit('-', 1)
    print(f"  {{ regionId: '{r}', categoryId: '{c}', occupancy: {o}, profitVnd: {round(v)} }},")
