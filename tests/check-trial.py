"""Compare the synthetic 试卷打印助手 exports and Chromium print PDFs in PDFium."""
import os
from pathlib import Path

import pypdfium2 as pdfium
from PIL import Image, ImageChops, ImageOps

root = Path(os.getenv("EXAM_PRINT_REPORT", "tmp/pdfs"))


def render(name, count):
    with pdfium.PdfDocument(root / (name + ".pdf")) as doc:
        assert len(doc) == count, name
        images = []
        for i in range(count):
            page = doc[i]
            w, h = page.get_size()
            assert abs(w * 25.4 / 72 - 210) < 0.6, (name, i, w)
            assert abs(h * 25.4 / 72 - 297) < 0.6, (name, i, h)
            bitmap = page.render(scale=1.25)
            gray = bitmap.to_pil().convert("L")
            # Disregard paper white rounding. Only use this threshold on these black-on-white fixtures.
            ink = ImageOps.invert(gray).point(lambda n: 0 if n <= 2 else n)
            images.append(ink.resize((120, 168), Image.Resampling.BOX))
            bitmap.close()
            page.close()
        return images


def mass(image):
    return sum(level * pixels for level, pixels in enumerate(image.histogram()))


def compare(actual, expected, label):
    if expected.getbbox() is None:
        assert actual.getbbox() is None, label
        return
    delta = mass(ImageChops.difference(actual, expected)) / mass(expected)
    assert delta < 0.38, (label, delta)


def verify():
    a, b = render("A", 3), render("B", 3)
    retry = render("retry", 3)
    for i, original in enumerate(a, 1):
        expected_side = original.transpose(Image.Transpose.ROTATE_180) if i == 2 else original
        compare(retry[i-1], expected_side, ("retry after cancellation", i))
    empty = Image.new("L", a[0].size)
    expected = [*a, empty, *b, empty]
    normal = render("trial", 8)
    printed = render("trial-print", 8)
    corrected = render("trial-corrected", 8)
    corrected_print = render("trial-corrected-print", 8)
    for i, page in enumerate(expected, 1):
        compare(normal[i-1], page, ("normal", i))
        compare(printed[i-1], page, ("printed", i))
        if i in (4, 8):
            x, y, right, bottom = corrected[i-1].getbbox()
            assert 47 < x < right < 73 and 78 < y < bottom < 90
            assert mass(corrected[i-1]) > 1000
        else:
            target = page if i % 2 else page.transpose(Image.Transpose.ROTATE_180)
            compare(corrected[i-1], target, ("corrected", i))
        compare(corrected_print[i-1], corrected[i-1], ("corrected print", i))
    compare(corrected[3], corrected[7], "repeated label")
    for name in ("marked", "gray-marks"):
        pages = render(name, 8)
        for i in (4, 8):
            compare(pages[i-1], corrected[i-1], (name, i))
    own = render("own-blank", 6)
    compare(own[0], empty, "original blank")
    compare(own[1], corrected[3].transpose(Image.Transpose.ROTATE_180), "unrotated label")
    print("PASS: independent PDFium comparison of A4 pages, order, orientation and padding")


if __name__ == "__main__":
    verify()
