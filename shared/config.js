// Увесь баланс гри в одному місці: сервер і клієнт читають той самий файл.
export const BIRD = {
  r: 0.42, h: 1.28, eye: 1.0,
  walk: 6, run: 9.5, jump: 9, gravity: 24,
  fly: 15, boost: 22, climb: 10, coverSpeed: 3.6,
  ceiling: 62, maxSpeed: 27,
};

export const RULES = {
  rejoinS: 25, // скільки секунд після обриву зв'язку можна повернутися в ту саму партію
  tickMs: 50, respawnMs: 4000, protectMs: 2000, endMs: 15000,
  hp: 100, armorMax: 100, ammoMax: 240, medsMax: 3, bombsMax: 5, bombRegenMs: 6000,
  healMs: 1400, healHp: 60, openMs: 900, refillMs: 50000, itemLifeMs: 40000,
  pickR: 2.1, startParts: 3, killParts: 2, zoneGraceMs: 3000, zoneDps: 8,
};

// Цикл годування: пауза (останні warnMs — оголошення) -> 60 с годування.
export const FEED = { firstMs: 25000, pauseMs: 45000, warnMs: 10000, durationMs: 60000, radius: 7, eatMs: 5000, exemptMs: 25000 };

// «Сили» 0..100. Хто пропустив годування — голодний: сили тануть, зникає політ, потім здоров'я.
export const STRENGTH = { idle: 0.45, fly: 0.3, boost: 0.9, hungry: 4, bread: 35, starveGraceMs: 15000, starveDps: 5 };

// Підкат: ривок по землі, збиває з ніг. Сидячи голуб нижчий, влучніший і повільний.
export const SLIDE = { cost: 10, ms: 700, speed: 17, end: 6, cooldownMs: 1300, damage: 15, push: 9, range: 1.4 };
export const SIT = { speed: 2, eye: 0.62, spread: 0.7 };
// Прискорювач: рідкісний, діє лише в польоті
export const BOOST = { ms: 6000, mul: 1.5, max: 2 };

export const BOMB = { radius: 5.5, damage: 75, gravity: 24, selfMul: 0.4, cooldownMs: 350 };
// Шахеди: небагато, видно й чути здалеку. miss — розкид точки удару, wallMul — шкода крізь стіну, pairFrom — з якої кількості голубів летять по двоє.
export const SHAHED = {
  firstMs: 45000, everyMs: [40000, 65000], pairFrom: 8, height: [42, 48], speed: 18, diveSpeed: 32, diveDist: 36, miss: 5, lifeMs: 60000, weave: 0.2, evade: 0.6, panic: 1.25, // weave — петляє, evade й panic — кут і швидкість маневрів після влучання
  hp: 300, hitR: 1.9, nose: 2.6, touch: 2.4, radius: 14, core: 4, damage: 150, wallMul: 0.3, parts: 3, loot: ['nuke', 'motor'],
};
// Кішки: одна на perBirds голубів. damage — стрибок, swipe — удар лапою; більше чверті життя за раз не забирає.
export const CAT = {
  firstMs: 12000, respawnMs: [35000, 60000], perBirds: 3, max: 5, skins: 4, hp: 700, regen: 25, regenMs: 5000,
  trot: 3.6, creep: 3, run: 14, sight: 38, climb: 4.2, pounce: 9, grab: 1.7, reach: 2.6, damage: 25, swipe: 20, cooldownMs: 850, rats: 20, chaseMs: 9000, dodgeMs: 900, bold: 24, brave: 0.35,
  rage: { foes: 2, ms: 5000, speed: 1.15, cooldown: 0.7, dodge: 0.6, hide: 0.5 }, // лють: щонайменше foes кривдників за останні ms; hide — на скільки кожен наступний кривдник послаблює шкоду всіх
  parts: 3, loot: ['life', 'claw'],
};
// Щури: слабкі, але їх багато, і на дахах теж. gang — скільки одночасно кусають одного голуба, calmMs — перепочинок голубові після укусу.
export const RAT = { firstMs: 9000, respawnMs: [9000, 18000], min: 5, max: 14, skins: 3, hp: 13, walk: 2.2, run: 8, sight: 20, fear: 8, far: 75, roam: 7, reach: 1.15, damage: 3, gang: 2, chaseMs: 7000, cooldownMs: [3500, 6000], calmMs: 4500, loot: ['bread', 'ammo'], lootChance: 0.25 };
export const RM = { SIT: 0, WALK: 1, RUN: 2, BITE: 3 };
export const CM = { SIT: 0, WALK: 1, STALK: 2, READY: 3, RUN: 4, JUMP: 5, SWIPE: 6 };
// Трофеї: випадають лише з кішок і шахедів, діють до смерті. life — рятує від смерті, claw — дзьоб і підкат, motor — швидкість польоту, nuke — наступна бомба.
export const TROPHY = { lifeHp: 50, claw: 1.7, motor: 1.25, nukeMax: 2, nuke: { radius: 10, damage: 150 }, lifeMs: 90000, info: { life: 'врятує від смерті один раз', claw: 'дзьоб і підкат б’ють у 1,7 раза сильніше', nuke: 'наступна бомба вибухне, як шахед', motor: 'літаєш на чверть швидше до смерті' } };
export const isTrophy = (t) => t in TROPHY.info;
export const MELEE = { range: 2.7, damage: 38, speedBonus: 2, cooldownMs: 650 };

// rate — пострілів/с; cost — скільки універсальних набоїв коштує постріл; spread — радіани.
export const WEAPONS = {
  pistol:  { name: 'Тихе Перо', kind: 'пістолет', dmg: 19, rate: 5, mag: 12, reload: 1100, spread: 0.012, bloom: 0.008, pellets: 1, range: 90, auto: false, cost: 0, zoom: 1.3 },
  smg:     { name: 'Туркіт', kind: 'пістолет-кулемет', dmg: 11, rate: 12, mag: 32, reload: 1500, spread: 0.022, bloom: 0.004, pellets: 1, range: 70, auto: true, cost: 1, zoom: 1.3 },
  shotgun: { name: 'Крихта-12', kind: 'дробовик', dmg: 10, rate: 1.4, mag: 6, reload: 1900, spread: 0.06, bloom: 0.01, pellets: 9, range: 32, auto: false, cost: 4, zoom: 1.2 },
  rifle:   { name: 'Дипломат', kind: 'карабін', dmg: 23, rate: 6.5, mag: 24, reload: 1700, spread: 0.011, bloom: 0.007, pellets: 1, range: 130, auto: true, cost: 2, zoom: 1.6 },
  sniper:  { name: 'Яструбине Око', kind: 'снайперська гвинтівка', dmg: 82, rate: 0.9, mag: 4, reload: 2300, spread: 0.004, bloom: 0.03, pellets: 1, range: 220, auto: false, cost: 8, zoom: 3.5 },
  beak:    { name: 'Дзьоб', kind: 'без зброї', dmg: 38, rate: 1.5, mag: 1, reload: 1000, spread: 0.012, bloom: 0, pellets: 1, range: 3, auto: true, cost: 0, zoom: 1.15 }, // порожні лапи: «постріл» клює
};
export const WEAPON_IDS = Object.keys(WEAPONS);

export const MOD_SLOTS = { muzzle: 'Дуло', sight: 'Приціл', mag: 'Магазин', grip: 'Модуль', ammo: 'Набій' };
// Порядок важливий: індекс = біт у масці модифікацій.
export const MODS = {
  silencer: { slot: 'muzzle', name: 'Глушник', cost: 3, info: 'Постріли не видно на радарі, −8% шкоди' },
  comp:     { slot: 'muzzle', name: 'Компенсатор', cost: 3, info: '−30% розкиду, −50% віддачі' },
  reddot:   { slot: 'sight', name: 'Коліматор', cost: 2, info: 'Збільшення ×1,8 і точніший приціл' },
  scope:    { slot: 'sight', name: 'Оптика', cost: 4, info: 'Збільшення ×4 від першої особи' },
  extmag:   { slot: 'mag', name: 'Довгий магазин', cost: 3, info: '+50% набоїв у магазині' },
  quickmag: { slot: 'mag', name: 'Швидкий магазин', cost: 3, info: '−40% часу перезарядки' },
  laser:    { slot: 'grip', name: 'Лазер', cost: 3, info: '−35% розкиду без прицілювання' },
  gyro:     { slot: 'grip', name: 'Гіроскоп', cost: 5, info: '−45% штрафу за стрільбу в польоті' },
  pierce:   { slot: 'ammo', name: 'Бронебійні', cost: 4, info: 'Броня поглинає вдвічі менше' },
  hot:      { slot: 'ammo', name: 'Перцеві', cost: 4, info: '+15% темпу стрільби' },
};
export const MOD_IDS = Object.keys(MODS);
export const hasMod = (mask, id) => (mask >> MOD_IDS.indexOf(id)) & 1;
export function setMod(mask, id) { // в одному слоті може стояти лише одна модифікація
  for (const k of MOD_IDS) if (MODS[k].slot === MODS[id].slot) mask &= ~(1 << MOD_IDS.indexOf(k));
  return mask | (1 << MOD_IDS.indexOf(id));
}

export function weaponStats(id, mask, c = PLAIN) { // c — клас героя
  const s = { ...WEAPONS[id], air: 0.065, armorMul: 1, silent: false, hip: 1, aimMul: 0.5 };
  if (hasMod(mask, 'silencer')) { s.silent = true; s.dmg *= 0.92; }
  if (hasMod(mask, 'comp')) { s.spread *= 0.7; s.bloom *= 0.5; }
  if (hasMod(mask, 'reddot')) { s.zoom = Math.max(1.8, s.zoom); s.aimMul = 0.38; }
  if (hasMod(mask, 'scope')) { s.zoom = 4; s.aimMul = 0.32; }
  if (hasMod(mask, 'extmag')) s.mag = Math.round(s.mag * 1.5);
  if (hasMod(mask, 'quickmag')) s.reload *= 0.6;
  if (hasMod(mask, 'laser')) s.hip = 0.65;
  if (hasMod(mask, 'gyro')) s.air *= 0.55;
  if (hasMod(mask, 'pierce')) s.armorMul = 0.5;
  if (hasMod(mask, 'hot')) s.rate *= 1.15;
  s.dmg *= c.dmg; s.reload *= c.reload; s.far = c.far; s.spread *= c.spread; s.air *= c.air; s.move = 0.02 * c.spread;
  return s;
}

// Половина кута конуса розкиду. У польоті додається великий штраф s.air — здалеку не влучиш, треба зближуватись.
export function spreadOf(s, { air, cover, aim, sit, speed = 0, bloom = 0 }) {
  let v = s.spread + bloom;
  if (air) return v + s.air * (aim ? 0.9 : 1);
  v += Math.min(1, speed / BIRD.run) * (s.move ?? 0.02);
  v *= aim ? s.aimMul : s.hip;
  return cover ? v * 0.6 : sit ? v * SIT.spread : v;
}
export const bloomAfter = (bloom, dtMs) => Math.max(0, bloom - dtMs * 0.00007);

export const ITEMS = { ammo: 'Набої', med: 'Ліки', armor: 'Броня', bread: 'Сухар', parts: 'Деталі', weapon: 'Зброя', boost: 'Прискорювач', life: 'Дев’яте життя', claw: 'Котячі кігті', nuke: 'Боєголовка', motor: 'Реактивний мотор' };
export const CONTAINERS = { bin: 'Урна', dumpster: 'Сміттєвий бак', nest: 'Гніздо', pile: 'Купа сміття', crate: 'Схованка на даху' };
export const SKINS = ['Сизий', 'Білий', 'Рудий', 'Вугільний', 'Бузковий', 'Пісочний'];
export const HEROES = ['Сизий агент', 'Дворовий бос', 'Поштовий ас', 'Крихта'];
// Класи героїв (порядок як у HEROES). Усе, крім hp і bombs, — множники до звичайних чисел: 1 = як у всіх.
// spread — розкид із землі, air — штраф за стрільбу в польоті, far — частка шкоди на другій половині дальності, tire — втома в польоті, open — час обшуку.
// Влучити в усіх однаково легко: розмір мішені від класу не залежить.
export const PLAIN = { hp: 100, walk: 1, fly: 1, climb: 1, spread: 1, air: 1, far: 0.75, dmg: 1, reload: 1, melee: 1, push: 1, tire: 1, bombs: RULES.bombsMax, bombMs: 1, open: 1, near: 1 };
export const CLASSES = [
  { ...PLAIN, name: 'Снайпер', hp: 100, walk: 0.95, fly: 0.86, climb: 0.88, spread: 0.55, air: 1.25, far: 1, near: 1.4, info: 'Найвлучніший із землі, шкода не падає з відстанню. Літає найповільніше й у польоті маже.' },
  { ...PLAIN, name: 'Громило', hp: 112, walk: 0.92, fly: 0.88, climb: 0.88, spread: 1.5, air: 1.1, dmg: 0.93, melee: 1.2, push: 1.4, tire: 1.25, near: 0.5, info: 'Найміцніший, дзьоб і підкат б’ють найсильніше. Здалеку маже, у польоті швидко втомлюється.' },
  { ...PLAIN, name: 'Льотчик', hp: 95, walk: 0.95, fly: 1.15, climb: 1.2, spread: 1.2, air: 0.65, tire: 0.7, near: 0.8, info: 'Найшвидший у небі, влучно стріляє на льоту, менше втомлюється. Із землі програє іншим.' },
  { ...PLAIN, name: 'Диверсант', hp: 97, walk: 1.15, air: 1.1, reload: 0.75, melee: 0.9, bombs: 8, bombMs: 0.55, open: 0.5, near: 0.8, info: 'Найшвидше бігає, обшукує й перезаряджає, має найбільше бомб. У чистій перестрілці слабший.' },
];
export const HATS = ['Без', 'Фірмовий', 'Ковбой', 'Циліндр', 'Котелок'];

// Режими кімнати
export const MODES = {
  dm: { name: 'Кожен за себе', info: 'Перемагає той, у кого більше вбивств за раунд.' },
  team: { name: 'Зграя на зграю', info: 'Дві команди. Своїх не раниш, вбивства рахуються на всю зграю.' },
  people: { name: 'Люди проти голубів', info: 'Одна людина на трьох-чотирьох голубів. Голуб дає людям 1 очко, людина голубам — 3.' },
  last: { name: 'Останній голуб', info: 'Одне життя, зброя лише з лута, зона звужується, ніхто не годує. Перемагає той, хто вижив.' },
};
// Захист, поки відкрите меню. fightMs — після перестрілки з живим гравцем чекаємо стільки, lastMs — запас на раунд «Останнього голуба», коли є інші живі люди, tailMs — ще трохи після закриття
export const AWAY = { fightMs: 3000, lastMs: 20000, tailMs: 1200, drift: 5, settleMs: 1500 };
// Складність кімнати. Постріли живих гравців одне в одного не змінює: лише ботів, звірів, шахеди, голод і припаси.
// dmg — шкода живому гравцеві від ботів, звірів і шахедів; aim, react, pace — розкид, реакція й паузи ботів; wild — скільки котів і щурів; drone, refill — паузи між шахедами й до нового лута; safe — захист після появи; regen — здоров'я за секунду спокою
export const LEVELS = {
  easy: { name: 'Новачок', info: 'Боти мажуть і довго думають, звірів менше й кусають слабше, голод повільний, рани потроху гояться самі.', dmg: 0.5, aim: 1.8, react: 1.8, pace: 1.5, hunger: 0.6, wild: 0.6, drone: 1.6, refill: 0.7, meds: 2, safe: 1.75, regen: 2.5 },
  normal: { name: 'Нормальний', info: 'Гра, як вона задумана.', dmg: 1, aim: 1, react: 1, pace: 1, hunger: 1, wild: 1, drone: 1, refill: 1, meds: 1, safe: 1, regen: 0 },
  hard: { name: 'Хардкор', info: 'Боти влучні й швидкі, звірів більше й кусають болючіше, шахеди частіше, голод швидший, лута менше, стартових ліків немає.', dmg: 1.35, aim: 0.6, react: 0.55, pace: 0.75, hunger: 1.35, wild: 1.5, drone: 0.6, refill: 1.6, meds: 0, safe: 0.6, regen: 0 },
};
// Хто ще є в місті: вмикають, коли створюють кімнату. У «Люди проти голубів» люди є завжди, в «Останньому голубі» — ніколи.
export const EXTRAS = { cats: { name: 'Кішки', on: true }, rats: { name: 'Щури', on: true }, shaheds: { name: 'Шахеди', on: true }, people: { name: 'Люди', on: false } };
export const hasPeople = (mode, on) => mode === 'people' || !!on && mode !== 'last';
// чи можна тут живому гравцеві бути людиною
export const canBeHuman = (mode, on) => mode === 'people' || !!on && mode === 'dm';
export const TEAMS = [null, { name: 'Сині', color: 0x3f9bff }, { name: 'Руді', color: 0xff7a2e }];
export const teamName = (mode, t) => (mode === 'people' ? [null, 'Люди', 'Голуби'][t] : TEAMS[t].name);
export const isTeams = (mode) => mode === 'team' || mode === 'people';
// Останній голуб: peaceMs на початку ніхто нікого не ранить, до catsMs немає кішок; holdMs зона стоїть, до shrinkMs звужується до small, від closeMs до goneMs зникає зовсім
export const LAST = { peaceMs: 25000, catsMs: 60000, roundMs: 230000, holdMs: 40000, shrinkMs: 160000, small: 12, closeMs: 185000, goneMs: 210000, soonMs: 5000, lateMs: 25000, endMs: 10000, botsOnlyMs: 15000, tire: 0.4 };
export function lastZone(full, t) {
  const L = LAST, k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))); return (full + (L.small - full) * k(L.holdMs, L.shrinkMs)) * (1 - k(L.closeMs, L.goneMs));
}

export const LIMITS = { min: 2, max: 16, minutes: [5, 10, 15], bots: 8 };
// Кварталів на сторону карти — від максимальної кількості гравців у кімнаті.
export const gridFor = (maxPlayers) => Math.max(2, Math.ceil(Math.sqrt(maxPlayers)));
// Активна зона — від того, скільки голубів у грі ПРЯМО ЗАРАЗ (троє у великій кімнаті не загубляться).
export const zoneFor = (birds, worldHalf) => Math.min(worldHalf, Math.max(55, 40 * Math.sqrt(birds)));

export const F = { FLY: 1, COVER: 2, AIM: 4, EAT: 8, RUN: 16, DEAD: 32, PROT: 64, ARMOR: 128, HELM: 256, HUNGRY: 512, RELOAD: 1024, SIT: 2048, SLIDE: 4096, BOOST: 8192, MOTOR: 16384, GONE: 32768, LADDER: 65536, STUN: 131072, HELD: 262144, GUARD: 524288, SPRAY: 1048576, MARK: 2097152 }; // GONE — чекає наступного раунду, його не видно
export const isLow = (f) => !!(f & (F.SIT | F.SLIDE));
export const eyeOf = (f) => (isLow(f) ? SIT.eye : BIRD.eye);

// Чи нема куди брати річ: v — {am набої, md ліки, ar броня, st сили, hp здоров'я, bs прискорювачі}
export const itemFull = (type, v) => (type === 'ammo' ? v.am >= RULES.ammoMax : type === 'med' ? v.md >= RULES.medsMax && v.hp >= (v.mx ?? RULES.hp) : type === 'armor' ? v.ar >= RULES.armorMax : type === 'bread' ? v.st > 92 : type === 'boost' ? v.bs >= BOOST.max : type === 'life' ? !!v.lf : type === 'claw' ? !!v.cl : type === 'motor' ? !!v.mt : type === 'nuke' ? v.nk >= TROPHY.nukeMax : false);
