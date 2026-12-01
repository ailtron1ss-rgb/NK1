# PASS19–PASS22 — P0 reconstruction: restore, shutdown, typecheck, ActionGateway

Дата: 2026-12-01  
Проект: NK1 / Neuro Kurisu / «Возрождение»  
Рабочая ветка: `revival/assembly`  
Исходная ветка: `workpass70-source` — без прямых изменений  
Проверенный implementation HEAD перед записью этого отчёта: `92caa3dec05a0711a7327530baaae7fb92c25b89`

## Итог прохода

За один реконструкционный проход закрыты четыре ранее зарегистрированных дефекта и один новый дефект, найденный при углублённом тестировании:

1. CognitiveHealth после JSON round-trip больше не создаёт лишние optional-поля со значением `undefined`; canonical snapshot и restored snapshot совпадают.
2. HTTP server больше не завершает процесс поверх незавершённого Runtime stop: HTTP drain → temporal session close → await Runtime stop/durability → lock release → process exit.
3. Runtime получил собственный закреплённый TypeScript compiler `5.9.3`; семантический `tsc` теперь запускается в runtime CI через его собственный lockfile и больше не маркируется как DEGRADED.
4. ActionGateway относит неизвестный по категории mutating tool к `system` approval по мутационным словам, не позволяя opaque ID и `destructive:false` обойти approval. Read-only preview с idempotency key по-прежнему не требует approval.
5. Исправлен пропущенный аргумент `decisionLinkedExternalPostcondition` в обычном пути первого tool outcome. Проверенное внешнее постусловие теперь связывается с точным pending decision и доходит до temporal-credit/reafference.

Всё сохранено в `revival/assembly`; ни один из этих изменений не сливался в `workpass70-source` или main.

---

## PASS19 — CognitiveHealth JSON-canonical restore

**Дефект.** `CognitiveImmuneSystem.restoreHealth()` добавлял к восстановленному объекту отсутствовавшие в JSON поля со значением `undefined`: `recoveredAt`, `review.evidenceRef`, event `reviewer/evidenceRef`. Строгий Runtime owner readback корректно отклонял этот snapshot как изменившийся.

**Исправление.** Restore и event/review construction теперь добавляют optional properties условно. Отсутствующее JSON-поле остаётся отсутствующим; проверка readback не ослаблялась.

Файл:
- `runtime/neuro-kurisu/src/organism/cognition/CognitiveImmuneSystem.ts`: строки около 128–172 (restoreHealth), 367 (appendEvent), 453 (reviewHealthSignal).
- Регрессионный файл: `runtime/neuro-kurisu/tests/cognitive-health-runtime-integration.mjs`.

Проверка:
- До исправления: P0 CognitiveHealth Runtime workflow run #944 завершался failure на round-trip snapshot equality.
- После исправления: run #946 (`46646466847`) — `completed / success`.
- На последующем runtime-lock compiler commit тот же профильный workflow повторно прошёл с `TYPECHECK=PASS compiler=runtime-lock`.

## PASS20 — graceful server shutdown и durability receipt

**Дефект.** Server подавлял ошибку `runtime.flush()`, вызывал `runtime.stop()` без await, освобождал lock и завершал процесс с exit code 0 независимо от фактического результата остановки.

**Исправление.**
1. Сначала прекращается приём новых HTTP-запросов.
2. Активным запросам даётся ограниченное время на завершение; при timeout соединения закрываются, а shutdown отмечается как partial.
3. Temporal session закрывается с ожиданием.
4. `runtime.stop()` полностью ожидается; его ошибка не маскируется.
5. Process lock освобождается только после завершения Runtime stop.
6. Маркер `SERVER_SHUTDOWN_DURABLE=PASS` и exit code 0 выставляются только при отсутствии ошибок. При partial shutdown процесс завершается с ненулевым кодом.

Файлы:
- `runtime/neuro-kurisu/src/server/server.mjs`: shutdown block около строк 2970–3045.
- `runtime/neuro-kurisu/tests/server-smoke.mjs`: graceful exit deadline 12 s, запрет SIGKILL, обязательный durable marker.
- `.github/workflows/nk1-runtime-stop-durability-receipt.yml`: push coverage для `revival/assembly`, server smoke добавлен в обязательную последовательность.

Проверка:
- Старый server smoke без durable marker: run #73 — failure (RED).
- Новый server shutdown: run #74 (`46646474693`) — `completed / success`.
- Внутри workflow прошли Runtime stop durability, Core/watchdog regressions и server-smoke.

## PASS21 — semantic TypeScript вместо DEGRADED

**Дефект.** Runtime CI устанавливал только runtime lockfile, в котором отсутствовал TypeScript. `typecheck-runtime.mjs` поэтому мог выполнить только синтаксический strip-types путь и напечатать `TYPECHECK=DEGRADED`, несмотря на зелёный статус job.

**Исправление.**
- `typescript@5.9.3` добавлен в `runtime/neuro-kurisu/package.json` как devDependency.
- Точная версия, registry URL и integrity взяты из уже существовавшего App lock entry и добавлены в `runtime/neuro-kurisu/package-lock.json`.
- CognitiveHealth, shutdown и security workflows отслеживают оба Runtime package manifest/lockfile.

Проверка:
- Промежуточный run после изменения package.json до lockfile падал на корректном `npm ci` lock mismatch; последовательность была исправлена обновлением lockfile и триггеров.
- Run #946 и run #76 после выравнивания manifest/lockfile: `TYPECHECK=PASS mode=tsc compiler=runtime-lock`.
- Финальная ActionGateway security workflow #32 также завершилась с semantic typecheck PASS.

## PASS22 — ActionGateway fail-closed approval и точный temporal reafference

### 22.1. Approval для opaque mutation

**Дефект.** Зарегистрированный tool с `destructive:false`, opaque/provider ID и mutating capability вроде `catalog.write` мог получить `permissionClass=null`. Durable idempotency key сам по себе не является approval ticket.

**Исправление.** После сохранения более конкретных permission classes (web/device/filesystem/code/self-modification/system) оставшиеся mutating action tokens переводят неизвестную категорию в `system`. Среди распознаваемых мутационных глаголов: write/update/delete/commit/publish/execute и другие. Read-only preview сохраняет отсутствие approval, даже если требует idempotency key.

Тесты:
- `runtime/neuro-kurisu/tests/workpass53-action-approval-boundary.mjs`: opaque `vendor.bridge.commit`, `catalog.update`, отказ без approval ticket и успешное выполнение после system approval.
- `runtime/neuro-kurisu/tests/action-gateway-idempotency-workpass37.mjs`: фикстуры idempotency используют нейтральную `test` capability и не маскируются под реальные write-tools.

### 22.2. Точный pending decision и causal reafference

**Дефект.** В первом normal completion path `OrganismCore.finalizeToolOutcome()` вызывал `integrateVerifiedToolObservation(..., false)` и не передавал `decisionLinkedExternalPostcondition`. Reconciliation/revision path передавал этот флаг правильно. Поэтому exact verifier binding существовал, но обычный внешний outcome не получал точный `decisionId` на входе temporal-credit integration.

**Исправление.** Нормальный путь первого outcome теперь передаёт тот же exact decision-bound флаг в `integrateVerifiedToolObservation`. Сопоставление по приблизительному времени/идентификатору не добавлялось; WeakMap trusted verifier binding и точные toolId/executionId/decisionId/input checks сохранены.

Файлы:
- `runtime/neuro-kurisu/src/organism/system/ActionGateway.ts`: inference мутационных permission tokens около блока `inferPermissionClass`.
- `runtime/neuro-kurisu/src/organism/core/OrganismCore.ts`: обычный first-outcome вызов `integrateVerifiedToolObservation(..., decisionLinkedExternalPostcondition)` около строки 13540.
- `runtime/neuro-kurisu/tests/action-gateway-idempotency-workpass37.mjs`: exact pending-decision external reafference regression.
- `runtime/neuro-kurisu/tests/workpass53-action-approval-boundary.mjs`: missing-ticket gate.
- `.github/workflows/nk1-security-governance-hardening.yml`: ActionGateway approval и idempotency suites идут в одном workflow для assembly.

Проверка:
- До исправления ActionGateway suite показывал 11/13: completion receipt и exact decision reafference падали.
- После исправления run #32 (`46649534778`) — `completed / success`: 28 approval-boundary cases, 15 N.E.K.O. plugin-manifest cases, 13 ActionGateway idempotency/reafference cases, semantic typecheck PASS.

---

## CI evidence этого прохода

| Область | Workflow run | Результат |
|---|---:|---|
| CognitiveHealth round-trip restore | #946 / `46646466847` | PASS |
| Server durable shutdown | #76 / `46646474693` | PASS |
| ActionGateway approval + exact reafference + idempotency | #32 / `46649534778` | PASS |
| Runtime compiler | включён в #946, #76, #32 | `TYPECHECK=PASS compiler=runtime-lock` |

Итоговый implementation source HEAD перед добавлением этого документа: `92caa3dec05a0711a7327530baaae7fb92c25b89`.

## Измеримый прогресс

В предыдущем чат-отчёте было 60 сгруппированных пунктов. Машиночитаемый реестр `FULL_REPOSITORY_AUDIT_FINDINGS_2026-12-01.csv` содержит 43 уникальные записи; несколько текстовых пунктов были детализацией одной и той же finding. Для процента закрытия использую уникальные записи, а не повторные формулировки. В этом проходе:
- закрыты 4 ранее зарегистрированных finding: F-001, F-002, F-003 и F-009;
- при повторном прогоне закрыт ещё один отдельно зарегистрированный causal-reafference finding F-044.

Текущая закрытая часть audit registry: **5 из 44 = 11.4%**. Критические P0: **3 из 5 = 60%** закрыты. Это процент закрытия реестра проблем, а не утверждение, что проект в целом уже готов на 11.4% или на 60%.

## Что остаётся незакрытым

P0:
- Release/license readiness: 116 ошибок последнего аудита; юридический допуск не пройден.
- Полнота исходников: архив `gearonone.zip` от 19 ноября не был материализован в этой рабочей среде, поэтому его ветки и релиз ещё не интегрированы в эту сборку.

P1/P2:
- 62 orphan candidates ещё не прошли семантический triage.
- 225 тестовых кандидатов требуют классификации и привязки к test entrypoints.
- 114 тестовых файлов остаются вне package/workflow mapping.
- Runtime write-handler coverage / единая mutation queue остаётся незавершённой областью.
- Avatar 3D, rig/secondary physics, TTS/STT и аппаратная Android приёмка не завершены.
- Durable delivery/outbox и social delivery не закрыты.
- Self-development/source admission/approval остаются частично исследовательскими и не слитыми.

## Граница источника и безопасность сборки

PASS19–22 изменяли только конкретные исходные файлы и workflow/test harness, необходимые для описанных дефектов. Массовое копирование веток, удаление дублей и перенос не выполнялись. Удаление дубликатов остаётся отдельной операцией после сравнения семантики, связей, тестов и provenance. Исходная `workpass70-source` не менялась; merge/release не выполнялся.
