"""Рисует превью файлов Excel по их настоящему содержимому (PIL + openpyxl).

Библиотеки для рендеринга XLSX в картинку в окружении нет, поэтому таблица
рисуется напрямую по значениям из файла: колонки, заголовки и числа берутся
из самого XLSX, а не придумываются.
"""

from pathlib import Path

from openpyxl import load_workbook
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\Admin\Desktop\Учеба Ю. Кейлер\!!!вуз\терещенко\cafe-platform")
FILES = ROOT / "frontend" / "screenshots" / "rgr" / "files"
OUT = ROOT / "frontend" / "screenshots" / "rgr"

FONT_REGULAR = r"C:\Windows\Fonts\arial.ttf"
FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"

HEADER_BG = (32, 96, 168)
HEADER_FG = (255, 255, 255)
GRID = (200, 205, 212)
ROW_ALT = (246, 248, 251)
BORDER = (150, 156, 165)
TEXT = (30, 34, 40)


def text_width(draw, text, font):
    box = draw.textbbox((0, 0), str(text), font=font)
    return box[2] - box[0]


def render_sheet(xlsx_path, sheet_name, out_name, max_rows=18, title=None):
    wb = load_workbook(xlsx_path, data_only=True)
    ws = wb[sheet_name] if sheet_name else wb[wb.sheetnames[0]]

    rows = []
    for row in ws.iter_rows(values_only=True):
        if all(value is None for value in row):
            continue
        rows.append(["" if value is None else str(value) for value in row])
        if len(rows) >= max_rows + 1:
            break

    if not rows:
        print(f"  {xlsx_path.name}: пусто")
        return

    font = ImageFont.truetype(FONT_REGULAR, 15)
    bold = ImageFont.truetype(FONT_BOLD, 15)
    title_font = ImageFont.truetype(FONT_BOLD, 19)

    cols = max(len(r) for r in rows)
    padding_x, padding_y = 14, 11

    scratch = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    widths = []
    for c in range(cols):
        w = max(
            [text_width(scratch, rows[r][c], bold if r == 0 else font)
             for r in range(len(rows)) if c < len(rows[r])] or [40]
        )
        widths.append(min(max(w + padding_x * 2, 90), 330))

    row_h = 34
    title_h = 58 if title else 20
    total_w = sum(widths) + 2
    total_h = title_h + row_h * len(rows) + 12

    img = Image.new("RGB", (total_w, total_h), (255, 255, 255))
    draw = ImageDraw.Draw(img)

    if title:
        draw.text((14, 16), title, font=title_font, fill=(36, 28, 22))

    x0, y0 = 1, title_h
    for r, row in enumerate(rows):
        y = y0 + r * row_h
        x = x0
        for c in range(cols):
            cell_w = widths[c]
            value = row[c] if c < len(row) else ""
            if r == 0:
                draw.rectangle([x, y, x + cell_w, y + row_h], fill=HEADER_BG)
                fill = HEADER_FG
                fnt = bold
            else:
                if r % 2 == 0:
                    draw.rectangle([x, y, x + cell_w, y + row_h], fill=ROW_ALT)
                fill = TEXT
                fnt = font
            draw.rectangle([x, y, x + cell_w, y + row_h], outline=GRID)
            # Числа прижимаем вправо, текст влево — как в Excel
            is_number = value.replace(" ", "").replace(",", "").replace(".", "").replace("%", "").replace("₽", "").isdigit()
            if is_number and r > 0:
                tw = text_width(draw, value, fnt)
                draw.text((x + cell_w - tw - 10, y + padding_y), value, font=fnt, fill=fill)
            else:
                draw.text((x + 10, y + padding_y), value, font=fnt, fill=fill)
            x += cell_w
        draw.line([x0, y + row_h, x0 + sum(widths), y + row_h], fill=BORDER)

    draw.rectangle([x0, y0, x0 + sum(widths), y0 + row_h * len(rows)], outline=BORDER)

    out_path = OUT / out_name
    img.save(out_path)
    print(f"  {out_name}: {img.size[0]}x{img.size[1]}, {out_path.stat().st_size} байт")
    return out_path


print("Рисую превью Excel:")
wb = load_workbook(FILES / "stats.xlsx", data_only=True)
print("  листы в stats.xlsx:", wb.sheetnames)
render_sheet(FILES / "stats.xlsx", wb.sheetnames[0], "выгрузка-excel-сводка.png",
             max_rows=8, title="stats.xlsx — лист «" + wb.sheetnames[0] + "»")

if len(wb.sheetnames) > 1:
    render_sheet(FILES / "stats.xlsx", wb.sheetnames[1], "выгрузка-excel-выручка.png",
                 max_rows=14, title="stats.xlsx — лист «" + wb.sheetnames[1] + "»")

wb2 = load_workbook(FILES / "orders.xlsx", data_only=True)
print("  листы в orders.xlsx:", wb2.sheetnames)
render_sheet(FILES / "orders.xlsx", wb2.sheetnames[0], "выгрузка-excel-заказы.png",
             max_rows=14, title="orders.xlsx — лист «" + wb2.sheetnames[0] + "»")

print("\nГотово")
