# Block Strike
Запуск сервера (Node.js 22.13+): `npm install && npm start`
Игроки открывают http://IP-сервера:8080 , регистрируются и жмут «Найти матч».
Вход сохраняется в браузере на 30 дней, до кнопки «Выйти из аккаунта».
Учётные записи хранятся в data.db рядом с server.js. При обновлении игры сохраняйте этот файл (вместе с data.db-wal и data.db-shm).
Настройки: PORT=8080, MIN=2 (игроков для старта). Откройте порт в файрволе.
Карты (город и склад) чередуются между матчами.
Командный бой: до 10 побед, не больше 20 раундов. Бомба: до 13 побед, не больше 24 раундов, смена сторон после 12-го. Равный счёт после последнего раунда — ничья.
Друзья и пати (до 5) — в главном меню; друзья добавляются по коду игрока (никнеймы могут повторяться), матч запускает лидер пати, с пати он начинается при равных командах.
Рейтинг: средние за 30 дней, от 3 матчей.
Свои звуки: положите в public/sounds файлы .ogg, .mp3 или .wav с именами glock, usp, p250, deagle, mp9, p90, galil, ak47, m4a4, nova, xm1014, ssg08, awp, knife, explosion, smoke, flashbang, jump, land, reload_ak47 (и так для любого ствола), step_concrete, step_sand, step_snow, step_metal.
Редактор карт: отдельный файл map-editor.html. Чтобы ваши карты сразу попадали в игру, запускайте сервер с ADMINS=ваша@почта. Карты остальных лежат в maps/pending: одобрить — переместить файл в maps и перезапустить сервер.
Свои текстуры: положите в public/textures картинки .png, .jpg или .webp с именами brick, plaster, concrete, wall, metal, container, rack, deck, crate, road, floor, sand, snow. Один повтор: brick, concrete, wall, metal, container, rack, deck — 2 м; plaster — 2,5 м; road, floor, sand, snow — 3 м; crate — вся грань ящика. Берите бесшовные картинки.
Клавиши, звук и графика меняются в «Настройках».
Управление по умолчанию: WASD, пробел, мышь, 1/2/3 оружие, R перезарядка, Tab счёт, Esc меню, Enter или Y общий чат, U командный, B покупка, G выбросить, E подобрать с заменой, правая кнопка прицел снайперки, C присесть, 4 гранаты, Shift тихий шаг, E закладка/разминирование бомбы.

## За HTTPS-прокси (Caddy, nginx)
Запуск: `TRUST_PROXY=1 HOST=127.0.0.1 npm start`
TRUST_PROXY включайте только за прокси и без прямого доступа к порту игры, иначе адрес можно подделать. HOST=127.0.0.1 закрывает прямой доступ, если прокси на той же машине.
nginx, внутри location:

    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 1h;
