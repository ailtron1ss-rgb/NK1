# BIG PASS 220 — sleep-stage / replay coupling

Дата: 10 декабря 2026
Статус: implemented on an isolated PR branch; exact-head CI pending.

## Что исправлено

Ранее BrainstemArousalSleepScheduler возвращал единый режим `sleep` и общий replay/consolidation scale. Эти сигналы не попадали в реально исполняемый B2507 → B2505 replay path: B2507 ориентировался на `trace.selected.action === 'rest'`, а не на сохранённое состояние brainstem.

Теперь:

1. Brainstem сохраняет отдельные `nrem` и `rem` фазы внутри режима `sleep`.
2. Переходы детерминированы числом полных когнитивных тактов: NREM — 24, REM — 6; следующая фаза начинается только после выдачи последнего полного такта предыдущей. Это внутренняя шкала прототипа, не перевод в реальные минуты и не биологическая модель сна.
3. `memoryReplayScale01` и `consolidationQuota01` различаются по фазам: NREM имеет больший replay budget, REM — более ограниченный.
4. `OrganismCore.feedback()` читает последний сохранённый brainstem frame из канонического состояния и передаёт его существующему B2507ConsolidationScheduler. Frame принимается только при совпадении его tick с исходным decision tick; при запоздалом feedback квота закрывается в ноль, и более новая фаза сна не применяется задним числом к старому действию.
5. B2507 только ограничивает свой исходный budget: никогда не повышает его выше собственного решения; округление квоты направлено вниз, а нечисловая квота закрывает replay. Thermal/low-energy guards сохраняют приоритет и могут обнулить replay.
6. B2505CompositionalReplayComposer остаётся единственным фактическим исполнителем этого replay-контура. Новый memory store или новый параллельный scheduler не добавляется.

## Совместимость и проверка

- Старые brainstem checkpoints без sleep-stage полей восстанавливаются как NREM при активном sleep mode и как wake в остальных режимах.
- Старые вызовы B2507 без новых входов сохраняют прежний budget.
- Регрессионный тест покрывает NREM → REM → NREM, завершение цикла, restart/restore, wake exit, stage-based budget caps, thermal/energy veto и legacy caller compatibility.
- CI дополнительно запускает прежний BIG_PASS_219 test и runtime typecheck.

## Доказательные границы

Это детерминированная вычислительная state machine для прототипа. Она не моделирует EEG, биологические NREM/REM механизмы или субъективный сон; улучшение памяти/обучения должно отдельно подтверждаться holdout/ablation benchmark.


## Typecheck toolchain hardening

Runtime now declares TypeScript 5.9.3 as a pinned development dependency and commits its exact lock entry. Runtime-only CI jobs therefore use semantic `tsc -p tsconfig.clean.json --noEmit` through the existing `typecheck-runtime.mjs` selection order instead of silently falling back to Node syntax stripping. TypeScript version and package integrity are pinned in `package-lock.json`.
