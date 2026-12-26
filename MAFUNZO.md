# Auditing Chams: mwongozo wa mafunzo
Author na publisher: John Chambala James

## Kusakinisha
- **Windows:** fungua `AuditingChams-Setup-x.exe`, kubali maelezo, bonyeza Install.
- **Android:** fungua faili la `.apk` na uruhusu kusakinisha kutoka chanzo hicho.

## Mara ya kwanza
Kila mtu anabonyeza **Create account**: jina, email na nenosiri (herufi 8 au zaidi). Anaingia moja kwa moja.

## Kuwasha "Forgot password" (mara moja tu)
1. Fungua script.google.com kwa Gmail itakayotuma code, bonyeza **New project**.
2. Bandika yaliyomo kwenye `email-service/Code.gs`.
3. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Kubali ruhusa.
4. Nakili anwani inayoishia `/exec`, ibandike kwenye `www/mail-config.js`, kisha push.
Gmail ya kawaida ina kikomo cha email kwa siku.

## Links za kupakua (badala ya REPO weka jina/repository yako)
- Windows: `https://github.com/REPO/releases/latest/download/AuditingChams-Windows-Setup.exe`
- Android: `https://github.com/REPO/releases/latest/download/AuditingChams-Android.apk`

Release ya `updates` ni ya app yenyewe; usiifute. Matoleo yaliyosakinishwa kabla ya mabadiliko haya yasakinishwe upya mara moja kwa setup mpya (bila ku-uninstall).

## Masasisho
Kila push kwenye `main` inatoa toleo jipya. App inamjulisha mtumiaji; akikubali, linasakinishwa bila kufuta data.

## Kusaini setup (Windows)
Bila cheti cha code signing, Windows itaonyesha "Unknown publisher". Ukipata cheti kwa jina John Chambala James (faili `.pfx`), weka GitHub Actions secrets:
`WIN_CERT` (faili likiwa base64) na `WIN_CERT_PASSWORD`. Build inayofuata itasainiwa yenyewe.
Android inasainiwa kwa keystore yako iliyopo; usiibadilishe, la sivyo update zitakataa.

## Kabla ya matumizi rasmi
- Jaribu kwa data ya kubuni kwenye kompyuta moja na simu moja.
- Pata idhini ya GPSA kwa seva na nembo.
