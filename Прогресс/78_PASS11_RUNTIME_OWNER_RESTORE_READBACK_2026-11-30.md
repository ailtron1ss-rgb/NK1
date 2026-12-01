# PASS11 — строгая проверка восстановления владельцев Runtime checkpoint

Дата: 2026-11-30  
Рабочая ветка: `revival/assembly`  
Базовая ветка-источник: `workpass70-source`  
Базовый commit: `cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`  
PASS11 code commit: `abc3329f939fd5e2a45eb8c0ad4710edf18ae234`  
Последний code/test commit на момент фиксации отчёта: `9b52d2d960478a57655b6820c84e8f02aca318ff`

## Результат прохода

Исправлена граница восстановления Runtime checkpoint: после вызова каждого owner restore выполняется точное readback-сравнение фактического состояния с декодированным снимком. При расхождении выбрасывается ошибка с именем владельца, после чего существующий rollback восстанавливает предыдущие owner-снимки.

Production checkpoint дополнительно запрещает cursor OperationalJournal, который не подтверждает `fileSynced === true`. Это проверяет не только наличие метода `cursor()`, но и его фактическую квитанцию синхронизации файла.

Изменения внесены только в изолированную ветку `revival/assembly`. Исходная `workpass70-source` и `main` не менялись.

## Точные изменения и происхождение

| Файл | Источник и исходный blob SHA | Итоговый blob SHA | Изменение |
|---|---|---|---|
| `runtime/neuro-kurisu/src/organism/core/OrganismRuntime.ts` | `workpass70-source@cae8d1b`, `56c818a806613eb6f6891fa24d16d8940fa3775f` | `695ccc473f7d20f8d75b2cacf10334c2f5e8240f` | 3 688 → 3 709 строк; +21 строка |
| `runtime/neuro-kurisu/tests/runtime-checkpoint-envelope-integration-20261129.mjs` | `workpass70-source@cae8d1b`, `7fb6ca09a17035139b4b97ab0e83075a6f76e43a` | `f1a5df0c10b6409dbb01f6a2816cc93ceb61abc5` | 143 → 276 строк; +133 строки |
| `.github/workflows/nk1-runtime-checkpoint-envelope-integration.yml` | `workpass70-source@cae8d1b`, `3cb3306a8114ab2ed4d9936ddda22076bda0b2af` | `015c279982820c6ab600c74b7315890826918c4e` | триггеры push/PR расширены на `revival/assembly` |

Blob SHA выше — идентификаторы Git blob (SHA-1), а не SHA-256 файлов.

### OrganismRuntime.ts

- Строка 2: добавлен `isDeepStrictEqual` из `node:util`.
- Строки 636–643: production требует, чтобы cursor OperationalJournal вернул `fileSynced: true`; иначе checkpoint останавливается с `runtime-checkpoint-operational-journal-not-fsynced`.
- Строки 690–705: после восстановления сравниваются фактические снимки World, OpenLoop, CognitiveSpine, RiskAwareRecovery и, когда он включён и содержит состояние, CognitiveHealth. Несовпадение приводит к `runtime-checkpoint-owner-restore-readback-mismatch:<owner>`.
- Сравнение находится внутри имеющегося try/catch восстановления, поэтому ошибка проходит через уже существующий rollback.

### Регрессионные тесты

В тестовый файл добавлены:
- Строка 7: импорт фабрики `createRuntimeCheckpointEnvelope`, чтобы формировать envelope с корректными hashes/manifest.
- Строки 146–231: четыре семантически повреждённых, но криптографически самосогласованных owner snapshots. Проверяется отклонение при восстановлении:
  - World — переход с недопустимой структурой и отличающимся snapshot.
  - OpenLoop — запись, которую normalizer отбрасывает.
  - CognitiveSpine — невалидный счётчик, который restore заменил бы значением по умолчанию.
  - RiskAwareRecovery — невалидная метрика, которая была бы нормализована.
- Строки 234–276: production cursor с `fileSynced: false` должен быть отклонён до сохранения нового checkpoint.

Workflow запускает существующую команду `test:runtime-checkpoint-envelope-integration` на push и pull request для `workpass70-source` и `revival/assembly`.

## Проверка текущей сборки

Сверка GitHub compare от `workpass70-source` к `revival/assembly` на момент проверки:
- `ahead_by = 4`, `behind_by = 0`;
- ровно 3 изменённых исходных пути;
- `.github/workflows/...yml`: +2 / -2;
- `OrganismRuntime.ts`: +21 / 0;
- integration test: +133 / 0.

Повторное чтение трёх файлов с ветки `revival/assembly` подтвердило итоговые Git blob SHA, указанные выше. Статическая проверка подтверждает наличие:
- import для deep readback;
- сравнения каждого из пяти owner slots;
- production fsync guard;
- четырёх owner-regression случаев;
- production journal fsync regression;
- branch trigger для push и PR.

## Статус исполнения и ограничения

- Код изменён и сохранён в `revival/assembly`.
- Регрессионные тесты добавлены в CI-набор, но локально в этой сессии не запускались.
- GitHub combined commit status на последнем test commit вернул пустой список; успешный CI-run не подтверждён.
- Изменения не слиты в `workpass70-source` и не опубликованы в release.
- Основной архив `gearonone.zip` не присутствует в доступной файловой области этой сессии; доступ к Library отключён. Поэтому этот проход является донорским исправлением runtime persistence из GitHub, а не заявлением о полной пересборке основного проекта из архивного release.

## Следующий шаг

Получить подтверждение CI для ветки `revival/assembly`, затем перейти к следующему P0: проверить атомарность и временную согласованность snapshots пяти владельцев относительно одного Core generation, а также исправление/сверку устаревших sidecar projections. Основной архивный release остаётся первичным источником для дальнейшей интеграции.

## Выдача ZIP и бинарная проверка

GitHub archive endpoint для текущей ветки:
`https://github.com/ailtron1ss-rgb/NK1/archive/refs/heads/revival/assembly.zip`

Браузерная операция подтвердила запуск скачивания архива с именем `NK1-revival-assembly.zip`. Однако байты ZIP не были возвращены в рабочий контейнер. Поэтому ZIP CRC, центральный каталог и SHA-256 самого архива здесь не проверены. Не считать запуск скачивания подтверждением побайтной целостности архива.

Повторная проверка содержимого GitHub-ветки выполнена по отдельным файлам: runtime, тест, workflow, отчёт и CSV повторно считаны с `revival/assembly`; итоговые Git blob SHA совпали. Сравнение после добавления PASS11-учёта: 6 коммитов вперёд, 0 назад, 5 изменённых путей. Это проверка содержимого Git tree на стороне GitHub, не локальная проверка скачанного ZIP.
