// AI-generated (Claude)
import type en from '../en/planner';

const planner: typeof en = {
  shortDisclaimer: 'Ein Plan ersetzt weder Ausbildung noch Tauchcomputer.',
  disclaimer: 'Ein Plan ersetzt weder Ausbildung noch Tauchcomputer. Diese Berechnung wurde nur begrenzt getestet. Prüfe sie mit einer anderen Quelle und tauche im Rahmen deiner Ausbildung.',
  water: {
    salt: 'Salzwasser',
    fresh: 'Süßwasser',
  },
  openCircuit: 'Offener Kreislauf',
  cylinderSummary: '{{tank}}, gefüllt auf {{pressure}}',
  firstLevelTooShort: 'Die erste Stufe ist kürzer als der Abstieg von {{minutes}} min auf {{depth}}. Gib ihr mehr Zeit oder wähle eine geringere Tiefe.',
  gas: {
    usedOf: '{{used}} von {{carried}}',
    endsAt: 'Endet bei {{end}} von {{start}}',
    minimum: 'Mindestgas {{pressure}}',
    inAscent: '{{volume}} im Aufstieg',
    switchAt: 'Wechsel auf {{depth}}',
  },
  warning: {
    aboveCeiling: 'Eine geplante Stufe liegt flacher als die Dekompressionsgrenze an dieser Stelle. Plane eine tiefere Stufe oder einen kürzeren Tauchgang davor.',
    belowMinimum: 'Unter Mindestgas: {{name}} hat zu Beginn des Aufstiegs {{pressure}}, das Minimum ist {{minimum}}.',
    overlap: 'Dieser Plan überschneidet sich mit einem Tauchgang im Logbuch. Prüfe die Startzeit.',
  },
  core: {
    moreThanAvailable: 'Das ist mehr Gas, als die Flasche enthält (Enddruck <= {{pressure}})!',
    noReserve: 'Zu wenig Reserve, um im Aufstieg Gas zu teilen (Enddruck <= {{pressure}})!',
    noProblemSolving: 'Zu wenig Gas für Problemlösung und Aufstieg am Ende des Tauchgangs (Enddruck <= {{pressure}})!',
    counterdiffusion: 'Die Grenze der isobaren Gegendiffusion ist überschritten!',
    highPo2: 'Hoher pO₂ von {{po2}} bar bei {{time}} mit {{gas}} auf {{depth}}!',
    lowPo2: 'Niedriger pO₂ von {{po2}} bar bei {{time}} mit {{gas}} auf {{depth}}!',
    exceedsNdl: 'Dieser Tauchgang überschreitet die Nullzeit und braucht Dekompressionsstopps, die der Sporttauchmodus nicht plant. Verringere Tiefe oder Dauer oder wähle ein anderes Dekomodell.',
    aborted: 'Die Dekompression wurde nicht zu Ende berechnet, weil es zu lange gedauert hätte.',
    wrongUse: 'Die Verwendung einer Flasche passt nicht zum gewählten Tauchmodus. Ändere sie, damit ein Plan berechnet werden kann.',
    noBailoutGas: 'Für das Bailout im offenen Kreislauf gibt es auf der letzten geplanten Tiefe kein passendes Gas. Füge eines mit passender MOD hinzu, damit ein Plan berechnet werden kann.',
    failed: 'Beim Berechnen des Plans ist ein Fehler aufgetreten!',
    disclaimer: 'HINWEIS / WARNUNG: DIESE UMSETZUNG DES {{model}}-ALGORITHMUS UND DER DARAUF BERUHENDE TAUCHGANGSPLANER WURDEN NUR BEGRENZT GETESTET. WIR RATEN DRINGEND DAVON AB, TAUCHGÄNGE ALLEIN NACH DIESEN ERGEBNISSEN ZU PLANEN.',
  },
  failure: 'Der Planer konnte diesen Plan nicht berechnen.',
  headline: {
    noStops: 'Keine Stopps · {{ascent}} Aufstieg',
    stops_one: '{{count}} Stopp, {{stopTime}} · {{ascent}} Aufstieg',
    stops_other: '{{count}} Stopps, {{stopTime}} · {{ascent}} Aufstieg',
  },
  repetitive: 'Wiederholungstauchgang: {{interval}} h nach dem vorherigen Tauchgang im Logbuch, dessen Gewebesättigung berücksichtigt ist.',
};

export default planner;
