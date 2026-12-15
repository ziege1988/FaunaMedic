// 60-Tage-Simulation aller Rhythmen: App-Anzeige ("fällig") und Mitteilungen
// Aufruf (im Projektordner): node tests/plan-simulation.mjs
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

const RHYTHMEN = [1, 2, 3, 4, 5, 7, 10, 14];
let fehler = 0;
const log = (...a) => console.log(...a);

function simuliere({ every, name, scenario }) {
  offsetDays = 0;
  const titel = 'Erdfeuchte prüfen';
  const result = (tag = 0, ev = every) => ({
    behandlungsplan: [
      { tag, titel, details: '', wiederholen_alle_tage: ev, bis_tag: 60, begruendung: '' },
      { tag: 0, titel: 'Braune Blätter abschneiden', details: '', wiederholen_alle_tage: 0, bis_tag: 0, begruendung: '' },
    ],
    kontrolle_in_tagen: 60, kontrolle_foto: '',
  });
  const plant = { id: 'p', name: 'Farn', plan: R.buildPlan(result(), 'v1', null) };
  const faellig = []; // Tage, an denen die Aufgabe in der App fällig ist
  const push = [];    // Tage, an denen sie in einer Mitteilung steht
  const gesendet = new Set();
  let erwarteterRhythmus = every;

  for (let d = 0; d < 60; d++) {
    offsetDays = d;
    const heute = U.today();

    // Alltags-Ereignisse je Szenario
    if (scenario.includes('rueckfrage') && [1, 9, 23].includes(d)) plant.plan = R.buildPlan(result(), 'v1', plant.plan);
    if (scenario.includes('kontrolle') && d === 15) plant.plan = R.buildPlan(result(0, every), 'v2', plant.plan);
    if (scenario.includes('sprechstunde') && [2, 3, 5, 11].includes(d)) {
      R.addQuestionTasks(plant, [{ datum: heute, titel: 'Erdfeuchte mit dem Finger prüfen', details: '', wiederholen_alle_tage: every, bis_datum: '', begruendung: '' }]);
    }
    if (scenario.includes('altdaten') && d === 0) {
      // Altbestand: zwei zusätzliche Serien mit versetztem Start (wie vor dem Fix entstanden)
      for (const off of [1, 2]) plant.plan.tasks.push({ id: 'x' + off, date: U.addDays(heute, off), titel: 'Erdfeuchte prüfen', details: '', done: false, doneDates: [], repeat: { every, until: U.addDays(heute, 60) }, source: 'frage' });
      R.repairPlan(plant.plan); // passiert beim App-Start
    }
    if (scenario.includes('wechsel') && d === 20) {
      R.addQuestionTasks(plant, [{ datum: heute, titel: titel, details: '', wiederholen_alle_tage: every === 1 ? 3 : every + 1, bis_datum: '', begruendung: '' }]);
      erwarteterRhythmus = every === 1 ? 3 : every + 1;
    }

    // Mitteilungen dieses Tages (jede Erinnerung wird höchstens einmal verschickt)
    for (const r of R.buildReminders([plant], '09:00')) {
      if (r.id.includes('-t-') && r.id.endsWith(heute) && !gesendet.has(r.id) && r.body.includes('Erdfeuchte')) { gesendet.add(r.id); push.push(d); }
    }
    // App-Anzeige
    const due = R.dueItems([plant]).filter((x) => x.kind === 'task' && x.task.repeat && R.sameTask(x.task.titel, titel));
    if (due.length > 1) { log(`  ✗ ${name}: Tag ${d} – Aufgabe ${due.length}× gleichzeitig fällig`); fehler++; }
    if (due.length) {
      faellig.push(d);
      for (const x of due) x.task.doneDates = [...(x.task.doneDates || []), heute]; // Nutzer hakt ab
    }
    // Einmalige Aufgabe am ersten Tag abhaken
    for (const t of plant.plan.tasks) if (!t.repeat && !t.done && t.date <= heute) t.done = true;
  }

  const serien = plant.plan.tasks.filter((t) => t.repeat && R.sameTask(t.titel, titel));
  const pruefe = (art, tage) => {
    const abst = tage.slice(1).map((t, i) => t - tage[i]);
    const vor = abst.filter((_, i) => tage[i + 1] < 20 || !scenario.includes('wechsel'));
    const nach = scenario.includes('wechsel') ? abst.filter((_, i) => tage[i] >= 20) : [];
    const okVor = vor.every((a) => a === every);
    const okNach = nach.every((a) => a === erwarteterRhythmus);
    if (!okVor || !okNach) { log(`  ✗ ${name} – ${art}: Abstände ${abst.join(',')}`); fehler++; return false; }
    return true;
  };
  const a = pruefe('App', faellig);
  const b = pruefe('Mitteilung', push);
  if (serien.length !== 1) { log(`  ✗ ${name}: ${serien.length} Serien statt 1`); fehler++; }
  if (a && b && serien.length === 1) log(`  ✓ ${name}: ${faellig.length} Termine in 60 Tagen, Abstände korrekt`);
}

for (const every of RHYTHMEN) {
  log(`Rhythmus: alle ${every} Tag(e)`);
  for (const scenario of ['nur-plan', 'rueckfrage', 'kontrolle', 'sprechstunde', 'altdaten', 'rueckfrage+sprechstunde+kontrolle', 'wechsel']) {
    simuliere({ every, name: scenario, scenario });
  }
}
log(fehler ? `\n${fehler} FEHLER` : '\nAlle Szenarien korrekt.');
process.exit(fehler ? 1 : 0);
