// Mehrere Kontrolltermine hintereinander: Werden alte Aufgaben sauber ersetzt, ohne Doppelungen?
// Aufruf (im Projektordner): node tests/kontrolle-simulation.mjs
const RealDate = Date;
let offsetDays = 0;
globalThis.Date = class extends RealDate {
  constructor(...a) { if (a.length === 0) super(RealDate.now() + offsetDays * 86400000); else super(...a); }
  static now() { return RealDate.now() + offsetDays * 86400000; }
};
globalThis.location = { href: 'https://x.test/#', hostname: 'x.test', pathname: '/' };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const R = await import(new URL('../js/reminders.js', import.meta.url).href);
const U = await import(new URL('../js/util.js', import.meta.url).href);

let fehler = 0;
const check = (name, ok) => { console.log(`${ok ? '✓' : '✗'} ${name}`); if (!ok) fehler++; };
const titles = (plan) => plan.tasks.map((t) => t.titel);
const aufgabe = (titel, ev = 0, tag = 0) => ({ tag, titel, details: '', wiederholen_alle_tage: ev, bis_tag: 0, begruendung: '' });
const befund = (plan, tage, beenden = []) => ({ behandlungsplan: plan, kontrolle_in_tagen: tage, kontrolle_foto: '', aufgaben_beenden: beenden });

const plant = { id: 'p', name: 'Farn', plan: null };

// Tag 0 – Erstbefund
plant.plan = R.buildPlan(befund([aufgabe('Wedel besprühen', 2), aufgabe('Erdfeuchte prüfen', 4), aufgabe('Braune Wedel abschneiden')], 7), 'v1', null);
// Tag 2 – Sprechstunde: zwei Termine übernommen (einer saisonal, einer regelmäßig)
offsetDays = 2;
R.addQuestionTasks(plant, [
  { datum: U.addDays(U.today(), 90), titel: 'Im Frühjahr umtopfen', details: '', wiederholen_alle_tage: 0, bis_datum: '', begruendung: '' },
  { datum: U.today(), titel: 'Flüssig düngen', details: '', wiederholen_alle_tage: 14, bis_datum: U.addDays(U.today(), 120), begruendung: '' },
]);

// Tag 7 – Kontrolle 1: Besprühen läuft weiter (jetzt alle 3 Tage), Erdfeuchte entfällt, Düngen soll wegen Wurzelschaden enden, neu: Topf prüfen
offsetDays = 7;
const vorher = plant.plan;
plant.plan = R.buildPlan(befund([aufgabe('Wedel besprühen', 3), aufgabe('Abzugsloch des Topfes prüfen')], 10, ['Flüssig düngen']), 'v2', vorher);
const t1 = titles(plant.plan);
check('Kontrolle 1: "Erdfeuchte prüfen" (nicht mehr im Befund) wurde entfernt', !t1.some((t) => t.startsWith('Erdfeuchte')));
check('Kontrolle 1: "Flüssig düngen" (vom Befund beendet) wurde entfernt', !t1.includes('Flüssig düngen'));
check('Kontrolle 1: Saisontermin "Im Frühjahr umtopfen" bleibt', t1.includes('Im Frühjahr umtopfen'));
check('Kontrolle 1: "Wedel besprühen" genau einmal vorhanden', t1.filter((t) => t === 'Wedel besprühen').length === 1);
check('Kontrolle 1: Besprühen jetzt alle 3 Tage', plant.plan.tasks.find((t) => t.titel === 'Wedel besprühen').repeat.every === 3);
check('Kontrolle 1: genau ein Kontrolltermin, neues Datum in 10 Tagen', plant.plan.checkup?.date === U.addDays(U.today(), 10));
const ch = plant.plan.changes;
check('Änderungsliste "Läuft weiter" enthält Besprühen und Umtopfen', ch.weiter.some((x) => x.startsWith('Wedel besprühen')) && ch.weiter.some((x) => x.startsWith('Im Frühjahr umtopfen')));
check('Änderungsliste "Neu" enthält Topf prüfen', ch.neu.some((x) => x.startsWith('Abzugsloch')));
check('Änderungsliste "Beendet" enthält Erdfeuchte und Düngen', ch.beendet.some((x) => x.startsWith('Erdfeuchte')) && ch.beendet.some((x) => x.startsWith('Flüssig düngen')));

// Tag 17, 27, 37 – drei weitere Kontrollen, Besprühen läuft jeweils weiter
for (const tag of [17, 27, 37]) {
  offsetDays = tag;
  plant.plan = R.buildPlan(befund([aufgabe('Blätter besprühen', 3)], 10), 'v' + tag, plant.plan);
}
const serien = plant.plan.tasks.filter((t) => R.sameTask(t.titel, 'Wedel besprühen') || R.sameTask(t.titel, 'Blätter besprühen'));
check('Nach 4 Kontrollen: genau 1 Besprüh-Serie (keine Doppelungen)', serien.length === 1);
check('Nach 4 Kontrollen: genau 1 Kontrolltermin', !!plant.plan.checkup && typeof plant.plan.checkup.date === 'string');

// Mitteilungen: keine für beendete Aufgaben, Besprühen alle 3 Tage
const rem = R.buildReminders([plant], '09:00');
check('Keine Erinnerung mehr für beendete Aufgaben', !rem.some((r) => /Erdfeuchte|Flüssig düngen|Abzugsloch/.test(r.body)));
const tage = rem.filter((r) => /besprühen/.test(r.body)).map((r) => r.id.split('-t-')[1]);
const abst = tage.slice(1).map((d, i) => Math.round((U.parseISO(d) - U.parseISO(tage[i])) / 86400000));
check(`Besprühen-Erinnerungen im 3-Tage-Abstand (${abst.join(',')})`, abst.length > 0 && abst.every((a) => a === 3));
check('Genau eine Kontroll-Erinnerung', rem.filter((r) => r.id.includes('-c-')).length === 1);

console.log(fehler ? `\n${fehler} FEHLER` : '\nAlle Prüfungen bestanden.');
process.exit(fehler ? 1 : 0);
