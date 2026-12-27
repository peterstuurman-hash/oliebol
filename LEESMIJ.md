# De Slimste Oliebol

Drie pagina's:

| Pagina | Voor wie |
|---|---|
| `supervisor.html` | Jij, op je telefoon. Teams, foto's, vragen, STOP, keuren. |
| `team.html` | De teamcaptains. De link per team kopieer je in de supervisor-app. |
| `scherm.html` | De laptop aan de tv. Toont vragen, antwoorden en de stand, en speelt de muziek. |

## Nu al proberen (demomodus)

Zolang `config.js` leeg is draait alles in demomodus: het werkt volledig, maar alleen tussen tabbladen van dezelfde browser op deze pc.

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```

Open daarna http://localhost:8123/supervisor.html.

## Online zetten (eenmalig, ongeveer 15 minuten)

**1. Database (Firebase, gratis)**

1. Ga naar https://console.firebase.google.com en maak een project (Analytics mag uit).
2. Kies *Build → Realtime Database → Create database*, regio Europa, *locked mode*.
3. Tabblad *Rules*: plak de inhoud van `database.rules.json` en klik *Publish*.
4. *Project settings → Your apps → Web (</>)*: registreer een app en kopieer de waarden van `firebaseConfig` naar `config.js`. Let op dat `databaseURL` erbij staat.

**2. De site (bijvoorbeeld Netlify, gratis)**

1. Maak een account op https://app.netlify.com.
2. Sleep de hele map `slimste-oliebol` naar *Sites → Deploy manually*.
3. Je krijgt een adres zoals `https://jouw-naam.netlify.app`. Open `/supervisor.html` daarop.

Bewaar de supervisor-link (met `?g=…&k=…`) als favoriet: dat is jouw sleutel tot het spel.

## Vragen

Upload in de supervisor-app een Excel-bestand (knop *Download sjabloon* geeft de kolommen) of een tekstbestand in dit formaat:

```
1-1 Welk land werd dit jaar wereldkampioen voetbal?   (Spanje)
1-2 Muziekvraag: Titel van de plaat?   (Africa)   Toto   [africa.mp3 30-45 loop]
```

- `ronde-nummer`, de vraag, het antwoord tussen haakjes, daarna een notitie die alleen jij ziet.
- `Muziekvraag:` maakt er een muziekvraag van. Het bestand heet standaard `ronde-nummer.mp3` (dus `1-2.mp3`), of wat je tussen `[ ]` zet. `30-45` is start en eind in seconden, `loop` herhaalt het fragment. Start, eind en loop kun je tijdens het spel ook nog aanpassen.
- B-vragen, benaderingsvragen en afwijkende punten gaan via Excel (kolommen `vraag_b`, `antwoord_b`, `punten_b`, `type` = `benadering`, `punten`). Punten kun je ook tijdens het spel per vraag wijzigen.
- Meerdere goede antwoorden: scheid ze met `|`, bijvoorbeeld `Rembrandt|Rembrandt van Rijn`.

Zet het vragenbestand **niet** in deze map: alles in deze map staat straks openbaar online.

## Muziek

Zet de mp3's in een map op de schermlaptop. Bij het openen van `scherm.html` klik je op *Kies de map met mp3's*. De muziek blijft zo op je eigen laptop en hoeft niet geüpload te worden.

## Verloop van een vraag

1. **Toon vraag**: verschijnt op het scherm en bij de captains. Bij muziek: *Speel* / *Stop*.
2. **STOP**: de antwoordvelden sluiten. Wat er stond telt, ook zonder *Verstuur*.
3. **Keuren**: per team zie je het voorstel goed / bijna goed / fout. Jij beslist. Lege antwoorden zijn automatisch fout.
4. **Toon het goede antwoord**, daarna eventueel **Toon de foute antwoorden** (met teamnaam en foto).
5. Na de laatste vraag van een ronde: **Tromgeroffel**, en met **GO** de tussenstand.

## Goed om te weten

- De antwoorden op de vragen zijn alleen leesbaar met jouw supervisor-link.
- De overige speldata is niet beveiligd tegen een captain die echt wil valsspelen met technische trucs. Voor een oudjaarsquiz is dat prima; deel de supervisor-link met niemand.
