# Seva ya database ya pamoja (hatua ya 3)

Inahitaji Node.js 22.13 au mpya zaidi. Tumia **data ya kubuni** mpaka GPSA iidhinishe seva rasmi.

## Kuunda watumiaji (ndani ya folder `server`)
Jina la mtumiaji lifanane na jina lake ndani ya app.

    node server.js user juma inspector "Mikumi,Kilosa"
    node server.js user asha lead
    node server.js user peter external "Mikumi" 2027-03-31
    node server.js list
    node server.js disable juma

Nenosiri na key ya Authenticator zinaonyeshwa mara moja tu.
Kutoa mpya: weka variable `RESET=1` kisha rudia amri ya `user`.

## Kuwasha
    node server.js

Kwenye app: **Sync**, andika anwani, nenosiri na code ya seva.

- Kompyuta hiyo hiyo: `http://localhost:8787`
- Simu (Android inahitaji https): kwa majaribio tumia `cloudflared tunnel --url http://localhost:8787` na uandike anwani ya https inayotolewa.
- Seva rasmi: iweke nyuma ya HTTPS (mfano Caddy au Nginx).

## Kumbuka
- Database iko `server/data/champs.db`. Ifanyie backup, na usiipakie GitHub.
- Database imesimbwa (angalia sehemu ya hatua ya 11).

## Sajili ya vituo (hatua ya 4)
- Kiongozi wa timu (`lead`) na msimamizi (`admin`) wanasajili vituo; wengine wanaona vituo walivyopangiwa tu.
- Seva inatumia `../www/station-rules.js`, hivyo nakili folder za `server` na `www` pamoja.
- Baada ya kusasisha, zima na uwashe seva upya. Data ya zamani haiguswi.

## Mpango wa ukaguzi wa siri (hatua ya 5)
- Kiongozi wa timu (`lead`) pekee ndiye anayepanga na kubadilisha mpango.
- Mkaguzi anaona mpango wake kuanzia tarehe iliyowekwa tu. Meneja na `admin` hawaupati kamwe.
- Kiongozi wa timu lazima aunganishwe na seva ili kupata orodha ya wakaguzi wake.
- Zima na uwashe seva upya baada ya kusasisha.

## Fomu za kituoni na picha (hatua ya 6)
- Picha iliyohifadhiwa kwenye seva haiwezi kufutwa wala maelezo yake kubadilishwa.
- Zima na uwashe seva upya baada ya kusasisha.

## Sahihi na idhini (hatua ya 9)
- Nakili folder za `server` na `www`, kisha zima na uwashe seva upya.
- Seva inakataa sahihi, idhini na mabadiliko yasiyoruhusiwa kwa jukumu husika.

## Usimbaji na majaribio (hatua ya 11)
- Weka backup ya `server` kwanza, kisha nakili folder za `server` na `www`, zima na uwashe seva. Data ya zamani inasimbwa yenyewe.
- Key inaundwa kwenye `server/key/champs.key`. Ihifadhi nakala **mahali tofauti na database**. Ikipotea, data haisomeki tena.
- Kwenye seva rasmi ni bora key ikae nje ya folder ya app: variable `KEY_FILE` (njia ya faili) au `CHAMPS_KEY` (herufi 64 za hex).
- Usiipakie key wala database GitHub.
- Backup za zamani za database (kabla ya hatua hii) hazijasimbwa; zifute ukishahakiki mpya.

Majaribio (kwenye folder kuu la mradi): `npm test`
