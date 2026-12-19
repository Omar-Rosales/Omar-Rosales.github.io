"""Compares two folders of packed files by what is in them, not by how they were packed: same_numbers.py <folder> <folder>"""
import gzip, sys
from pathlib import Path
a, b = Path(sys.argv[1]), Path(sys.argv[2])
names = sorted({str(f.relative_to(a)) for f in a.rglob("*") if f.is_file()} | {str(f.relative_to(b)) for f in b.rglob("*") if f.is_file()})
read = lambda f: (gzip.decompress(f.read_bytes()) if f.suffix == ".gz" else f.read_bytes()) if f.exists() else None
other = [n for n in names if read(a / n) != read(b / n)]
print(len(names), "files,", len(other), "with other contents", other[:10])
