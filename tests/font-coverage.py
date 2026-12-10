"""앱 문구(index.html·privacy.html)의 한글과 기호가 모두 부분 글꼴에 들어 있는지 확인한다. 빠지면 그 글자만 시스템 글꼴로 보인다.
실행: python tests/font-coverage.py   (실패하면 python tools/subset-font.py)"""
import pathlib, sys
from fontTools.ttLib import TTFont
root = pathlib.Path(__file__).resolve().parent.parent
cmap = TTFont(root / "fonts/PretendardSubset.woff2").getBestCmap()
text = "".join((root / f).read_text(encoding="utf-8") for f in ("index.html", "privacy.html"))
need = {ch for ch in text if ord(ch) >= 0x80 and not (0x1F000 <= ord(ch) or 0xFE00 <= ord(ch) <= 0xFE0F or 0x2600 <= ord(ch) <= 0x27BF and ord(ch) not in (0x2713, 0x2714, 0x2715))}
miss = sorted(ch for ch in need if ord(ch) not in cmap)
print("missing:", "".join(miss) or "none")
sys.exit(1 if miss else 0)
