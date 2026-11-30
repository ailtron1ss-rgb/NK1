# PASS14 — CognitiveHealth canonical envelope persistence

Дата: 2026-11-30  
Ветка сборки: `revival/assembly`  
Предыдущая зафиксированная версия: `8befb16f5d7b2b872dcaa25de1edd19370b6504c`  
PASS14 код-коммит: `21171c159ad4684f2424cb89e7dc86dfa2051e2f`  
Регрессионный тест-коммит: `4f22bc5626404e7bdfcd2393e1336d324056f77e`

## Дефект

CognitiveHealth является одним из пяти владельцев Runtime checkpoint envelope. При этом принятые health inspections и human reviews раньше сохранялись напрямую в sidecar, не выполняя `core.flush()`. При восстановлении, если canonical envelope уже существует, Runtime использует именно его и пропускает загрузку legacy sidecar. Поэтому health observations/reviews, сохранённые после последнего Core envelope, могли отсутствовать после перезапуска.

## Исправление

В `OrganismRuntime.ts` добавлен единый `persistCognitiveHealthState()`:
1. Сначала выполняется `core.flush()`, который включает актуальный CognitiveHealth snapshot в canonical envelope.
2. Если canonical commit не проходит, монитор восстанавливается из предыдущего snapshot, ошибка регистрируется и вызывающему коду возвращается отказ.
3. Только после canonical commit обновляется sidecar.
4. Ошибка sidecar mirror регистрируется отдельно; она не откатывает уже сохранённое canonical состояние.

Использование:
- публичная ручная health inspection;
- review/подтверждение health signal человеком или независимым ревьюером;
- плановая runtime inspection — на прежнем экономном cadence: при новом/recovered signal либо каждый восьмой tick. Частота fsync на каждом мобильном цикле не увеличена.

## Файлы, строки и blob SHA

| Файл | Предыдущий blob SHA | Итоговый blob SHA | Область |
|---|---|---|---|
| `runtime/neuro-kurisu/src/organism/core/OrganismRuntime.ts` | `267121fa933a146e602a79bece1f748b0049bc15` | `60ba17574f56e7e812a0083cd81c7c4079c1ddc9` | 3 714 → 3 760 строк; helper 2290; manual inspection 2320; review 2335; scheduled inspection 2349 |
| `runtime/neuro-kurisu/tests/runtime-checkpoint-envelope-integration-20261129.mjs` | `947e6775094a1fcb07fc90fba2c8bdb920325978` | `651194aa838625dc57a280179fc77625cb1949ab` | 510 → 552 строк; новый тест 511–552 |
| `runtime/neuro-kurisu/src/organism/cognition/CognitiveImmuneSystem.ts` | `1af50c86ab893dd1e4bfad3f6f5717105f57b6f6` | без изменений | прочитан как контракт owner: restore, snapshot, inspectHealth и reviewHealthSignal |

Тест создаёт Runtime с реальным `CognitiveImmuneSystem`, принимает observation, декодирует deflate owner snapshot из сохранённого canonical envelope и сравнивает его с состоянием монитора и sidecar mirror.

## Проверка

- P0 checkpoint integration run #28: `46452757856` — `completed / success` на первом варианте PASS14.
- После добавления проверки `CognitiveHealth.health.lastTick <= coreTick` два тестовых fixture были скорректированы: выполняется реальный Runtime step, а health inspection получает фактический Core tick. Предыдущий отказ на искусственном tick=1 был ожидаемым отказом validator, не дефектом production-кода.
- P0 checkpoint integration run #41: `46454402591` — `completed / success`; это финальный прогон на commit `84b9b684d12e82e1739b5577fb36123f6babfd27`.
- Внутри этого набора успешно завершился шаг `Run Runtime checkpoint integration acceptance`, включая accepted CognitiveHealth persistence и rollback при отказе canonical Core save.

## Статус

- PASS14 код и регрессионный тест сохранены в `revival/assembly`.
- Исходная `workpass70-source` не изменялась.
- Изменения не слиты и не выпущены в release.
