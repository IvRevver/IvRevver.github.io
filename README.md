# Портфолио на Flask

Персональный сайт-портфолио на Flask. Главная страница сохраняет прежнюю
одностраничную вёрстку; стили, изображения и локальная тема Bootswatch
раздаются приложением по адресу `/assets/...`.

## Структура

```text
app.py                         Flask-приложение и маршрут главной страницы
templates/index.html           HTML-шаблон портфолио
assets/css/theme.css           оформление и темы
assets/img/                    фотография и favicon
assets/vendor/themes/          локальная палитра Bootswatch
requirements.txt               зависимости Python
```

## Локальный запуск

Нужен Python 3.9 или новее. Создайте виртуальное окружение и установите
зависимости:

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Запустите сервер разработки:

```bash
python app.py
```

Откройте <http://127.0.0.1:5000/>. Flask в режиме отладки перезапускает
сервер при изменениях файлов; этот режим предназначен только для локальной
разработки.

## Изменение содержимого

Тексты и разметка находятся в `templates/index.html`, оформление — в
`assets/css/theme.css`. Изображения и favicon — в `assets/img/`. Адреса
ресурсов в шаблоне начинаются с `/assets/` и обслуживаются Flask.

## Развёртывание

Для запуска Flask нужен Python-хостинг, который запускает WSGI-приложения;
GitHub Pages обслуживает только статические файлы и не запускает Flask.
В production запускайте приложение через WSGI-сервер (например, Gunicorn),
а не через `python app.py` и встроенный сервер Flask.

## Лицензии

Bootstrap — MIT, Bootswatch — MIT, Bootstrap Icons — MIT.
