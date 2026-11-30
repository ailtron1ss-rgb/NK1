# PASS17 — Termux / Android mobile startup profile

Дата: 2026-11-30  
Ветка сборки: `revival/assembly`  
Исходная ветка: `workpass70-source`  
Исходный head: `cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`  
Head сборки на момент проверки: `75901f3fc52a0863a743a881531f0bc193e93891`

## Цель

Сохранить основной организм и интерфейс на Android/Termux без обязательной установки Python 3.11. Исследовательский Python bridge сделан опциональным: отключение research не должно отключать Runtime, UI, gateway или основной API организма.

## Изменения

### Определение мобильного профиля и toolchain

`tools/lib/super-startup.mjs`:
- определяет Termux по `TERMUX_VERSION` или `PREFIX=/data/data/com.termux/...`;
- включает research на настольных ОС по умолчанию и отключает его на Termux;
- поддерживает явные overrides: `NK_DISABLE_RESEARCH_BRIDGE=1` — выключить, `=0` — включить;
- в mobile-профиле разрешает Node `>=22.12.0` и npm `>=10.8.0`, то есть нижнюю границу engines корневого проекта, App и Runtime; desktop продолжает требовать Node major из `.nvmrc` (24.x);
- Python не проверяется и не запускается в обычном mobile-профиле. При явном включении research проверяется Python 3.11 из `.python-version`.

### Запуск

`super-quickstart.mjs`, `super-start.mjs`, `super-dev.mjs`, `super-doctor.mjs` и `super-install.mjs` используют одно правило определения профиля.

В Termux:
- `npm run termux:quickstart` устанавливает зависимости по lockfile, собирает UI, запускает doctor и поднимает проект;
- `npm run termux:start` запускает уже собранный prebuilt-вариант;
- `npm run termux:dev` запускает dev-вариант;
- процессы Python не требуются, если research не включён override-переменной.

Desktop-ветка запуска не переведена на mobile-политику: pin Node 24, Python bridge и прежние команды сохранены.

### Исследовательский endpoint без Python

Добавлен `tools/research-disabled.mjs`:
- `/health` возвращает 200 и явный статус `enabled:false`;
- `/api/research/*` возвращает 503 с кодом `research-bridge-disabled`;
- Runtime API и UI продолжают работать через существующий gateway;
- адаптер не маскирует отсутствующую исследовательскую функцию как успешный ответ.

`tools/super-gateway.mjs` и Vite proxy не дублировались и не менялись: существующая маршрутизация передаёт 503 от адаптера клиенту.

### Зависимости и документация

В `app/package-lock.json` уже присутствуют Android ARM64 optional packages для Rolldown, Tailwind/oxide и LightningCSS; lockfile не заменялся и не перегенерировался. App и Runtime engines допускают Node `>=22.12.0`.

В `package.json` добавлены команды `termux:quickstart`, `termux:start`, `termux:dev`; `test:startup` расширен новым контрактным тестом адаптера.

`docs/PROTOTYPE_QUICKSTART_RU.md` дополнен командами, требованиями и ограничениями mobile-профиля.

## Регрессии и CI

Добавлены проверки:
- определение Termux и поведение overrides;
- Node `22.12.0` / npm `10.8.0+` toolchain boundary;
- Python optional: disabled by default, pinned 3.11 проверяется только при включённом research;
- корректное состояние health endpoint адаптера и HTTP 503 на research routes;
- Termux-политика installer.

GitHub Actions:
- **NK1 clean prototype startup smoke**, run #2368, ID `46457586394`, commit `75901f3fc52a0863a743a881531f0bc193e93891`: `completed / success`.
  - desktop clean install/build/start — success;
  - Termux mobile startup без Python — success;
  - Runtime и UI оставались доступны, research endpoint вернул структурированный HTTP 503;
  - development mode — success;
  - в логе подтверждён маркер `NK1_TERMUX_MOBILE_STARTUP_SMOKE=PASS`.
- **NK1 Super Install Regression**, run #71, ID `46457602998`, тот же commit: `completed / success`.

Первый запуск smoke до исправления дважды экранированного regex в тесте завершился неуспешно. Исправлена только тестовая регулярка; последующий полный run #2368 прошёл.

## Проверка границ и ограничения

- Mobile smoke выполнялся на GitHub Linux runner с установленным `TERMUX_VERSION`, а не на физическом Android-устройстве. Поэтому фактическая ABI-совместимость всех optional ARM64 native modules на конкретном устройстве пока не подтверждена.
- Контракт Node `22.12.0` тестируется unit-тестом; CI-runner использовал свой pinned Node 24.
- Research-модели, PyTorch probes и прочие Python-компоненты остаются отдельным optional профилем; этот проход не переносит их на Android.
- Файлы `app/package-lock.json`, `runtime/neuro-kurisu/package-lock.json`, `app/vite.config.ts` и `tools/super-gateway.mjs` прочитаны как совместимые существующие источники; не изменялись.
- Исходная `workpass70-source` не менялась. PASS17 сохранён только в `revival/assembly`; merge/release не выполнялся.

## Следующий этап

1. Получить подтверждение smoke на реальном Termux устройстве с Android ARM64 и Node 22.12+.
2. Отдельно проверить голосовые/аватарные native dependencies на Android; они не входят в этот mobile-профильный smoke.
3. Продолжить инвентаризацию интеграции App ↔ Runtime ↔ Avatar/Voice ↔ Memory и устранение дублирующих реализаций.
