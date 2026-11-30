# WORKPASS78 — исправление долговечности shutdown

Дата: 2026-11-30
Проект: NeuroCore / NK1
Канонический источник: `ailtron1ss-rgb/NK1`
Базовая ветка: `workpass70-source`
Базовый commit: `9f609c8523dc87497c3729befd85b100c71bcc2d`
Базовый tree: `9ef11997e1da30a7dc8f77c855011516601244d1`
Рабочая ветка: `workpass78-shutdown-durability-2026-11-30`

## 1. Границы и сохранность

Работа сделана на отдельной ветке, созданной от точного HEAD `workpass70-source`. Исходные `main` и `workpass70-source` не изменялись. Это не merge и не замена базовой ветки.

Ранее загруженный ZIP `Neuro_Kurisu_WORKPASS70_2026-10-19.zip` не совпадает с Git-деревом базовой ветки по нескольким ключевым blob ID (README, root package.json, server.mjs, OrganismRuntime.ts, OrganismCore.ts). Поэтому он не используется как источник для создания обновлённого архива этой ветки и не может считаться полной заменой текущего Git-состояния.

Полная recursive Git tree inventory для базового commit получена без усечения:
- blob-файлы: 10 827;
- tree-каталоги: 924;
- всего узлов: 11 751;
- суммарный объявленный размер blob-файлов: 294 041 250 байт.
Это 100% инвентаризация tracked paths, Git blob IDs и размеров. Это **не** ручное чтение каждого содержимого и **не** индивидуальный SHA-256 аудит локального checkout.

## 2. Дефект

В `runtime/neuro-kurisu/src/server/server.mjs` прежний обработчик SIGINT/SIGTERM:
1. закрывал временную temporal session;
2. вызывал `runtime.flush()`;
3. запускал `runtime.stop()` без `await`;
4. освобождал process lock;
5. завершал HTTP-сервер и процесс с кодом 0.

В `OrganismRuntime.stop()` уже реализована отдельная durability boundary: drain очередей и scheduler, финальный Core flush, persistence Cognitive Spine и Risk-Aware Recovery, forced world checkpoint, flush/close Continuity Ledger, durable/partial receipt. Метод выбрасывает ошибку, если итоговая долговечность не подтверждена.

Поскольку сервер не ожидал Promise от `runtime.stop()`, финальное сохранение могло продолжаться уже после освобождения lock или быть прервано завершением процесса. Кроме того, ошибки остановки терялись и процесс мог завершиться с успешным кодом.

## 3. Исправление

Добавлен `runtime/neuro-kurisu/src/server/shutdown-coordinator.mjs`.

Координатор последовательно и с обязательным await выполняет:
1. закрытие temporal session (только если runtimeReady);
2. `runtime.flush()` — сохраняет отдельные runtime stores, в том числе Open Loop sidecar;
3. `runtime.stop()` — выполняет основной durability boundary и закрывает ledger;
4. `lock.release()` — только после завершения предыдущих асинхронных этапов.

Каждый этап изолирован: ошибка не пропускает следующие очистные обязательства. Результат содержит список этапов, завершившихся с ошибкой.

В `server.mjs`:
- подключён координатор;
- stop больше не запускается fire-and-forget;
- сервер перестаёт принимать новые соединения во время shutdown;
- ошибки каждого этапа журналируются и устанавливают ненулевой exit code;
- deadline graceful shutdown составляет 30 секунд, по истечении процесс завершается с code 1;
- при ошибке runtime init ненулевой exit code устанавливается **до** вызова shutdown, а не после него.

Два flush-этапа намеренно сохранены: `runtime.flush()` сохраняет runtime stores/sidecars, тогда как `runtime.stop()` выполняет отдельные финальные core/world/ledger durability обязательства. Удаление первого без переноса open-loop persistence было бы потерей поведения.

## 4. Проверки

Новый тест `tests/server-shutdown-coordinator.mjs` проверяет:
- lock остаётся удержанным, пока отложенный `runtime.stop()` не завершится;
- порядок: temporal close → flush → stop → lock release;
- сбой temporal close не пропускает flush/stop/release;
- сбой flush не пропускает stop/release;
- сбой stop всё равно приводит к попытке release;
- сбой release возвращается как failure;
- при runtimeReady=false temporal close не запускается, но flush/stop/release выполняются.

Существующий `tests/runtime-stop-durability-20261127.mjs` покрывает внутренние durability receipts и сбои persistence obligations самого `OrganismRuntime.stop()`.

GitHub Actions workflow `.github/workflows/runtime-shutdown-durability.yml` запускает новый тест, существующий stop durability suite и syntax check сервера. Workflow также создаёт полный tracked-source ZIP именно из проверяемого PR-head commit и загружает его вместе с SHA-256 sidecar как artifact `NeuroCore-WORKPASS78-FULL` с retention 7 дней.

На момент создания этого документа GitHub CI ещё не запускался: workflow запускается после открытия PR в `workpass70-source`. Пока нет результата CI, статус тестов ветки — PENDING, не PASS.

## 5. Учёт просмотра и проценты

Полная структура репозитория (Git tree metadata): 10 827/10 827 blob entries = 100%.

Для пяти файлов узкого shutdown-среза известна общая длина 6 931 строка:
- `server.mjs`: 3 010 строк; вручную изучены импорты и shutdown/startup-exit диапазон, а не весь файл;
- `OrganismRuntime.ts`: 3 586 строк; изучены init-контекст и полная реализация stop (не весь файл);
- существующий `runtime-stop-durability-20261127.mjs`: 217 строк, прочитан полностью;
- новый `shutdown-coordinator.mjs`: 33 строки, прочитан полностью;
- новый `server-shutdown-coordinator.mjs`: 85 строк, прочитан полностью.

Зафиксированный объём просмотренных строк в этом focus set — 731/6 931 = 10,5%. Это процент только пяти файлов текущего узкого участка, не всего проекта. Большие server/runtime файлы остаются PARTIAL.

Процент полной работоспособности NeuroCore не заявляется: одна исправленная lifecycle-гонка не доказывает готовность всего организма.

## 6. Состав ветки

- `runtime/neuro-kurisu/src/server/shutdown-coordinator.mjs` — новый координатор;
- `runtime/neuro-kurisu/tests/server-shutdown-coordinator.mjs` — регрессия порядка shutdown;
- `runtime/neuro-kurisu/src/server/server.mjs` — интеграция и исправленный exit lifecycle;
- `.github/workflows/runtime-shutdown-durability.yml` — CI + сборка полного ZIP + SHA-256;
- `docs/maintenance/WORKPASS78_SHUTDOWN_DURABILITY_REPORT.md` — этот отчёт;
- `docs/maintenance/WORKPASS78_PROGRESS_LEDGER.json` — машиночитаемый прогресс.

Версии приложения/схемы и зависимости не менялись. Удалений исходных файлов нет.
