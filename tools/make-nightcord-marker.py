"""Make the square Kivicube recognition image and a matching A4 print sheet."""

import argparse
import math
from pathlib import Path
import random

from PIL import Image, ImageCms, ImageDraw, ImageFont


SIZE = 2160
INK = "#15122b"
WHITE = "#eee7fc"
PINK = "#f299bc"
PALE = "#c2b3eb"
NAMES = "奏　　まふゆ　　絵名　　瑞希　　ミク"


def draw_marker(display_font, mono_font, jp_font):
    image = Image.new("RGB", (SIZE, SIZE), INK)
    draw = ImageDraw.Draw(image)
    rng = random.Random(2500)

    def font(name, size):
        return ImageFont.truetype(str(name), size)

    draw.polygon([(0, 0), (1530, 0), (860, 910), (0, 1240)], fill="#382a59")
    draw.polygon([(0, 1350), (900, 1060), (2160, 1480), (2160, 2160), (0, 2160)], fill="#2c2348")
    draw.polygon([(2160, 0), (2160, 1160), (1670, 1000), (1230, 1110), (1660, 520)], fill="#544169")
    draw.polygon([(0, 1690), (457, 1330), (742, 1440), (466, 1925), (0, 2120)], fill="#5a395c")
    draw.polygon([(2160, 1340), (1930, 1250), (1620, 1770), (2160, 1665)], fill="#71526f")
    draw.polygon([(0, 0), (600, 0), (328, 113), (0, 172)], fill="#7b5a83")
    for _ in range(480):
        x, y = rng.randrange(36, SIZE - 42), rng.randrange(37, SIZE - 42)
        length = rng.choice((4, 7, 9, 13, 23))
        color = rng.choice(("#8b77aa", "#77638d", "#493d69", "#c19ab4", "#aaaae2"))
        if rng.random() < .20:
            draw.polygon([(x, y), (x + length, y + 6), (x - 5, y + length)], fill=color)
        else:
            draw.line((x, y, x + length, y), fill=color, width=rng.choice((2, 3, 4)))

    # Each corner has its own silhouette, and diagonals spread corners across the target.
    draw.line([(80, 440), (80, 78), (389, 78)], fill=PALE, width=10)
    draw.line([(2080, 141), (2080, 552), (1985, 601)], fill=PINK, width=9)
    draw.line([(143, 1697), (81, 1776), (81, 2078), (566, 2078)], fill=PINK, width=8)
    draw.line([(1710, 2056), (2077, 2056), (2077, 1752)], fill=PALE, width=9)
    draw.polygon([(1614, 134), (1963, 134), (2040, 210), (2040, 420), (1944, 466), (1588, 395)],
                 fill="#211b35", outline=PALE, width=5)
    draw.polygon([(1680, 327), (1738, 207), (1789, 293), (1844, 172), (1922, 327), (1984, 270),
                  (1961, 373), (1719, 389)], fill="#9977b5", outline=WHITE, width=7)
    draw.line([(1699, 346), (1771, 313), (1830, 353), (1888, 297), (1956, 316)], fill=PINK, width=13)
    draw.text((148, 186), "25:00", font=font(display_font, 392), fill=WHITE, stroke_width=1)
    draw.text((170, 684), "N I G H T C O R D", font=font(mono_font, 84), fill=PALE)
    draw.text((183, 863), "ザムザ", font=font(jp_font, 253), fill=WHITE, stroke_width=2)
    draw.text((199, 1223), "S A M S A", font=font(mono_font, 62), fill=PINK)

    # An offset record sleeve and hand-drawn signal trace provide different large features.
    deck = [(1193, 760), (1907, 654), (2011, 1418), (1296, 1564)]
    draw.polygon(deck, fill="#211a35", outline=PALE, width=7)
    center = (1595, 1096)
    for radius, shade, width in ((275, "#c2acd9", 7), (245, "#826da4", 3), (206, "#9a80ba", 4),
                                 (165, "#674d84", 3), (106, "#c2acd9", 7), (69, "#f299bc", 10)):
        x, y = center
        draw.arc((x-radius, y-radius, x+radius, y+radius), 23, 344, fill=shade, width=width)
    trace = [(1319, 1096), (1415, 1096), (1441, 1022), (1498, 1248), (1531, 1045),
             (1578, 1141), (1643, 948), (1686, 1167), (1736, 1068), (1854, 1068)]
    draw.line(trace, fill=PINK, width=15, joint="curve")
    for x, y in (trace[2], trace[6], trace[-1]):
        draw.rectangle((x-12, y-12, x+12, y+12), fill=WHITE)
    x, y = center
    for i in range(12):
        a = math.tau * i / 12
        px, py = x + 300*math.cos(a), y + 300*math.sin(a)
        draw.line((px, py, px + 17*math.cos(a), py + 17*math.sin(a)), fill=PALE, width=5)

    draw.line([(190, 1600), (567, 1600), (714, 1480), (1082, 1480)], fill=PALE, width=6)
    draw.line([(168, 1700), (760, 1700), (875, 1616), (1090, 1616)], fill=PINK, width=9)
    draw.line([(1109, 1793), (1941, 1793), (2015, 1719)], fill=PALE, width=7)
    for x, color in ((207,"#e3b1a4"),(290,"#a68ae1"),(373,"#b5d0f0"),(456,"#f6aec8"),(539,"#a8ccce")):
        draw.polygon([(x, 1770), (x+57, 1770), (x+34, 1831), (x-22, 1831)], fill=color)
    for x, y, dx, dy in ((226, 560, 1, 1), (1934, 560, -1, 1),
                         (226, 1692, 1, -1), (1934, 1692, -1, -1)):
        draw.line([(x, y + 33*dy), (x, y), (x + 33*dx, y)], fill=WHITE, width=7)
    draw.text((125, 1900), "STAGE FRONT", font=font(mono_font, 68), fill=WHITE)
    draw.text((2028, 1890), "AR LIVE", anchor="ra", font=font(mono_font, 81), fill=WHITE)
    draw.polygon([(926, 1910), (982, 1910), (982, 1954), (1021, 1954), (956, 2007),
                  (891, 1954), (926, 1954)], fill=PINK)
    return image


def print_sheet(marker, output, display_font, mono_font, jp_font):
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.units import mm
        from reportlab.lib.utils import ImageReader
        from reportlab.pdfgen.canvas import Canvas
    except ImportError:
        # Pillow creates the same single-page layout when ReportLab is unavailable.
        dpi = 300
        px_per_mm = dpi / 25.4
        doc = Image.new("RGB", (round(210*px_per_mm), round(297*px_per_mm)), "#f6f2fa")
        draw = ImageDraw.Draw(doc)
        place = lambda x, y: (round(x*px_per_mm), round(y*px_per_mm))
        width = round(180*px_per_mm)
        doc.paste(marker.resize((width, width), Image.Resampling.LANCZOS), place(15, 55))
        for x, y, value, source, size, color in sheet_labels(display_font, mono_font, jp_font):
            draw.text(place(x, y), value, font=ImageFont.truetype(str(source), round(size*dpi/72)),
                      fill=color, anchor="lt")
        doc.save(output, "PDF", resolution=dpi, title="Samsa - Nightcord at 25:00")
        return

    sheet = Image.new("RGB", (2100, 2970), "#f6f2fa")
    draw = ImageDraw.Draw(sheet)
    for x, y, value, source, size, color in sheet_labels(display_font, mono_font, jp_font):
        draw.text((int(x*10), int(y*10)), value, font=ImageFont.truetype(str(source), round(size*3.5278)),
                  fill=color, anchor="lt")
    pdf = Canvas(str(output), pagesize=A4)
    pdf.setTitle("Samsa - Nightcord at 25:00")
    pdf.drawImage(ImageReader(sheet), 0, 0, *A4)
    pdf.drawImage(ImageReader(marker), 15*mm, 62*mm, 180*mm, 180*mm)
    pdf.showPage()
    pdf.save()


def sheet_labels(display_font, mono_font, jp_font):
    return (
        (15, 22, "NIGHTCORD AT 25:00", display_font, 31, INK),
        (15, 40, "S A M S A   /   A U G M E N T E D   S T A G E", mono_font, 11, "#5b4875"),
        (15, 246, NAMES, jp_font, 15, INK),
        (15, 260, "180 × 180 MM   /   PRINT AT 100%   /   STAGE FRONT BELOW", mono_font, 10, "#5b4875"),
        (15, 275, "微信 AR扫呀扫  ·  进入场景后对准方图", jp_font, 12, INK),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--display-font", required=True, type=Path)
    parser.add_argument("--mono-font", required=True, type=Path)
    parser.add_argument("--jp-font", required=True, type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    image = draw_marker(args.display_font, args.mono_font, args.jp_font)
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    image.resize((1200, 1200), Image.Resampling.LANCZOS).save(
        args.output / "nightcord-marker.jpg", quality=94, subsampling=0, icc_profile=profile,
    )
    print_sheet(image, args.output / "nightcord-stage-a4.pdf",
                args.display_font, args.mono_font, args.jp_font)


if __name__ == "__main__":
    main()
