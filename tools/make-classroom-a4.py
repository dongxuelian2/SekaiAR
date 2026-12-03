"""Compose a one-page entry card from the original, unmodified MindAR image."""

import argparse
from pathlib import Path
from urllib.parse import urlsplit

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="Verified HTTPS entry URL")
    parser.add_argument("output", type=Path)
    parser.add_argument("--font", type=Path, required=True, help="Chinese-capable TrueType font or collection")
    parser.add_argument("--lan", action="store_true", help="Label as a LAN-only handout")
    parser.add_argument("--marker", type=Path, default=Path(
        "assets/local/nightcord/samsa/finishing-secondary/upload/nightcord-marker.jpg"
    ))
    options = parser.parse_args()
    address = urlsplit(options.url)
    if address.scheme != "https" or not address.hostname or address.username or address.password:
        parser.error("The entry must be a direct HTTPS URL without embedded credentials.")
    pdfmetrics.registerFont(TTFont("Classroom", str(options.font)))
    options.output.parent.mkdir(parents=True, exist_ok=True)
    page = canvas.Canvas(str(options.output), pagesize=A4)
    page.setTitle("SekaiAR - Samsa WebAR")
    page.setFillColor(HexColor("#21182e"))
    page.setFont("Helvetica-Bold", 11)
    page.drawString(15 * mm, 279 * mm, "SEKAIAR  /  NIGHTCORD AT 25:00")
    page.setFont("Classroom", 22)
    page.drawString(15 * mm, 265 * mm, "Samsa  五人舞台")
    page.setFont("Classroom", 11)
    page.drawString(15 * mm, 252 * mm, "微信扫码打开网页，点击进入演出")
    page.drawString(15 * mm, 243 * mm, "允许摄像头，对准下方方图，开场后自动播放")
    page.drawString(15 * mm, 234 * mm, "局域网版需连接同一 Wi-Fi 并信任证书" if options.lan else "单指环绕，双指缩放或平移，双击角色聚焦")
    page.setFont("Helvetica", 8)
    if pdfmetrics.stringWidth(options.url, "Helvetica", 8) < 130 * mm:
        page.drawString(15 * mm, 224 * mm, options.url)
    code = QrCodeWidget(options.url, barLevel="M", barBorder=4)
    x1, y1, x2, y2 = code.getBounds()
    size = 40 * mm
    drawing = Drawing(size, size, transform=[size / (x2 - x1), 0, 0, size / (y2 - y1), 0, 0])
    drawing.add(code)
    renderPDF.draw(drawing, page, 155 * mm, 231 * mm)
    page.drawImage(str(options.marker), 15 * mm, 33 * mm, 180 * mm, 180 * mm)
    page.setFont("Classroom", 10)
    page.drawString(15 * mm, 22 * mm, "A4 实际大小 100%  |  识别图边长 180 mm  |  将下箭头朝向观众")
    page.showPage()
    page.save()


if __name__ == "__main__":
    main()
