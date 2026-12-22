"""Создаёт пошаговую инструкцию по запуску проекта для новичка."""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

OUT_DIR = Path(
    r"C:\Users\Admin\Desktop\Учеба Ю. Кейлер\!!!вуз\терещенко\cafe-platform\отчеты"
)
OUT_DIR.mkdir(parents=True, exist_ok=True)
OUT = OUT_DIR / "Объяснение — как запустить проект.docx"

FONT = "Times New Roman"
MONO = "Consolas"
ACCENT = RGBColor(0xD2, 0x55, 0x2B)
DARK = RGBColor(0x1E, 0x22, 0x28)
MUTED = RGBColor(0x5A, 0x62, 0x6B)

doc = Document()

normal = doc.styles["Normal"]
normal.font.name = FONT
normal.font.size = Pt(12)
normal.element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
normal.paragraph_format.line_spacing = 1.3
normal.paragraph_format.space_after = Pt(6)

for section in doc.sections:
    section.top_margin = Cm(2)
    section.bottom_margin = Cm(2)
    section.left_margin = Cm(2.5)
    section.right_margin = Cm(1.5)

for name, size, color in [
    ("Heading 1", 18, ACCENT),
    ("Heading 2", 14, DARK),
    ("Heading 3", 12.5, DARK),
]:
    st = doc.styles[name]
    st.font.name = FONT
    st.font.size = Pt(size)
    st.font.bold = True
    st.font.color.rgb = color
    st.paragraph_format.space_before = Pt(14)
    st.paragraph_format.space_after = Pt(6)


def para(text="", *, bold=False, italic=False, size=12, align=None, color=None,
         indent=0, space_after=6):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = bold
    run.italic = italic
    run.font.size = Pt(size)
    run.font.name = FONT
    if color is not None:
        run.font.color.rgb = color
    if align is not None:
        p.alignment = align
    if indent:
        p.paragraph_format.left_indent = Cm(indent)
    p.paragraph_format.space_after = Pt(space_after)
    return p


def cmd(lines):
    """Команда в рамке — то, что нужно скопировать в терминал."""
    if isinstance(lines, str):
        lines = [lines]
    t = doc.add_table(rows=1, cols=1)
    t.style = "Table Grid"
    cell = t.rows[0].cells[0]
    cell.text = ""
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), "F2F4F7")
    cell._tc.get_or_add_tcPr().append(shd)
    for i, line in enumerate(lines):
        p = cell.paragraphs[0] if i == 0 else cell.add_paragraph()
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.15
        run = p.add_run(line)
        run.font.name = MONO
        run.font.size = Pt(10.5)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)


def note(text, kind="Важно"):
    """Выделенное замечание."""
    colors = {
        "Важно": "FFF4E5",
        "Совет": "EAF6EC",
        "Ошибка": "FDECEC",
    }
    t = doc.add_table(rows=1, cols=1)
    t.style = "Table Grid"
    cell = t.rows[0].cells[0]
    cell.text = ""
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), colors.get(kind, "F2F4F7"))
    cell._tc.get_or_add_tcPr().append(shd)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    r1 = p.add_run(f"{kind}. ")
    r1.bold = True
    r1.font.size = Pt(11)
    r1.font.name = FONT
    r2 = p.add_run(text)
    r2.font.size = Pt(11)
    r2.font.name = FONT
    doc.add_paragraph().paragraph_format.space_after = Pt(4)


def bullets(items, numbered=False):
    for item in items:
        style = "List Number" if numbered else "List Bullet"
        p = doc.add_paragraph(item, style=style)
        p.paragraph_format.space_after = Pt(3)


# ==================== ТИТУЛ ====================
para("Как запустить проект «КафеОнлайн»", bold=True, size=22,
     align=WD_ALIGN_PARAGRAPH.CENTER, space_after=4)
para("Пошаговая инструкция для тех, кто делает это впервые",
     italic=True, size=13, align=WD_ALIGN_PARAGRAPH.CENTER, color=MUTED,
     space_after=20)

para(
    "Инструкция рассчитана на человека, который никогда не работал с Docker "
    "и командной строкой. Всё, что нужно сделать, разобрано по шагам: что "
    "скачать, куда нажать, что вписать. Команды нужно копировать целиком — "
    "они уже готовы.",
    size=12,
)

note(
    "Проект не нужно никуда загружать, коммитить или публиковать. Всё "
    "делается на вашем компьютере, и после запуска сайт открывается в "
    "обычном браузере.",
    "Важно",
)

para("", space_after=10)
para("Что получится в итоге", bold=True, size=14, space_after=4)
para(
    "На компьютере запустятся три программы: база данных, сервер приложения "
    "и веб-сервер. Затем в браузере откроется сайт кафе — с меню, корзиной, "
    "личным кабинетом и панелью сотрудника.",
)

# ==================== ЧТО ПОНАДОБИТСЯ ====================
doc.add_heading("Что понадобится", level=1)

para("Всего две программы, обе бесплатные:", space_after=4)
bullets([
    "Docker Desktop — среда, в которой запустятся все части проекта;",
    "Git — программа для скачивания проекта с GitHub.",
])

para("", space_after=4)
para("Требования к компьютеру:", bold=True, space_after=4)
bullets([
    "Windows 10 или 11 (64-разрядная), macOS или Linux;",
    "около 6 ГБ свободного места на диске;",
    "интернет — только чтобы скачать программы и сам проект.",
])

note(
    "Отдельно ставить Python, Node.js или PostgreSQL не нужно: они "
    "устанавливаются внутрь Docker автоматически. Это главное удобство "
    "такого способа запуска.",
    "Совет",
)

# ==================== ШАГ 1 ====================
doc.add_heading("Шаг 1. Установить Docker Desktop", level=1)

para("1.1. Откройте сайт загрузки:", space_after=2)
para("https://www.docker.com/products/docker-desktop/", indent=0.8, space_after=8)

para("1.2. Нажмите большую кнопку «Download for Windows» (или для вашей "
     "системы). Начнётся скачивание файла размером около 600 МБ.", space_after=8)

para("1.3. Запустите скачанный файл двойным щелчком. Установка идёт с "
     "настройками по умолчанию — везде нажимайте «Next» и «Install».", space_after=8)

para("1.4. Когда установка закончится, компьютер попросят перезагрузить. "
     "Согласитесь.", space_after=8)

para("1.5. После перезагрузки найдите в меню «Пуск» программу "
     "«Docker Desktop» и запустите её.", space_after=8)

para("1.6. Внизу справа, рядом с часами, появится значок кита. Подождите, "
     "пока он перестанет мигать: это значит, что Docker готов к работе. "
     "Обычно занимает 1–2 минуты.", space_after=8)

note(
    "Первый запуск Docker может занять больше времени — он скачивает "
    "служебные файлы. Это нормально, дождитесь, пока значок кита станет "
    "спокойным.",
    "Совет",
)

note(
    "Если при установке появится сообщение про WSL 2 — согласитесь на "
    "установку. Windows сама скачает нужный компонент. Иногда после этого "
    "требуется перезагрузка.",
    "Важно",
)

# ==================== ШАГ 2 ====================
doc.add_heading("Шаг 2. Установить Git", level=1)

para("2.1. Откройте сайт:", space_after=2)
para("https://git-scm.com/download/win", indent=0.8, space_after=8)

para("2.2. Скачайте установщик и запустите его. Везде оставляйте настройки "
     "по умолчанию и нажимайте «Next» — менять ничего не нужно.", space_after=8)

para("2.3. Проверить, что всё установилось, можно так: нажмите клавиши "
     "Win + R, введите cmd и нажмите Enter. Откроется чёрное окно. "
     "Впишите в него команду и нажмите Enter:", space_after=6)
cmd("git --version")
para("Если в ответ появилась строка вида «git version 2.43.0» — всё в "
     "порядке. Если написано «не является внутренней командой» — "
     "перезагрузите компьютер и попробуйте снова.", space_after=8)

# ==================== ШАГ 3 ====================
doc.add_heading("Шаг 3. Скачать проект", level=1)

para("3.1. Создайте папку, где будет лежать проект. Например, на рабочем "
     "столе создайте папку «Проекты». Важно: путь не должен содержать "
     "русских букв и пробелов — лучше назвать её латиницей, например "
     "«Projects».", space_after=8)

para("3.2. Откройте чёрное окно командной строки. Для этого нажмите "
     "Win + R, введите cmd и нажмите Enter.", space_after=8)

para("3.3. Перейдите в созданную папку командой cd. Например, если папка "
     "называется Projects и лежит на диске D, впишите:", space_after=6)
cmd("cd /d D:\\Projects")
para("Нажмите Enter. Приглашение в окне изменится — теперь там будет путь "
     "к вашей папке.", space_after=8)

para("3.4. Скачайте проект командой:", space_after=6)
cmd("git clone https://github.com/kevinkomik/online-cafe-final-project.git")
para("Нажмите Enter. Побегут строки загрузки — это нормально. Займёт "
     "полминуты.", space_after=8)

para("3.5. Перейдите внутрь скачанной папки:", space_after=6)
cmd("cd online-cafe-final-project")
para("Теперь окно командной строки находится внутри проекта.", space_after=8)

note(
    "Если Git попросит логин и пароль от GitHub — это значит, что "
    "репозиторий закрытый. В нашем случае он открытый, и ничего вводить "
    "не потребуется.",
    "Важно",
)

# ==================== ШАГ 4 ====================
doc.add_heading("Шаг 4. Запустить проект", level=1)

para("Убедитесь, что Docker Desktop запущен (значок кита внизу справа не "
     "мигает). Затем в том же чёрном окне, где вы находитесь внутри папки "
     "проекта, впишите команду:", space_after=6)
cmd("docker compose up -d --build")
para("Нажмите Enter.", space_after=8)

para("Что произойдёт: Docker скачает нужные образы и соберёт проект. "
     "В окне побегут строки. Первый раз это занимает 5–10 минут — "
     "скачиваются база данных, Python и Node.js. Последующие запуски "
     "будут занимать секунды.", space_after=8)

note(
    "Строки вроде «Downloading», «Extracting», «Building» — это нормальный "
    "ход работы, а не ошибки. Не закрывайте окно.",
    "Совет",
)

para("Когда команда закончится, проверьте, что всё поднялось:", space_after=6)
cmd("docker compose ps")
para("В таблице должны быть три строки со статусом «Up» — база данных, "
     "сервер приложения и веб-сервер. Если у какой-то строки статус "
     "«Exit», подождите полминуты и повторите команду.", space_after=8)

# ==================== ШАГ 5 ====================
doc.add_heading("Шаг 5. Заполнить сайт данными", level=1)

para("Пока в базе пусто: сайт откроется, но меню будет пустым. Заполним "
     "его демонстрационными данными — блюдами, фотографиями, заказами и "
     "отзывами. Впишите по очереди две команды:", space_after=6)
cmd([
    "docker compose exec web python manage.py migrate",
    "docker compose exec web python manage.py seed_demo",
])
para("Первая команда создаёт таблицы в базе. Вторая наполняет их: "
     "7 категорий, 29 блюд с фотографиями, больше сотни заказов и отзывы. "
     "Вторая команда работает около минуты — она скачивает фотографии блюд "
     "из интернета.", space_after=8)

note(
    "Если интернета нет или фотографии не скачались, выполните ту же "
    "команду с добавкой --no-images, а затем вторую команду — она возьмёт "
    "фотографии, уже лежащие в проекте.",
    "Совет",
)

# ==================== ШАГ 6 ====================
doc.add_heading("Шаг 6. Открыть сайт в браузере", level=1)

para("Откройте любой браузер (Chrome, Edge, Яндекс.Браузер) и введите в "
     "адресную строку:", space_after=6)
cmd("http://localhost:5173")
para("Нажмите Enter. Откроется сайт кафе с меню и фотографиями блюд.", space_after=8)

para("Другие полезные адреса:", bold=True, space_after=4)

t = doc.add_table(rows=1, cols=2)
t.style = "Light Grid Accent 1"
hdr = t.rows[0].cells
hdr[0].text = "Адрес"
hdr[1].text = "Что там"
for addr, what in [
    ("http://localhost:5173", "Сам сайт кафе — то, что нужно смотреть"),
    ("http://localhost:8000/api/docs/", "Документация API (для проверки)"),
    ("http://localhost:8000/django-admin/", "Служебная админка Django"),
]:
    cells = t.add_row().cells
    cells[0].text = addr
    cells[1].text = what
for row in t.rows:
    for cell in row.cells:
        for p in cell.paragraphs:
            for r in p.runs:
                r.font.size = Pt(10.5)
                r.font.name = FONT
doc.add_paragraph().paragraph_format.space_after = Pt(6)

note(
    "Адрес localhost означает «этот компьютер». Сайт работает только на "
    "вашей машине и в интернет не выкладывается.",
    "Важно",
)

# ==================== ВХОД ====================
doc.add_heading("Как войти в систему", level=1)

para("На сайте есть две роли. Логин — это адрес электронной почты, "
     "не имя пользователя.", space_after=6)

t = doc.add_table(rows=1, cols=3)
t.style = "Light Grid Accent 1"
hdr = t.rows[0].cells
hdr[0].text = "Кто"
hdr[1].text = "Логин"
hdr[2].text = "Пароль"
for who, login, pwd in [
    ("Покупатель", "client@cafe.ru", "client12345"),
    ("Сотрудник (администратор)", "admin@cafe.ru", "admin12345"),
]:
    cells = t.add_row().cells
    cells[0].text = who
    cells[1].text = login
    cells[2].text = pwd
for row in t.rows:
    for cell in row.cells:
        for p in cell.paragraphs:
            for r in p.runs:
                r.font.size = Pt(10.5)
                r.font.name = FONT
doc.add_paragraph().paragraph_format.space_after = Pt(6)

para("Чтобы войти:", space_after=4)
bullets([
    "нажмите в правом верхнем углу «Войти»;",
    "впишите логин и пароль из таблицы выше;",
    "нажмите «Войти».",
], numbered=True)

para("", space_after=4)
para("После входа под администратором появится ссылка на панель управления "
     "по адресу /admin/stats — там статистика, заказы, меню и отзывы.",
     space_after=8)

note(
    "Пароль вводится с учётом регистра: client12345 — маленькими буквами, "
    "без пробелов.",
    "Важно",
)

# ==================== ЧТО ПОСМОТРЕТЬ ====================
doc.add_heading("Что посмотреть на сайте", level=1)

para("Если вы показываете проект, удобно идти по этому порядку.", space_after=6)

para("Как покупатель (client@cafe.ru):", bold=True, space_after=4)
bullets([
    "меню: поиск, фильтр по категории, сортировка по цене;",
    "откройте любое блюдо — там фотография, цена и отзывы;",
    "добавьте блюдо в корзину и перейдите в неё;",
    "в корзине введите промокод SALE10 и нажмите «Применить» — появится скидка;",
    "оформите заказ: выберите самовывоз или доставку, заполните поля;",
    "посмотрите «Мои заказы» — там история и статусы;",
    "отметьте блюдо звёздочкой — оно попадёт в «Избранное».",
])

para("", space_after=4)
para("Как сотрудник (admin@cafe.ru):", bold=True, space_after=4)
bullets([
    "статистика: выручка, графики, таблица топ-10 блюд;",
    "выгрузка отчёта кнопками CSV, Excel и PDF;",
    "заказы: смените статус заказа кнопкой;",
    "блюда: добавьте новое блюдо с фотографией;",
    "отзывы: одобрите или отклоните отзыв;",
    "промокоды: создайте новый или выключите существующий.",
])

# ==================== ОСТАНОВКА ====================
doc.add_heading("Как остановить и запустить снова", level=1)

para("Остановить проект (данные сохранятся):", bold=True, space_after=4)
cmd("docker compose down")

para("Запустить снова (быстро, без пересборки):", bold=True, space_after=4)
cmd("docker compose up -d")

para("Полностью удалить вместе с данными:", bold=True, space_after=4)
cmd("docker compose down -v")
para("Эта команда стирает базу. После неё при следующем запуске нужно снова "
     "выполнить команды из шага 5.", space_after=8)

note(
    "После выключения компьютера проект не работает сам по себе. Чтобы "
    "открыть сайт снова: запустите Docker Desktop, дождитесь значка кита, "
    "откройте командную строку в папке проекта и введите "
    "docker compose up -d.",
    "Важно",
)

# ==================== ЕСЛИ НЕ РАБОТАЕТ ====================
doc.add_heading("Если что-то не работает", level=1)

para("Ниже — частые случаи и что делать.", space_after=6)

t = doc.add_table(rows=1, cols=2)
t.style = "Light Grid Accent 1"
hdr = t.rows[0].cells
hdr[0].text = "Что видите"
hdr[1].text = "Что делать"
problems = [
    ("«docker» не является внутренней командой",
     "Docker Desktop не установлен или не запущен. Запустите его из меню «Пуск» и подождите значок кита."),
    ("Сайт не открывается по адресу localhost:5173",
     "Подождите минуту после запуска — серверу нужно время. Проверьте командой docker compose ps, что все строки в статусе Up."),
    ("Страница открылась, но меню пустое",
     "Не выполнен шаг 5. Выполните команды migrate и seed_demo."),
    ("Ошибка «port is already allocated»",
     "Порт занят другой программой. Перезагрузите компьютер и запустите проект снова."),
    ("Ошибка при скачивании проекта",
     "Проверьте интернет и правильность адреса. Скопируйте команду целиком."),
    ("Ничего не помогает",
     "Выполните docker compose down -v, затем повторите шаги 4 и 5 заново."),
]
for what, action in problems:
    cells = t.add_row().cells
    cells[0].text = what
    cells[1].text = action
for row in t.rows:
    for cell in row.cells:
        for p in cell.paragraphs:
            for r in p.runs:
                r.font.size = Pt(10)
                r.font.name = FONT
doc.add_paragraph().paragraph_format.space_after = Pt(6)

# ==================== СЛОВАРИК ====================
doc.add_heading("Словарик", level=1)

para("Термины, которые встречаются в инструкции.", space_after=6)

t = doc.add_table(rows=1, cols=2)
t.style = "Light Grid Accent 1"
hdr = t.rows[0].cells
hdr[0].text = "Слово"
hdr[1].text = "Что означает"
terms = [
    ("Docker", "Программа, которая запускает части проекта в изолированных контейнерах — чтобы ничего не устанавливать вручную."),
    ("Контейнер", "Как отдельная маленькая программа внутри компьютера со своими настройками."),
    ("Образ", "Заготовка, из которой создаётся контейнер. Скачивается один раз."),
    ("Docker Compose", "Способ описать и запустить сразу несколько контейнеров одной командой."),
    ("Командная строка", "Чёрное окно, куда вписывают команды текстом."),
    ("Терминал", "То же, что командная строка."),
    ("Команда", "Строка текста, которую вписывают в командную строку и нажимают Enter."),
    ("Репозиторий", "Папка с проектом на сайте GitHub."),
    ("Клонировать", "Скачать репозиторий на свой компьютер."),
    ("localhost", "Обозначение вашего собственного компьютера в адресе сайта."),
    ("Порт", "Число в адресе, по которому программа отвечает. Например, 5173 — сайт, 8000 — сервер."),
    ("Миграции", "Команды, которые создают таблицы в базе данных."),
    ("seed_demo", "Команда, наполняющая сайт демонстрационными данными."),
]
for term, meaning in terms:
    cells = t.add_row().cells
    cells[0].text = term
    cells[1].text = meaning
for row in t.rows:
    for cell in row.cells:
        for p in cell.paragraphs:
            for r in p.runs:
                r.font.size = Pt(10)
                r.font.name = FONT
doc.add_paragraph().paragraph_format.space_after = Pt(6)

# ==================== ШПАРГАЛКА ====================
doc.add_heading("Шпаргалка: все команды подряд", level=1)

para("Если нужно запустить проект заново на чистом компьютере, выполните "
     "эти команды по порядку. Каждую — и Enter.", space_after=6)

cmd([
    "cd /d D:\\Projects",
    "git clone https://github.com/kevinkomik/online-cafe-final-project.git",
    "cd online-cafe-final-project",
    "docker compose up -d --build",
    "docker compose exec web python manage.py migrate",
    "docker compose exec web python manage.py seed_demo",
])
para("Затем откройте в браузере: http://localhost:5173", bold=True, space_after=8)

para("Остановить:", bold=True, space_after=2)
cmd("docker compose down")
para("Запустить снова:", bold=True, space_after=2)
cmd("docker compose up -d")

para("", space_after=10)
para("Проект: github.com/kevinkomik/online-cafe-final-project",
     align=WD_ALIGN_PARAGRAPH.CENTER, size=11, color=MUTED)

doc.save(OUT)
print(f"Инструкция сохранена: {OUT}")
print(f"Абзацев: {len(doc.paragraphs)}, таблиц: {len(doc.tables)}")
