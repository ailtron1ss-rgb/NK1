# PASS12 — Production checkpoint: обязательный directory fsync

Дата: 2026-11-30  
Ветка: `revival/assembly`  
База этого прохода: `8155b97cf363d2105ce145fc104658d723f9fdc6`  
Изолированная ветка-источник: `workpass70-source` — без изменений.

## Найденный дефект

`OperationalJournal.readCursorInternal()` синхронизирует файл журнала, затем вызывает `syncDirectory()`. При отключённом `strictDirectoryFsync` ошибка открытия/синхронизации каталога возвращается как `directorySynced: false`, а не выбрасывается.

До PASS12 production-проверка в `OrganismRuntime.runtimeCheckpointOwnerSnapshots()` требовала только `fileSynced === true`. Поэтому checkpoint мог приниматься при `fileSynced: true` и `directorySynced: false`: содержимое файла было сброшено, но сохранность имени файла/изменения каталога не была подтверждена.

Исходный источник поведения: `runtime/neuro-kurisu/src/organism/persistence/OperationalJournal.ts`, blob SHA `b1b226bac8a293153375beff10e18115bf68dad8`. Сам OperationalJournal не менялся.

## Исправление

В production теперь обязательны оба подтверждения:
- `fileSynced === true`;
- `directorySynced === true`.

При отсутствии второго подтверждения выбрасывается `runtime-checkpoint-operational-journal-directory-not-fsynced`. Вне production прежний режим разработки и тестовый stub не меняется.

Добавлен регрессионный сценарий с намеренно противоречивой квитанцией `fileSynced: true`, `directorySynced: false`. Проверяется отказ production checkpoint.

## Изменённые файлы и происхождение

| Файл | Предыдущий blob SHA | Новый blob SHA | Строки |
|---|---|---|---:|
| `runtime/neuro-kurisu/src/organism/core/OrganismRuntime.ts` | `695ccc473f7d20f8d75b2cacf10334c2f5e8240f` | `267121fa933a146e602a79bece1f748b0049bc15` | 3 709 → 3 714 (+5) |
| `runtime/neuro-kurisu/tests/runtime-checkpoint-envelope-integration-20261129.mjs` | `f1a5df0c10b6409dbb01f6a2816cc93ceb61abc5` | `35ba4a1b0d0c02bdc0813d3aff074e3a74d62908` | 276 → 320 (+44) |

Изменённые исходники взяты из `revival/assembly`, происходящей от `workpass70-source@cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`. Изменения PASS12 не копируют сторонние файлы и не заменяют исходные файлы проекта целиком без точечного анализа: изменены только две указанные области.

Workflow `.github/workflows/nk1-runtime-checkpoint-envelope-integration.yml` уже включает push/PR для `revival/assembly` и оба изменённых пути; workflow не дублировался и не менялся.

## Статус проверки

- Изменения записаны в изолированную ветку.
- Повторное чтение GitHub-файлов и сверка blob SHA выполнены после записи.
- GitHub Actions workflow `NK1 P0 runtime checkpoint envelope integration`, run #12 (`46429527466`), завершился со статусом `completed / success`.
- Единственная job `runtime-checkpoint-envelope` завершена успешно; включая шаги установки locked dependencies и `Run Runtime checkpoint integration acceptance`.
- Это подтверждение выполнения набора на GitHub runner, а не локального прогона в Termux.
- Изменения не слиты в исходную ветку и не выпущены в релиз.

## Граница источника

Этот проход продолжает анализ GitHub-ветки. Последний архивный файл, на который ссылается пользователь, в доступной области вложений этой сессии не отображается; архив не заменялся другим ZIP и не объявлялся проверенным. После получения доступа к его байтам архивный релиз остаётся приоритетным источником для сборки и сверки донорских изменений.
