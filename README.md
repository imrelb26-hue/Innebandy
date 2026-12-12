# Innebandystatistikk

En responsiv statistikkoversikt for innebandy som henter spiller-, keeper- og
turneringsdata fra Norges Bandyforbunds Kampsenter.

## Åpne nettsiden

[Åpne Innebandystatistikk](https://htmlpreview.github.io/?https://github.com/imrelb26-hue/Innebandy/blob/main/index.html)

## Kjør lokalt

Åpne `index.html` i en nettleser, eller start en enkel lokal webserver i
prosjektmappen, for eksempel:

```sh
python3 -m http.server 8000
```

Åpne deretter `http://localhost:8000`. Statistikken lastes fra Kampsenterets
åpne API. API-et viser bare spiller- og keeperlister når statistikken er
publisert for den valgte turneringen. Hvis turneringslistene ikke er publisert,
beregner siden mål og assists fra de publiserte kamphendelsene.

## Gemini-spørsmål

Dialogen «Spør Gemini» sender spørsmål og publisert statistikk direkte til
Geminis API. Legg inn en Gemini API-nøkkel i dialogen når du bruker den.
Nøkkelen lagres ikke i prosjektet eller i nettleserens varige lagring.
