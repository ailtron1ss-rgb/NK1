# PASS15 — согласование tick CognitiveHealth с поколением Core

Дата: 2026-11-30  
Ветка сборки: `revival/assembly`  
База перед проходом: `ecedd3af763910d35869e0fcc25a8159e9fcce60`  
Итоговый проверенный commit: `84b9b684d12e82e1739b5577fb36123f6babfd27`

## Дефект

В Runtime checkpoint envelope уже проверялись owner ticks World, CognitiveSpine и RiskAwareRecovery относительно `coreTick`. CognitiveHealth являлся пятым владельцем, но его `health.lastTick` не участвовал в проверке. Hash-valid snapshot здоровья из будущего мог попасть в envelope с более ранним Core tick.

## Исправление

В `RuntimeCheckpointEnvelope.ts` функция `ownerTickAheadOfCore()` дополнена проверкой:
- owner `cognitiveHealth`;
- поле `health.lastTick`;
- отказ, когда `lastTick > coreTick`.

Отставание owner tick допустимо. Запрещается только состояние, произведённое позже Core generation.

В тест `runtime-checkpoint-envelope-integration-20261129.mjs` добавлен future-tick case для CognitiveHealth. Seed runtime получает реальный `CognitiveImmuneSystem`; тест изменяет только декодированный health owner snapshot и повторно создаёт envelope через production factory.

Попутно исправлены две PASS14 fixture:
- до health inspection тест выполняет реальный Runtime step;
- inspection использует фактический `runtime.core.snapshot().state.tick`, а не искусственный tick=1.
Изначальный отказ на tick=1 был корректным срабатыванием новой проверки, а не дефектом production-кода.

## Файлы и происхождение

| Файл | Текущий blob SHA | Строки | Состояние |
|---|---|---:|---|
| `runtime/neuro-kurisu/src/organism/system/RuntimeCheckpointEnvelope.ts` | `2d9aba117e1e687f43e7e95a0a2f8dce283bb574` | 294 | изменён, owner future tick guard для CognitiveHealth |
| `runtime/neuro-kurisu/tests/runtime-checkpoint-envelope-integration-20261129.mjs` | `7f4a432199d8d28231d6d02158225adff5042174` | 615 | future-tick CognitiveHealth case и исправленные health fixtures |

`CognitiveImmuneSystem.ts` повторно не редактировался: использован существующий контракт snapshot/restore и проверка его `health.lastTick`.

## Проверка

- P0 Runtime checkpoint integration, run #41: `46454402591` — `completed / success`.
- Шаг `Run Runtime checkpoint integration acceptance`: success.
- В том же наборе проходят проверки owner semantic restore, production fsync, owner tick generation, restore generation, batch/checkpoint exclusion, CognitiveHealth canonical commit и rollback.
- Полный `NK1 Unified organism runtime`, run #4350: на момент записи отчёта ещё выполняется; итог не объявляется.

## Статус

- Изменения сохранены в `revival/assembly`.
- `workpass70-source` не изменялась.
- Не слито, не выпущено в release.
