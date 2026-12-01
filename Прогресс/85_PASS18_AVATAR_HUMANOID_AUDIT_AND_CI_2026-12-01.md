# PASS18 — Avatar humanoid / secondary-bone audit и повторное закрытие CI

Дата: 2026-12-01  
Ветка сборки: `revival/assembly`  
Исходная ветка: `workpass70-source`  
Исходный head: `cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`  
Code head PASS18 (проверен CI): `57cfb7383aa8948a63a4f6aa9cc671e8ec03bd7b`  
Последний head ветки после записи отчётов: `fc4bfea21ae78540cb0082974a1d7ef2802a821c`

## Дефект, подтверждённый красным прогоном

На предшествующем head `c1b804210b0e355445a3de646b772defdbcae219` workflow `NK1 avatar neuroadaptive secondary dynamics`, run #216 (`46460458339`), завершился failure: 75/76 тестов прошли. Один новый тест `primary humanoid limb bones are not reported as unclassified secondary bones` падал на `undefined !== 19`: интерфейс audit не возвращал количество primary humanoid bones, а limbs попадали в unclassified count.

Это был дефект контракта production audit, а не причина ослаблять проверку.

## Исправление

В `app/src/components/avatar/avatarSecondaryAssetAudit.ts`:
- подключён общий `auditHumanoidRig()` из `vrmHumanoidRigAudit.ts`;
- кости собираются по ID вместе с доступными parent-связями;
- primary humanoid aliases распознаются тем же resolver, что используется отдельным VRM/GLB rig audit;
- primary rig ID исключаются из списка вторичных/неизвестных костей;
- добавлено поле `primaryHumanoidBoneCount`;
- `unclassifiedBoneCount` больше не включает распознанные primary humanoid кости.

Secondary hair/garment/sleeve/neural-fiber classification не менялась. Схема остаётся version 1 с аддитивным полем.

## Файл, строки, происхождение

| Файл | Предыдущий blob SHA | Итоговый blob SHA | Строки |
|---|---|---|---:|
| `app/src/components/avatar/avatarSecondaryAssetAudit.ts` | `b955b1da54e323e3cbc7194cacc8e64c15505152` | `0a441c65cc6b11c83ba6129884dba3d81d89e98e` | 428 → 464 |

Точные точки:
- import общего resolver — строка 6;
- поле `primaryHumanoidBoneCount` в публичном результате — строка 66;
- сборка primary rig по ID и parent links — 314–327;
- подсчёт primary IDs — 333;
- выдача поля и расчёт unclassified count — 359–361.

Повторно прочитаны, без изменения:
- `app/src/components/avatar/vrmHumanoidRigAudit.ts`, blob `717855e6c96d1edc608a2f10519e46e91cd8fe82`, 323 строки;
- `app/scripts/avatar-secondary-asset-audit.test.mjs`, blob `7c19ea9db52a54b8c91e6c6a606d810f2d122948`, 259 строк.

Красный тест был добавлен предыдущим commit `db435a35ce4e274dfc2b224533a63acb247ded97`; его assertions не удалялись и не ослаблялись.

## Проверки на PASS18 head

- Avatar secondary dynamics, run #217: `46584778017` — `completed / success`.
  - asset/dynamics test suite — success;
  - App TypeScript check — success;
  - App development-mode production bundle — success.
- Unified organism runtime, run #4378: `46584780902` — `completed / success`.
  - P25, Runtime typecheck, cognitive cycle, cadence, memory, planner, world, owner restore, personality/identity and final Runtime smoke — success.
- Clean prototype startup smoke, run #2375: `46584777851` — `completed / success`.
  - desktop clean startup — success;
  - Termux mobile profile without Python — success;
  - development mode — success.
- P0 checkpoint integration, run #69: `46584778362` — `completed / success`.
- Runtime Wiring Census, run #325: `46584778344` — `completed / success`.
  - canonicalModules=712;
  - connected=650;
  - knownOrphans=64;
  - newOrphans=0;
  - resolved=2;
  - strict check — PASS.

- **NK1 full application UI browser smoke**, run #671 (`46584778574`): `completed / success`.
  - App и Runtime dependencies, Chromium, запуск полного prototype и загрузка скриншотов/отчёта — success;
  - маркеры `NK1_FULL_APP_UI_BROWSER_SMOKE=PASS` и `NK1_AVATAR_3D_WEBGL_SMOKE=PASS`;
  - 53 проверки для desktop (1440×1000) и mobile (390×844);
  - page errors, console errors, shader errors, failed requests/responses — 0; WebGL `glError=0`;
  - оговорка: отчёт выставил `visualCompletionVerified=false`. Поэтому успешный browser smoke не равен подтверждению полной визуальной завершённости/безупречной компоновки.

## Текущее состояние сборки

- На проверенном code head `57cfb7383aa8948a63a4f6aa9cc671e8ec03bd7b` все перечисленные целевые workflows завершились success.
- После добавления PASS18 отчёта и ledger текущий branch head: `fc4bfea21ae78540cb0082974a1d7ef2802a821c`.
- `revival/assembly` впереди `workpass70-source` на 64 commit, позади на 0; compare показывает 50 изменённых путей.
- PR #1246 остаётся open/draft, mergeable; не слит.
- `workpass70-source` не изменялась.
- Release не создан.

## Источники и оставшиеся границы

PASS18 опирается на GitHub branch `revival/assembly`. Фактический бинарный `gearonone.zip` в этом проходе не анализировался: Files list/search текущего разговора вернули пустой результат и не предоставили file_id/bytes. Это не доказывает отсутствия файла в личной Library, но из доступной здесь файловой поверхности получить его не удалось. Поэтому нельзя считать завершённой инвентаризацию первичного архива от 19 ноября и полную дедупликацию по этому источнику.

Полный проект целиком ещё не объявляется завершённым: текущий census фиксирует 64 известных orphan-модуля, которые требуют анализа по одному, а не массового удаления. Реальный физический Android/Termux smoke не запускался; CI имитировал Termux-переменные на Linux runner.

## Следующий проход

1. Закрыть UI browser smoke #671 и записать его конечный результат.
2. Разобрать orphan surface: 64 известные orphan-модуля, определить какие нужны и куда должны подключаться.
3. Получить доступные байты исходного `gearonone.zip`, сверить Release и ветки с текущим commit, затем начать отдельную пофайловую инвентаризацию архива.
