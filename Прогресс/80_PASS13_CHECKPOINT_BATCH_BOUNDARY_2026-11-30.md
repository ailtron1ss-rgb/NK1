# PASS13 — единая граница Runtime batch и Core checkpoint

Дата: 2026-11-30  
Ветка сборки: `revival/assembly`  
Источник кода: `workpass70-source@cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`  
PASS13 checkpoint-коммит: `8befb16f5d7b2b872dcaa25de1edd19370b6504c`

## Что было обнаружено

Runtime checkpoint хранит Core state и пять owner snapshots: World, OpenLoop, CognitiveSpine, RiskAwareRecovery и CognitiveHealth. До PASS13 Core мог начать checkpoint, дождаться асинхронного cursor/snapshot, а новый Runtime batch — войти до завершения canonical save. Это создавало риск смешанного поколения: Core state уже зафиксирован на одном тике, а owner snapshot мог быть снят после начала следующего цикла.

## Что изменено

В `OrganismCore.ts` добавлен общий сериализованный persistence boundary:
- `beginBatch()` входит в границу через единый mutex;
- `endBatch()` закрывает batch внутри той же границы;
- checkpoint выполняется через `checkpointExclusive()` внутри того же mutex;
- решение о checkpoint после `endBatch()` принимается до освобождения границы, сам checkpoint вызывается после освобождения, чтобы не блокировать себя повторно.

В тест `runtime-checkpoint-envelope-integration-20261129.mjs` добавлен сценарий с задержанным journal cursor: новый batch не должен начаться, пока текущий canonical checkpoint ещё собирает owner envelope.

В P25 runtime test harness все Runtime owner sidecars (OpenLoop, CognitiveSpine, RiskAwareRecovery и CognitiveHealth) переведены на отдельные MemoryStateStore. Причина — общий disk sidecar переживал перезапуск harness при новом пустом MemoryStateStore Core и закономерно отклонялся строгой проверкой future owner tick. Synaptic Matrix sidecar оставлен файловым, потому что P25 тест проверяет его реальное восстановление между экземплярами Runtime.

## Файлы, строки и blob SHA

| Файл | Предыдущий blob SHA | Итоговый blob SHA | Область |
|---|---|---|---|
| `runtime/neuro-kurisu/src/organism/core/OrganismCore.ts` | `50df189e7ecdc128697c55e173aec814cf8668df` | `76b8829da34de5219fdd1c6b1b7f6d043d7c9420` | 14 283 → 14 307 строк; mutex field 1304; helper 1947; batch boundary 1960–2004; checkpoint wrapper 2164 |
| `runtime/neuro-kurisu/tests/runtime-checkpoint-envelope-integration-20261129.mjs` | `a281f4da6f032dc88dda8eb54a08118da7df7b51` | `947e6775094a1fcb07fc90fba2c8bdb920325978` | 445 → 510 строк; новый concurrency test 447–510 |
| `runtime/neuro-kurisu/tests/p25-adaptive-synaptic-matrix-runtime.mjs` | `0d73ad5992d5e5fd172db742189fb7d1f6321d7a` | `a391265b9edc89b9c81bb9b95e255906cc2ae114` | четыре owner sidecar зависимости в 113–116 переведены на MemoryStateStore |

Blob SHA — Git blob identifiers. Они не являются SHA-256 исходных файлов.

## Проверка

- P0 checkpoint integration, run #24: `46451714682` — `completed / success`.
- Полный `NK1 Unified organism runtime`, run #4339: `46451714448` — `completed / success`.
- В общем runtime workflow завершены успешно P25 adapter integration, Runtime typecheck, cognitive-cycle, planner, cadence, world-perception, owner restore, continuity и clean organism smoke.
- Целевой тестовый job выполнил шаг install dependencies и Runtime checkpoint integration acceptance со статусом success.

Ошибка промежуточного общего workflow на P25 была вызвана загрязнением sidecar между экземплярами тестового Runtime с разными canonical MemoryStateStore. Изоляция владельцев в тестовом harness исправила источник ошибки; строгая owner-tick защита в production-коде сохранена.

## Статус

- Код и регрессия находятся в `revival/assembly`.
- `workpass70-source` не изменялась.
- Изменения не слиты в исходную ветку и не выпущены в релиз.
- Следующий P0: синхронизация CognitiveHealth owner с canonical envelope — выполнена отдельным PASS14.
