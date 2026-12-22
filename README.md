# Първа Лъжичка

Дневник за захранването на бебето. Родителят въвежда всяка нова храна и
реакцията на детето; приложението показва кои храни са въведени, от каква
възраст са подходящи и как е реагирало бебето.

Разпространява се като Android приложение в Google Play
(`bg.parva.lazhichka.app`) и като уеб приложение на
https://zahranvanebg2026.web.app

---

## Стек

Чист JavaScript в един HTML файл. Без фреймуърк, без build стъпка, без нито
една външна зависимост — няма `<script src="https://...">`.

| Файл | Какво е |
|---|---|
| `index.html` | Цялото приложение — разметка, стилове и ~87 функции |
| `sw.js` | Service worker |
| `manifest.json` | PWA манифест |
| `privacy-policy.html` | Декларация за поверителност |
| `.well-known/assetlinks.json` | Digital Asset Links за TWA — виж по-долу |
| `firebase.json`, `.firebaserc` | Firebase Hosting |
| `icon-*.png`, `feature-graphic.png`, `play-store-screenshots/` | Активи за Магазина |

Редактираш `index.html`, деплойваш, готово.

## Данни

Всичко живее в `localStorage` на устройството. Няма база, няма акаунти, няма
сървърно съхранение. Данните се губят при деинсталиране — няма как да бъдат
възстановени.

| Ключ | Съдържание |
|---|---|
| `bb_babies` | Профили на бебетата |
| `bb_active_baby` | Кое бебе е избрано |
| `bb_onboarding_done` | Минат ли е началният екран |
| `bb_pro_until` | Реалната дата на изтичане на абонамента от Google (ms) |
| `bb_pro_renew` | `1`, ако планът се подновява автоматично |
| `bb_remind` | Часът на напомнянето; липсва, ако е изключено |
| `bb_plan` | `pro_6m` или `pro_1y` |
| `bb_pt` | `sku|purchaseToken` |
| `bb_pro` | Owner/legacy достъп (`lifetime` или `expiry`), отделно от Play |

`isProUser()` смята Pro за валиден до `bb_pro_until`. Ако датата е минала, но
планът се подновява и проверката просто не е минала (офлайн, Play или Worker-ът
не отговарят), остава валиден още 3 дни. Старият ключ `bb_pro_ts` се мигрира
автоматично при първото стартиране.

## Service worker

Network-first за `index.html`, cache-first за останалото. Затова уеб промените
стигат до потребителите веднага след деплой, без нова версия в Play.

При промяна в `index.html` вдигни `CACHE` в `sw.js` (`parva-lazhichka-vN`).

---

## Деплой на уеб частта

```bash
npx firebase deploy --only hosting
```

Проект `zahranvanebg2026`. Това качва всичко освен изключеното в `firebase.json`.

**Уеб промените не изискват нова версия в Play.** Android приложението е само
обвивка, която зарежда този сайт.

## Android обвивка (TWA)

Trusted Web Activity — нативно приложение, което отваря сайта на цял екран без
браузърен интерфейс.

Проектът е в `~/bubblewrap-parva-lazhichka` (извън това репо).

```bash
cd ~/bubblewrap-parva-lazhichka
./release.sh 6          # вдига версията, билдва, подписва
```

Резултатът е `Purva-Lazhichka-v6-signed.aab`. Качва се ръчно в Play Console.

Скриптът налага `JAVA_HOME` към JDK 17 — Gradle 8.11 не тръгва на системната
Java 25.

### Нова версия трябва САМО при

- промяна на `targetSdkVersion` (изискване на Play)
- обновяване на библиотеката за плащания
- промяна в манифеста, иконите или името

Всичко останало е уеб промяна.

---

## ⚠️ assetlinks.json — най-опасното място

`.well-known/assetlinks.json` трябва да съдържа SHA-256 на **ключа, с който
Google Play подписва приложението** — не на ключа за качване.

Вземи го от Play Console → Защитено с Google Play → Подписване на приложение →
„Основан на SHA-256 отпечатък за сертификат“.

Ако отпечатъкът е грешен, Chrome не потвърждава връзката между сайта и
приложението и **вместо TWA стартира Custom Tab**. Симптоми:

- адресна лента отгоре в „приложението“
- менюто с три точки предлага да го „инсталираш“ отново (прави WebAPK)
- `getDigitalGoodsService` липсва → плащанията не работят

Проверка след всяка промяна:

```bash
curl -s "https://digitalassetlinks.googleapis.com/v1/statements:list?\
source.web.site=https://zahranvanebg2026.web.app&\
relation=delegate_permission%2Fcommon.handle_all_urls"
```

Върнатият `sha256Fingerprint` трябва да съвпада с този в конзолата.

---

## Плащания

Pro абонамент (`pro_6m`, `pro_1y`) през Google Play Billing.

```
"Абонирай се"
  → PaymentRequest към https://play.google.com/billing
  → Play таксува и връща purchaseToken
  → POST към Worker-а /acknowledge
  → Worker потвърждава пред androidpublisher API
  → bb_pro_until = след 24 ч, докато не дойде истинската дата
  → POST към Worker-а /subscription-status → bb_pro_until = expiryTime от Google
```

При всяко стартиране `checkBilling()` пита Play (`listPurchases`) и после
Worker-а (`/subscription-status`, т.е. `purchases.subscriptionsv2`). **Достъп се
отнема само при изрично „не“ от Google.** Грешка, празен списък или недостъпен
Worker не отнемат нищо. Пейуолът за дневника и за второ бебе изчаква тази
проверка до 2.5 с, за да не се показва на абонат, докато тя още тече.

Сървърната част е един Cloudflare Worker, споделен с FridgeChef:
`fridgechef-ai.stamsrikova.workers.dev` (Cloudflare акаунт stamsrikova@gmail.com).
Приема токена, потвърждава го пред Google, връща статуса и **не съхранява нищо**.

Потвърждаването е задължително — непотвърден абонамент се връща автоматично
след 3 дни.

Билингът идва от `com.google.androidbrowserhelper:billing:1.2.0`, който носи
Play Billing 8.3.0. Версия 1.1.0 носи 7.1.1 и вече не се приема от Play.

### Плащанията работят само в TWA от Play

`getDigitalGoodsService` съществува единствено в приложение, инсталирано от
Google Play. В браузър, в WebAPK и в Custom Tab го няма.

За безплатни тестови покупки: Play Console → Настройки (ниво акаунт) →
Тестване на лицензи → добави Gmail адреса.

---

## Play Console — научено по трудния начин

**Качването не е публикуване.** След създаване на версия провери „Общ преглед
на публикуването“. Ако там виси неизпратена промяна, натисни „Изпращане за
преглед“ — иначе версията стои и никой не я получава.

**Изпитателите се включват само през opt-in линка:**
`https://play.google.com/apps/testing/bg.parva.lazhichka.app`
Приложението не се намира с търсене в Play. Адресът на страницата в Магазина
връща 404 за всеки, който не е приел поканата.

**Инсталиране през браузъра не се брои.** Ако Chrome предложи „Инсталиране на
приложението“, това прави WebAPK — изглежда еднакво, но няма плащания и Google
не го вижда като инсталация.

**Достъп до стандартния канал:** 12 изпитатели, записани непрекъснато 14 дни.
Всеки отказ рестартира броенето от датата на прегледа. Публикуването на нова
версия НЕ го рестартира.

---

## Ключове

| Какво | Къде |
|---|---|
| Ключ за качване | `Първа Лъжичка - Google Play package (4)/signing.keystore` |
| Копие за bubblewrap | `~/bubblewrap-parva-lazhichka/android.keystore` |
| Парола и псевдоним | `signing-key-info.txt` до keystore-а |

Ключът за подписване се държи от Google (Play App Signing). Ключът за качване е
незаменим — без него не може да се качи нито една бъдеща версия.

Папките с PWABuilder пакетите са гитигнорирани. Не ги трий.
