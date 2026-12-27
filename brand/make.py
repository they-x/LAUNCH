"""Logo de LAUNCH : symbole (une fusée en trame de points, flamme rouge) et logotype en capitales larges.

Même grammaire que la flamme de DISTRACT, les anneaux de CONNECT. et la page d'ORGANIZE. : des points ronds sur une
grille de 9 × 9, quelques-uns en rouge #E52222. Produit brand/*.svg et les images de frontend/public.
  uv run --with pillow --with resvg-py brand/make.py
"""
import os
from io import BytesIO

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, '..', 'frontend', 'public')
RED = '#E52222'
WHITE = '#FFFFFF'
STEP = 52
DOT = 17
# Rangées de la fusée ; « # » blanc, « r » rouge (la flamme)
ROCKET = [
    '....#....',
    '...###...',
    '...#.#...',
    '...###...',
    '..#####..',
    '.#######.',
    '.#.rrr.#.',
    '...rrr...',
    '....r....',
]


def symbol_svg(bg=None, pad=0, size=512):
    k = (size - 2 * pad) / size
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}">']
    if bg:
        out.append(f'<rect width="{size}" height="{size}" rx="{size * 0.22:.1f}" fill="{bg}"/>')
    for row, line in enumerate(ROCKET):
        for column, mark in enumerate(line):
            if mark != '.':
                x, y = (pad + (256 + (n - 4) * STEP) * k for n in (column, row))
                out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{DOT * k:.2f}" fill="{RED if mark == "r" else WHITE}"/>')
    return '\n'.join(out + ['</svg>'])


# A, N et C : tracés du logotype de la suite (Horizon). L, U et H : mêmes graisses (fût 40,268, traverse 23,7), même hauteur.
GLYPHS = [
    (0, 'M0 1.94H40.268V74.181H108V97.926H0Z'),
    (100, 'M160.201 97.926H119.398L110.368 82.207H49.833L40.803 97.926H0L61.405 2.007H98.796L160.201 97.926ZM96.789 58.462L80.134 29.365 63.411 58.462Z'),
    (276, 'M0 1.94H40.268V54C40.268 67.5 47.5 74.247 65 74.247 82.5 74.247 89.732 67.5 89.732 54V1.94H130V54C130 85 108 100 65 100 22 100 0 85 0 54Z'),
    (428, 'M142.408 97.926H94.515L40.268 32.977V97.926H0V1.94H47.893L102.14 66.555V1.94H142.408Z'),
    (582, 'M67.224 100C43.501 100 26.042 95.117 14.849 85.351 4.95 76.745 0 64.972 0 50.033 0 35.095 4.95 23.3 14.849 14.649 26.042 4.928 43.501 0.067 67.224 0.067 81.137 0.067 92.642 1.661 101.739 4.849 110.836 8.038 117.904 12.397 122.943 17.926 127.982 23.456 131.327 29.788 132.977 36.923H90.635C86.399 29.476 78.595 25.753 67.224 25.753 57.503 25.753 50.346 28.562 45.753 34.181 42.096 38.64 40.268 43.924 40.268 50.033 40.268 56.143 42.096 61.427 45.753 65.886 50.346 71.505 57.503 74.314 67.224 74.314 78.595 74.314 86.399 70.569 90.635 63.077H132.977C131.327 70.256 127.982 76.611 122.943 82.14 117.904 87.67 110.836 92.029 101.739 95.217 92.642 98.406 81.137 100 67.224 100Z'),
    (729, 'M0 1.94H40.268V37.5H89.732V1.94H130V97.926H89.732V61.245H40.268V97.926H0Z'),
]


def wordmark_svg(color=WHITE):
    letters = ''.join(f'<path transform="translate({x} 0)" fill-rule="evenodd" d="{d}"/>' for x, d in GLYPHS)
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="859" height="100" viewBox="0 0 859 100"><g fill="{color}">{letters}</g></svg>\n'


def main():
    os.makedirs(PUBLIC, exist_ok=True)
    for path, text in {
        os.path.join(HERE, 'symbol.svg'): symbol_svg(),
        os.path.join(HERE, 'wordmark.svg'): wordmark_svg(),
        os.path.join(HERE, 'wordmark-dark.svg'): wordmark_svg('#0A0A0A'),
        os.path.join(PUBLIC, 'symbol.svg'): symbol_svg(),
        os.path.join(PUBLIC, 'wordmark.svg'): wordmark_svg(),
        os.path.join(PUBLIC, 'favicon.svg'): symbol_svg('#0A0A0A', 40),
    }.items():
        with open(path, 'w', encoding='utf-8') as out:
            out.write(text)
    from PIL import Image
    from resvg_py import svg_to_bytes
    icon = Image.open(BytesIO(bytes(svg_to_bytes(svg_string=symbol_svg('#0A0A0A', 40), width=180)))).convert('RGBA')
    flat = Image.new('RGB', icon.size, '#0A0A0A')
    flat.paste(icon, (0, 0), icon)
    flat.save(os.path.join(PUBLIC, 'apple-touch-icon.png'))


if __name__ == '__main__':
    main()
