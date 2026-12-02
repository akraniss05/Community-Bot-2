from pathlib import Path
from xml.etree import ElementTree
import cairosvg
root=Path(__file__).resolve().parents[1]
for svg in sorted((root/'public'/'panels').glob('*.svg')):
    ElementTree.parse(svg)
    cairosvg.svg2png(url=str(svg),write_to=str(svg.with_suffix('.png')),output_width=1400,output_height=320)
    print('Rendered',svg.stem)
