# PASS16 — production directory fsync по умолчанию для файловых хранилищ

Дата: 2026-11-30  
Ветка сборки: `revival/assembly`  
Итоговый commit: `84b9b684d12e82e1739b5577fb36123f6babfd27`

## Найденный разрыв

PASS12 уже требовал `fileSynced === true` и `directorySynced === true` при создании Runtime checkpoint. Но два более низких persistence слоя имели отдельные настройки:
- `FileStateStore` разрешал best-effort parent directory fsync по умолчанию;
- `OperationalJournal` включал строгий directory fsync только при `strictDirectoryFsync: true`.

Это оставляло путь, при котором приложение работало в production, но caller явно передавал `strictDirectoryFsync: false`; rename мог пройти без подтверждения сохранности directory entry, а запись учитывалась как durable.

## Изменения

Теперь обе реализации безусловно включают strict directory fsync при `NODE_ENV === 'production'`:
- `FileStateStore`: production принудительно включает strict даже при явном `false`; за пределами production сохраняется существующая настройка через опцию и `NEURO_STRICT_FSYNC`.
- `OperationalJournal`: то же правило для журнала. Ошибка directory fsync поднимается вызывающему коду; метрики successful writes не продвигаются.

Существующие файловые и журналирующие алгоритмы, ротация, backup порядок и формат payload не менялись.

## Тесты (сначала RED, затем GREEN)

В каждый набор до production изменения добавлен сценарий с:
- `NODE_ENV=production`;
- явным `strictDirectoryFsync: false`;
- инъекцией ошибки directory fsync;
- проверкой fail-closed и отсутствия ложной метрики успешной записи.

RED наблюдался для OperationalJournal:
- run #63 `46454311813` на коде до исправления завершился ошибкой утверждения `false !== true`: production-конструктор действительно принял opt-out.

После изменения production-конструкторов:
- N.E.K.O. operational journal durability, run #64 `46454401948` — success.
- NK1 Strict directory fsync persistence, run #24 `46454402037` — success.
- NK1 File State Recovery, run #37 `46454401375` — success.
- Runtime checkpoint integration, run #41 `46454402591` — success.

По FileStateStore красный прогон отдельного workflow на исходном коде не зафиксирован; его тест прошёл на исправленном варианте.

## Файлы, blob SHA и строки

| Файл | Предыдущий blob SHA | Итоговый blob SHA | Строки после |
|---|---|---|---:|
| `runtime/neuro-kurisu/src/organism/persistence/FileStateStore.ts` | `7d44951a9091762e38519d1a81954d27bc1c7a51` | `6835d63753453fa1b1a3b5f4de781b3e7d68e281` | 262 |
| `runtime/neuro-kurisu/tests/pass17-file-state-codec.mjs` | `f150967c7d0c43286b92f54e923c8082dc70b9a9` | `2375ca70778f0b3ae92e6d5ba7eb4d22893eca9f` | 177 |
| `runtime/neuro-kurisu/src/organism/persistence/OperationalJournal.ts` | `b1b226bac8a293153375beff10e18115bf68dad8` | `4966ab7f6405e7baefd068c04b07b43726c0c36b` | 214 |
| `runtime/neuro-kurisu/tests/operational-journal-durability.mjs` | `59c47287d2f540dde294c4e63a5342ec70f09257` | `44408e402a14790a9928363e06a432388a1e9ae3` | 126 |

## Статус

- Оба production persistence слоя fail-closed.
- Target test suites, file recovery и checkpoint integration прошли на GitHub Actions.
- Полный `NK1 Unified organism runtime`, run #4350, ещё выполняется на момент фиксации.
- Все изменения на `revival/assembly`; исходная ветка не изменена, merge/release не выполнялся.
