"""Pretendard 부분 글꼴을 다시 만든다: 한글 상용 2,350자(KS X 1001) + 앱·개인정보 문구에 쓰인 모든 글자 + 기본 라틴·문장부호.
앱 문구에 새 글자를 넣으면 이 스크립트를 다시 돌린다. tests/font-coverage.py가 빠진 글자를 잡는다.
실행: python tools/subset-font.py   (fonttools 필요: pip install fonttools)"""
import pathlib
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = pathlib.Path(__file__).resolve().parent.parent
ks = [c for c in range(0xAC00, 0xD7A4) if len(chr(c).encode("euc_kr")) == 2]
text = "".join((root / f).read_text(encoding="utf-8") for f in ("index.html", "privacy.html"))
cps = set(ks) | {ord(ch) for ch in text if ord(ch) >= 0x20}
for a, b in [(0x20, 0x7F), (0xA0, 0x100), (0x2000, 0x2070), (0x2190, 0x21FF), (0x3000, 0x3040), (0x3131, 0x318F), (0xFF01, 0xFF5F)]:
    cps |= set(range(a, b))
cps |= {0x2713, 0x2714, 0x2715, 0x25A0, 0x25A1, 0x2026, 0x2122}
options = subset.Options()
options.layout_features = ["*"]
subsetter = subset.Subsetter(options=options)
subsetter.populate(unicodes=cps)
font = TTFont(root / "fonts/src/PretendardVariable.woff2", recalcTimestamp=False)
subsetter.subset(font)
instantiateVariableFont(font, {"wght": (400, 930)}, inplace=True)
output = root / "fonts/PretendardSubset.woff2"
font.save(output)
print(output.name, output.stat().st_size, "bytes")
