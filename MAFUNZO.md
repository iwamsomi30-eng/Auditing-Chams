# Auditing Chams: mwongozo wa mafunzo
Author na publisher: John Chambala James

## Kusakinisha
- **Windows:** fungua `AuditingChams-Setup-x.exe`, kubali maelezo, bonyeza Install.
- **Android:** fungua faili la `.apk` na uruhusu kusakinisha kutoka chanzo hicho.

## Mara ya kwanza
1. Admin anaunda akaunti yake, anaweka uthibitisho wa hatua mbili (Google Authenticator) na kuandika recovery codes kwenye karatasi.
2. Admin anaunda admin wa pili na watumiaji wengine.
3. Kila mtumiaji anabadili nenosiri la muda na kuweka Authenticator yake.

## Mpangilio wa mafunzo (siku 1)
| Muda | Somo | Washiriki |
|---|---|---|
| Saa 1 | Kuingia, usalama, backup | Wote |
| Saa 2 | Vituo na mpango wa siri | Kiongozi wa timu |
| Saa 3 | Ukaguzi kituoni, picha, GIMIS | Wakaguzi |
| Saa 1 | Majibu, sahihi, ufuatiliaji | Mameneja |
| Saa 1 | Zoezi kamili kwa data ya kubuni | Wote |

## Masasisho
Kila push kwenye `main` inatoa toleo jipya. App inamjulisha mtumiaji; akikubali, linasakinishwa bila kufuta data.

## Kusaini setup (Windows)
Bila cheti cha code signing, Windows itaonyesha "Unknown publisher". Ukipata cheti kwa jina John Chambala James (faili `.pfx`), weka GitHub Actions secrets:
`WIN_CERT` (faili likiwa base64) na `WIN_CERT_PASSWORD`. Build inayofuata itasainiwa yenyewe.
Android inasainiwa kwa keystore yako iliyopo; usiibadilishe, la sivyo update zitakataa.

## Kabla ya matumizi rasmi
- Jaribu kwa data ya kubuni kwenye kompyuta moja na simu moja.
- Pata idhini ya GPSA kwa seva na nembo.
