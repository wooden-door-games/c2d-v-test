# IDK-8 — Инструкция по публикации на GitHub Pages

## 1. Подготовка саундтреков
В этом проекте сейчас нет внешних саундтреков.

## 2. Загрузка на Vercel (рекомендуется — работает на МТС и мобильном интернете без VPN!)
1. Залейте содержимое ZIP-архива (включая папку `api/`, `index.html`, `runtime/`, `game.data.json`, `config.json`) в репозиторий GitHub и импортируйте проект на https://vercel.com (или загрузите папку через `vercel --prod`).
2. В панели вашего проекта на Vercel откройте вкладку **Storage** → **Create Database** → **Upstash Redis** (тариф **Free**) → **Connect to Project**.
3. Нажмите **Redeploy** в разделе **Deployments** (чтобы подтянулись переменные окружения Redis).
После этого маршрут `/api/relay` заработает автоматически на вашем домене `*.vercel.app` — все игроки (ПК, Wi-Fi, МТС/сотовая сеть) будут соединяться напрямую по HTTPS (порт 443) без VPN, MQTT и проброса портов.

## 3. Альтернатива: публикация на GitHub Pages (бесплатно)
1. Зайдите на https://github.com и создайте новый **Public** репозиторий (например, `my-game`).
2. Загрузите **содержимое** этой папки (чтобы `index.html` лежал прямо в корне репозитория):
   - `index.html`, `game.data.json`, `config.json`
   - `style.css`, `standalone.css`, `.nojekyll`
   - папку `runtime/`, папку `soundtracks/` (если есть музыка)
3. В репозитории откройте **Settings → Pages** → **Deploy from a branch** → ветка `main`, папка `/ (root)` → **Save**.

## 4. Как обновлять игру позже
Просто замените `game.data.json` (и при необходимости `runtime/`, `api/`), залейте изменения — сайт сам обновится за ~1 минуту.

## 5. Опциональный свой WebSocket-релей
В папке `server/` лежит готовый `relay-server.js`. Если понадобится отдельный WebSocket-сервер:
1. Запустите `npm install && node relay-server.js` на VPS/хостинге с HTTPS/WSS.
2. Пропишите адрес `"customRelayUrl": "wss://relay.ваш-домен.ru"` в `config.json`.
