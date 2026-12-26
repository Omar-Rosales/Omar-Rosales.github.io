"""Looks at public data pages and files before a tool is built: what a page links to, and how a file begins.

    python explore.py URL [URL ...]

Nothing is saved. The answers are in the log of the job.
"""
import io
import re
import sys
import urllib.request
import zipfile

AGENT = "omar-rosales.github.io research tools (https://omar-rosales.github.io)"
FILES = re.compile(r'href="([^"]+\.(?:csv|xlsx?|zip|gz|txt|dbf|json|parquet|nc|pdf)(?:\?[^"]*)?)"', re.I)


def look(url, most=30_000_000):
    print(f"\n=== {url}")
    try:
        request = urllib.request.Request(url, headers={"User-Agent": AGENT})
        with urllib.request.urlopen(request, timeout=120) as answer:
            kind, size = answer.headers.get("Content-Type", ""), answer.headers.get("Content-Length")
            print(f"{answer.status} {kind} {size or 'no length given'} bytes, final address {answer.url}")
            if size and int(size) > most:
                body = answer.read(200_000)
                print("large file, first part only")
            else:
                body = answer.read(most)
    except Exception as problem:                                    # the log should say what the site answered
        print(f"could not be read: {type(problem).__name__} {problem}")
        return
    if body[:2] == b"PK":
        try:
            with zipfile.ZipFile(io.BytesIO(body)) as z:
                for item in z.infolist()[:40]:
                    print(f"   in the zip: {item.filename} {item.file_size:,} bytes")
                names = [n for n in z.namelist() if n.lower().endswith((".csv", ".txt"))]
                if names:
                    print("\n".join("   " + line[:400] for line in z.read(names[0])[:3000].decode("latin-1").splitlines()[:6]))
                if any(n.endswith(".xml") for n in z.namelist()) and "xl/workbook.xml" in z.namelist():
                    import openpyxl
                    book = openpyxl.load_workbook(io.BytesIO(body), read_only=True)
                    for sheet in book.worksheets[:6]:
                        print(f"   sheet {sheet.title}: {sheet.max_row} rows, {sheet.max_column} columns")
                        for row in itertools_first(sheet.iter_rows(values_only=True), 5):
                            print("      " + " | ".join(str(v)[:28] for v in row[:16]))
        except Exception as problem:
            print(f"   the zip could not be opened: {problem}")
    elif "html" in kind:
        text = body.decode("utf-8", "replace")
        title = re.search(r"<title>(.*?)</title>", text, re.S)
        print("title:", title[1].strip()[:120] if title else "none")
        links = sorted(set(FILES.findall(text)))
        print(f"{len(links)} links to files")
        for link in links[:80]:
            print("   " + link[:260])
    else:
        print("\n".join("   " + line[:400] for line in body[:4000].decode("latin-1").splitlines()[:8]))


def itertools_first(rows, n):
    for i, row in enumerate(rows):
        if i >= n:
            return
        yield row


if __name__ == "__main__":
    for address in sys.argv[1:]:
        look(address)
