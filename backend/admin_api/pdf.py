"""Печатные формы в PDF (Р4).

PDF собирается на сервере и без сторонних библиотек: единственное, что нужно
для кириллицы, — встроить в файл TrueType-шрифт. Шрифт уже лежит в проекте
(`menu/assets/`) и используется для подписей на фотографиях блюд, поэтому новых
зависимостей не появляется.

Файл строится по спецификации PDF 1.4:

* шрифт составной (Type0 + CIDFontType2, кодировка Identity-H) и встроен
  целиком, поэтому русский текст остаётся текстом — его можно выделить,
  скопировать и найти поиском;
* вместе со шрифтом пишется таблица `/ToUnicode`, иначе просмотрщик не знает,
  какому символу соответствует глиф;
* таблицы переносятся на следующую страницу с повтором строки заголовков,
  внизу каждой страницы — её номер.
"""

import struct
import zlib
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from django.conf import settings

# --- шрифты ---------------------------------------------------------------

FONT_DIR = Path(settings.BASE_DIR) / "menu" / "assets"

REGULAR_FONT_CANDIDATES = (
    FONT_DIR / "DejaVuSans.ttf",
    FONT_DIR / "DejaVuSans-Bold.ttf",
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
    Path("C:/Windows/Fonts/arial.ttf"),
)

BOLD_FONT_CANDIDATES = (
    FONT_DIR / "DejaVuSans-Bold.ttf",
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
    Path("C:/Windows/Fonts/arialbd.ttf"),
)

PDF_MIME = "application/pdf"

# --- геометрия страницы (A4) ----------------------------------------------

A4_WIDTH = 595.28
A4_HEIGHT = 841.89
MARGIN = 42.0
CELL_PADDING_X = 5.0
CELL_PADDING_Y = 4.0
LINE_SPACING = 1.45
GRID_GRAY = 0.82
MUTED_GRAY = 0.42


def find_font(candidates) -> Path | None:
    """Первый существующий файл шрифта из списка кандидатов."""
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


# --- разбор TrueType ------------------------------------------------------


def _u16(data: bytes, offset: int) -> int:
    return struct.unpack_from(">H", data, offset)[0]


def _i16(data: bytes, offset: int) -> int:
    return struct.unpack_from(">h", data, offset)[0]


def _u32(data: bytes, offset: int) -> int:
    return struct.unpack_from(">I", data, offset)[0]


def _table_offsets(data: bytes) -> dict[str, tuple[int, int]]:
    """Смещения таблиц шрифта: тег → (смещение, длина)."""
    tables = {}
    for index in range(_u16(data, 4)):
        entry = 12 + index * 16
        tag = data[entry : entry + 4].decode("latin-1")
        tables[tag] = (_u32(data, entry + 8), _u32(data, entry + 12))
    return tables


def _pick_cmap(data: bytes, cmap_offset: int) -> int:
    """Смещение подтаблицы cmap формата 4 (кириллица живёт в BMP).

    Сначала ищем Unicode BMP от Microsoft (3,1), затем любую от Apple (0,x):
    шрифты Windows и Linux раскладывают таблицы по-разному.
    """
    fallback = None
    for index in range(_u16(data, cmap_offset + 2)):
        record = cmap_offset + 4 + index * 8
        platform = _u16(data, record)
        encoding = _u16(data, record + 2)
        offset = cmap_offset + _u32(data, record + 4)
        if _u16(data, offset) != 4:
            continue
        if platform == 3 and encoding == 1:
            return offset
        if platform == 0 and fallback is None:
            fallback = offset
    if fallback is None:
        raise ValueError("В шрифте нет таблицы cmap формата 4 — кириллица не поддерживается")
    return fallback


def _glyph_id(data: bytes, cmap_offset: int, codepoint: int) -> int:
    """Номер глифа для кода символа (0 — глифа в шрифте нет)."""
    if codepoint > 0xFFFF:
        return 0
    segments = _u16(data, cmap_offset + 6) // 2
    ends = cmap_offset + 14
    starts = ends + segments * 2 + 2
    deltas = starts + segments * 2
    ranges = deltas + segments * 2

    # Двоичный поиск сегмента: в cmap их сотни, перебор был бы заметен
    low, high = 0, segments - 1
    while low < high:
        middle = (low + high) // 2
        if _u16(data, ends + middle * 2) < codepoint:
            low = middle + 1
        else:
            high = middle
    if _u16(data, ends + low * 2) < codepoint:
        return 0

    start = _u16(data, starts + low * 2)
    if codepoint < start:
        return 0

    delta = _i16(data, deltas + low * 2)
    range_offset = _u16(data, ranges + low * 2)
    if range_offset == 0:
        return (codepoint + delta) & 0xFFFF

    position = ranges + low * 2 + range_offset + (codepoint - start) * 2
    glyph = _u16(data, position)
    return 0 if glyph == 0 else (glyph + delta) & 0xFFFF


class EmbeddedFont:
    """TrueType-шрифт, встроенный в PDF, с кодировкой Identity-H."""

    def __init__(self, path: Path, resource_name: str):
        self.path = path
        self.resource_name = resource_name
        self.data = path.read_bytes()
        self.base_name = path.stem.replace(" ", "")

        tables = _table_offsets(self.data)
        head = tables["head"][0]
        hhea = tables["hhea"][0]
        self.units_per_em = _u16(self.data, head + 18)
        self.bbox = struct.unpack_from(">hhhh", self.data, head + 36)
        self.ascent = _i16(self.data, hhea + 4)
        self.descent = _i16(self.data, hhea + 6)
        self.metrics_count = _u16(self.data, hhea + 34)
        self.metrics_offset = tables["hmtx"][0]
        self.cmap_offset = _pick_cmap(self.data, tables["cmap"][0])
        self.cap_height = self._cap_height(tables)
        self.italic_angle = self._italic_angle(tables)
        self._glyph_cache: dict[str, int] = {}

    # --- метрики ---------------------------------------------------------

    def _cap_height(self, tables) -> int:
        if "OS/2" not in tables:
            return int(self.ascent * 0.7)
        offset = tables["OS/2"][0]
        version = _u16(self.data, offset)
        if version < 2:
            return int(self.ascent * 0.7)
        height = _i16(self.data, offset + 88)
        return height or int(self.ascent * 0.7)

    def _italic_angle(self, tables) -> float:
        if "post" not in tables:
            return 0.0
        raw = struct.unpack_from(">i", self.data, tables["post"][0] + 4)[0]
        return round(raw / 65536, 2)

    def glyph(self, char: str) -> int:
        """Номер глифа для символа (с кэшем: один и тот же символ встречается часто)."""
        cached = self._glyph_cache.get(char)
        if cached is None:
            cached = _glyph_id(self.data, self.cmap_offset, ord(char))
            self._glyph_cache[char] = cached
        return cached

    def width(self, glyph: int) -> int:
        """Ширина глифа в тысячных долях em — в таких единицах считает PDF."""
        index = min(glyph, self.metrics_count - 1)
        units = _u16(self.data, self.metrics_offset + index * 4)
        return round(units * 1000 / self.units_per_em)

    def text_width(self, text: str, size: float) -> float:
        return sum(self.width(self.glyph(char)) for char in text) * size / 1000

    def encode(self, text: str) -> bytes:
        """Текст в Identity-H: по два байта на глиф."""
        return b"".join(self.glyph(char).to_bytes(2, "big") for char in text)

    def to_unicode_cmap(self) -> bytes:
        """Таблица /ToUnicode: номер глифа → код символа.

        Без неё просмотрщик показывает текст, но не умеет ни выделять его,
        ни искать по нему: в потоке лежат номера глифов, а не Unicode.
        """
        pairs = sorted((glyph, char) for char, glyph in self._glyph_cache.items() if glyph != 0)
        chunks = []
        for start in range(0, len(pairs), 100):
            block = pairs[start : start + 100]
            chunks.append(f"{len(block)} beginbfchar\n")
            for glyph, char in block:
                chunks.append(f"<{glyph:04X}> <{char.encode('utf-16-be').hex().upper()}>\n")
            chunks.append("endbfchar\n")

        header = (
            "/CIDInit /ProcSet findresource begin\n"
            "12 dict begin\n"
            "begincmap\n"
            "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n"
            "/CMapName /Adobe-Identity-UCS def\n"
            "/CMapType 2 def\n"
            "1 begincodespacerange\n"
            "<0000> <FFFF>\n"
            "endcodespacerange\n"
        )
        footer = "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n"
        return (header + "".join(chunks) + footer).encode("latin-1")

    def used_glyphs(self) -> list[int]:
        """Номера глифов, которые встретились в тексте (для /W и /ToUnicode)."""
        return sorted(glyph for glyph in self._glyph_cache.values() if glyph)


# --- сборка файла ---------------------------------------------------------


class _PdfFile:
    """Объекты PDF, ссылки и таблица xref."""

    def __init__(self):
        self._objects: list[bytes] = []

    def add(self, body: bytes) -> int:
        """Добавляет объект и возвращает его номер (ссылки в PDF — с единицы)."""
        self._objects.append(body)
        return len(self._objects)

    def set(self, object_id: int, body: bytes) -> None:
        """Заменяет тело уже добавленного объекта (нужно для ссылок «назад»)."""
        self._objects[object_id - 1] = body

    def body(self, object_id: int) -> bytes:
        return self._objects[object_id - 1]

    def add_stream(self, dictionary: str, payload: bytes) -> int:
        return self.add(
            f"<< {dictionary} /Length {len(payload)} >>\nstream\n".encode("latin-1")
            + payload
            + b"\nendstream"
        )

    def build(self, root_id: int, info_id: int) -> bytes:
        out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets = []
        for index, body in enumerate(self._objects, start=1):
            offsets.append(len(out))
            out += f"{index} 0 obj\n".encode("latin-1") + body + b"\nendobj\n"

        xref_offset = len(out)
        size = len(self._objects) + 1
        out += f"xref\n0 {size}\n".encode("latin-1")
        out += b"0000000000 65535 f \n"
        for offset in offsets:
            out += f"{offset:010d} 00000 n \n".encode("latin-1")
        out += (
            f"trailer\n<< /Size {size} /Root {root_id} 0 R /Info {info_id} 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("latin-1")
        return bytes(out)


def _pdf_string(value: str) -> str:
    """Строка PDF в UTF-16BE с BOM.

    Обычная строка в скобках — это байты в кодировке PDFDocEncoding, кириллица
    в неё не помещается, поэтому метаданные пишем шестнадцатеричной строкой.
    """
    return f"<{(b'\xfe\xff' + value.encode('utf-16-be')).hex().upper()}>"


@dataclass
class _Column:
    title: str
    width: float
    align: str = "left"


class Report:
    """Печатная форма: заголовок, блок «подпись — значение» и таблицы.

    Класс сам следит за свободным местом на странице: длинная таблица
    переносится на следующую с повтором заголовков.
    """

    def __init__(
        self,
        *,
        title: str,
        regular: EmbeddedFont,
        bold: EmbeddedFont,
        landscape: bool = False,
        author: str = "КафеОнлайн",
    ):
        self.title = title
        self.author = author
        self.regular = regular
        self.bold = bold
        self.page_width = A4_HEIGHT if landscape else A4_WIDTH
        self.page_height = A4_WIDTH if landscape else A4_HEIGHT
        self.content_width = self.page_width - 2 * MARGIN
        self._pages: list[list[str]] = []
        self._ops: list[str] = []
        self._y = self.page_height - MARGIN

    # --- служебное -------------------------------------------------------

    @property
    def usable_height(self) -> float:
        return self.page_height - 2 * MARGIN

    def _new_page(self) -> None:
        self._pages.append(self._ops)
        self._ops = []
        self._y = self.page_height - MARGIN

    def _ensure(self, height: float) -> None:
        if self._y - height < MARGIN:
            self._new_page()

    def _draw(self, text: str, x: float, y: float, size: float, font: EmbeddedFont, gray: float):
        if not text:
            return
        payload = font.encode(text).hex().upper()
        self._ops.append(
            f"BT /{font.resource_name} {size:.2f} Tf {gray:.3f} g "
            f"1 0 0 1 {x:.2f} {y:.2f} Tm <{payload}> Tj ET"
        )

    def _line(
        self, x: float, y: float, width: float, gray: float = GRID_GRAY, thickness: float = 0.5
    ):
        self._ops.append(
            f"{gray:.3f} G {thickness:.2f} w {x:.2f} {y:.2f} m {x + width:.2f} {y:.2f} l S"
        )

    def _wrap(self, text: str, font: EmbeddedFont, size: float, width: float) -> list[str]:
        """Разбивает текст на строки по ширине колонки."""
        words = str(text).split()
        if not words:
            return [""]
        lines: list[str] = []
        current = words[0]
        for word in words[1:]:
            candidate = f"{current} {word}"
            if font.text_width(candidate, size) <= width:
                current = candidate
            else:
                lines.append(current)
                current = word
        lines.append(current)

        # Слово шире колонки (длинное название, адрес) режем по символам
        result: list[str] = []
        for line in lines:
            while font.text_width(line, size) > width and len(line) > 1:
                cut = len(line)
                while cut > 1 and font.text_width(line[:cut], size) > width:
                    cut -= 1
                result.append(line[:cut])
                line = line[cut:]
            result.append(line)
        return result

    # --- блоки -----------------------------------------------------------

    def heading(self, text: str, size: float = 15.0, gray: float = 0.1) -> None:
        self._ensure(size * LINE_SPACING * 2)
        self._y -= size * LINE_SPACING
        self._draw(text, MARGIN, self._y, size, self.bold, gray)

    def subtitle(self, text: str, size: float = 9.0) -> None:
        self._ensure(size * LINE_SPACING * 2)
        self._y -= size * LINE_SPACING
        self._draw(text, MARGIN, self._y, size, self.regular, MUTED_GRAY)

    def key_values(self, rows, size: float = 10.0, gap: float = 12.0) -> None:
        """Блок «подпись — значение»: сводка по отчёту."""
        step = size * 1.9
        self._ensure(len(rows) * step + gap)
        label_width = 150.0
        for label, value in rows:
            self._y -= step
            self._draw(str(label), MARGIN, self._y, size, self.regular, MUTED_GRAY)
            self._draw(str(value), MARGIN + label_width, self._y, size, self.bold, 0.1)
        self._y -= gap

    def table(self, columns, rows, size: float = 8.5, gap: float = 14.0) -> None:
        """Таблица с заголовком, сеткой и переносом на следующую страницу."""
        step = size * LINE_SPACING
        header_height = step + 2 * CELL_PADDING_Y

        self._ensure(header_height * 3)
        self._draw_table_header(columns, size, step, header_height)

        for row in rows:
            cells = [
                self._wrap(value, self.regular, size, column.width - 2 * CELL_PADDING_X)
                for column, value in zip(columns, row, strict=False)
            ]
            height = max(len(cell) for cell in cells) * step + 2 * CELL_PADDING_Y
            if self._y - height < MARGIN:
                self._new_page()
                self._draw_table_header(columns, size, step, header_height)
            self._draw_table_row(columns, cells, size, step, height)

        self._y -= gap

    def _draw_table_header(self, columns, size: float, step: float, height: float) -> None:
        self._y -= height
        self._ops.append(
            f"0.94 g {MARGIN:.2f} {self._y:.2f} {self.content_width:.2f} {height:.2f} re f"
        )
        x = MARGIN
        for column in columns:
            self._draw(
                column.title,
                x + CELL_PADDING_X,
                self._y + CELL_PADDING_Y + step * 0.25,
                size,
                self.bold,
                0.15,
            )
            x += column.width
        self._line(MARGIN, self._y, self.content_width, GRID_GRAY, 0.7)

    def _draw_table_row(self, columns, cells, size: float, step: float, height: float) -> None:
        self._y -= height
        x = MARGIN
        for column, lines in zip(columns, cells, strict=False):
            baseline = self._y + height - CELL_PADDING_Y - step * 0.78
            for line in lines:
                if column.align == "right":
                    offset = column.width - 2 * CELL_PADDING_X - self.regular.text_width(line, size)
                elif column.align == "center":
                    offset = (column.width - self.regular.text_width(line, size)) / 2
                else:
                    offset = CELL_PADDING_X
                self._draw(
                    line, x + max(offset, CELL_PADDING_X), baseline, size, self.regular, 0.12
                )
                baseline -= step
            x += column.width
        self._line(MARGIN, self._y, self.content_width, GRID_GRAY, 0.4)

    def _add_footers(self) -> None:
        total = len(self._pages)
        for number, ops in enumerate(self._pages, start=1):
            label = f"Стр. {number} из {total}"
            self._ops = ops
            self._draw(label, MARGIN, MARGIN - 16, 8.0, self.regular, MUTED_GRAY)
            self._draw(
                self.title,
                self.page_width - MARGIN - self.regular.text_width(self.title, 8.0),
                MARGIN - 16,
                8.0,
                self.regular,
                MUTED_GRAY,
            )

    # --- результат -------------------------------------------------------

    def to_pdf(self) -> bytes:
        """Собирает PDF: шрифты, страницы, потоки и таблицу ссылок."""
        if self._ops:
            self._pages.append(self._ops)
            self._ops = []
        self._add_footers()

        pdf = _PdfFile()
        font_ids = {}
        for font in (self.regular, self.bold):
            font_ids[font.resource_name] = self._add_font(pdf, font)

        page_ids = []
        for ops in self._pages:
            content = "\n".join(ops).encode("latin-1")
            content_id = pdf.add_stream("", content)
            page_ids.append(
                pdf.add(
                    (
                        f"<< /Type /Page /Parent {{pages}} 0 R /MediaBox [0 0 "
                        f"{self.page_width:.2f} {self.page_height:.2f}] "
                        f"/Resources << /Font << /F1 {font_ids['F1']} 0 R "
                        f"/F2 {font_ids['F2']} 0 R >> >> "
                        f"/Contents {content_id} 0 R >>"
                    ).encode("latin-1")
                )
            )

        pages_id = pdf.add(b"")
        kids = " ".join(f"{page_id} 0 R" for page_id in page_ids)
        pdf.set(
            pages_id, f"<< /Type /Pages /Count {len(page_ids)} /Kids [{kids}] >>".encode("latin-1")
        )
        # Номер объекта /Pages известен только теперь — подставляем его в страницы
        for page_id in page_ids:
            pdf.set(page_id, pdf.body(page_id).replace(b"{pages}", str(pages_id).encode("latin-1")))

        catalog_id = pdf.add(f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode("latin-1"))
        info_id = pdf.add(
            (
                f"<< /Title {_pdf_string(self.title)} /Author {_pdf_string(self.author)} "
                f"/Producer {_pdf_string('КафеОнлайн')} >>"
            ).encode("latin-1")
        )
        return pdf.build(catalog_id, info_id)

    def _add_font(self, pdf: _PdfFile, font: EmbeddedFont) -> int:
        """Встраивает шрифт и возвращает номер объекта-словаря шрифта."""
        compressed = _deflate(font.data)
        file_id = pdf.add_stream(f"/Filter /FlateDecode /Length1 {len(font.data)}", compressed)
        descriptor_id = pdf.add(
            (
                f"<< /Type /FontDescriptor /FontName /{font.base_name} /Flags 32 "
                f"/FontBBox [{font.bbox[0]} {font.bbox[1]} {font.bbox[2]} {font.bbox[3]}] "
                f"/ItalicAngle {font.italic_angle} /Ascent {font.ascent} "
                f"/Descent {font.descent} /CapHeight {font.cap_height} /StemV 80 "
                f"/FontFile2 {file_id} 0 R >>"
            ).encode("latin-1")
        )

        # /W — ширины глифов: [глиф [ширина] глиф [ширина] ...]
        widths = [f"{glyph} [{font.width(glyph)}]" for glyph in font.used_glyphs()]
        descendant_id = pdf.add(
            (
                f"<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{font.base_name} "
                f"/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> "
                f"/FontDescriptor {descriptor_id} 0 R /DW 1000 "
                f"/W [{' '.join(widths)}] /CIDToGIDMap /Identity >>"
            ).encode("latin-1")
        )
        to_unicode_id = pdf.add_stream("", font.to_unicode_cmap())
        return pdf.add(
            (
                f"<< /Type /Font /Subtype /Type0 /BaseFont /{font.base_name} "
                f"/Encoding /Identity-H /DescendantFonts [{descendant_id} 0 R] "
                f"/ToUnicode {to_unicode_id} 0 R >>"
            ).encode("latin-1")
        )


def _deflate(data: bytes) -> bytes:
    return zlib.compress(data, 9)


# --- содержимое отчётов ---------------------------------------------------


def _format_money(value) -> str:
    amount = Decimal(value or 0)
    whole, _, cents = f"{amount:.2f}".partition(".")
    sign = "-" if whole.startswith("-") else ""
    digits = whole.lstrip("-")
    groups = []
    while len(digits) > 3:
        groups.insert(0, digits[-3:])
        digits = digits[:-3]
    groups.insert(0, digits)
    return f"{sign}{' '.join(groups)},{cents} ₽"


def _format_date(value) -> str:
    if isinstance(value, datetime):
        return value.strftime("%d.%m.%Y %H:%M")
    if isinstance(value, date):
        return value.strftime("%d.%m.%Y")
    return str(value)


def _load_fonts() -> tuple[EmbeddedFont, EmbeddedFont]:
    regular_path = find_font(REGULAR_FONT_CANDIDATES)
    bold_path = find_font(BOLD_FONT_CANDIDATES)
    if regular_path is None or bold_path is None:
        raise FileNotFoundError(
            "Не найден TrueType-шрифт для PDF. Ожидается menu/assets/DejaVuSans.ttf"
        )
    return EmbeddedFont(regular_path, "F1"), EmbeddedFont(bold_path, "F2")


def build_orders_pdf(orders, start: date, end: date) -> bytes:
    """Печатная форма списка заказов за период."""
    regular, bold = _load_fonts()
    report = Report(
        title=f"Заказы {start:%d.%m.%Y} — {end:%d.%m.%Y}",
        regular=regular,
        bold=bold,
        landscape=True,
    )

    report.heading("КафеОнлайн — заказы")
    report.subtitle(f"Период: {start:%d.%m.%Y} — {end:%d.%m.%Y}. Всего заказов: {len(orders)}")

    rows = [
        (
            f"№{order.id}",
            _format_date(order.created_at),
            order.user.full_name or order.user.email,
            order.phone,
            order.get_delivery_type_display(),
            order.get_status_display(),
            _format_money(order.total_price),
        )
        for order in orders
    ]
    total = sum((order.total_price for order in orders), Decimal("0"))
    report.key_values([("Итого по выгрузке", _format_money(total))])

    columns = [
        _Column("№", 52.0),
        _Column("Дата", 92.0),
        _Column("Клиент", 150.0),
        _Column("Телефон", 100.0),
        _Column("Получение", 88.0),
        _Column("Статус", 105.0),
        _Column("Итого", 87.0, "right"),
    ]
    report.table(columns, rows)
    return report.to_pdf()


def build_stats_pdf(data: dict, start: date, end: date) -> bytes:
    """Печатная форма сводки по продажам: итоги, выручка по дням, топ блюд."""
    regular, bold = _load_fonts()
    report = Report(
        title=f"Сводка {start:%d.%m.%Y} — {end:%d.%m.%Y}",
        regular=regular,
        bold=bold,
    )

    summary = data["summary"]
    report.heading("КафеОнлайн — сводка по продажам")
    report.subtitle(f"Период: {start:%d.%m.%Y} — {end:%d.%m.%Y}")
    report.key_values(
        [
            ("Заказов", summary["orders_count"]),
            ("Выручка", _format_money(summary["revenue"])),
            ("Средний чек", _format_money(summary["avg_check"])),
            ("Клиентов", summary["clients_count"]),
        ]
    )

    orders_by_day = {row["date"]: row["count"] for row in data["orders_by_day"]}
    revenue_by_day = {row["date"]: row["revenue"] for row in data["revenue_by_day"]}
    day_rows = [
        (
            date.fromisoformat(day),
            orders_by_day.get(day, 0),
            _format_money(revenue_by_day.get(day, 0)),
        )
        for day in sorted(set(orders_by_day) | set(revenue_by_day))
    ]
    report.heading("Выручка по дням", size=11.0)
    report.table(
        [
            _Column("Дата", 170.0),
            _Column("Заказов", 150.0, "right"),
            _Column("Выручка", 191.0, "right"),
        ],
        day_rows,
    )

    top_rows = [
        (position, row["name"], row["quantity"], _format_money(row["revenue"]))
        for position, row in enumerate(data["top_dishes"], start=1)
    ]
    report.heading("Топ блюд", size=11.0)
    report.table(
        [
            _Column("№", 40.0),
            _Column("Блюдо", 241.0),
            _Column("Продано, шт", 110.0, "right"),
            _Column("Выручка", 120.0, "right"),
        ],
        top_rows,
    )
    return report.to_pdf()
