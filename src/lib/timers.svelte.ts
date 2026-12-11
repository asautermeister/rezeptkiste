/**
 * Küchen-Timer. Laufen app-weit weiter (auch beim Blättern zu anderen Rezepten) und überleben ein
 * Neuladen (localStorage). Die Zeit rechnet über das Endzeitpunkt-Datum, nicht über Ticks –
 * so stimmt sie auch, wenn das Handy den Tab zwischendurch angehalten hat.
 *
 * Grenzen des Browsers: Bei gesperrtem Bildschirm kann eine Webseite nicht klingeln. Deshalb hält
 * die App den Bildschirm an, solange ein Timer läuft (Wake Lock).
 */
export interface Timer {
	id: string;
	recipeId: number;
	recipeTitle: string;
	step: number;
	seconds: number;
	endsAt: number;
	/** Klingeln quittiert */
	acknowledged?: boolean;
}

const KEY = 'rk-timer';

function load(): Timer[] {
	try {
		const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Timer[];
		// Alte, längst abgelaufene Timer nicht wieder aufwecken
		return list.filter((t) => t.endsAt > Date.now() - 10 * 60_000);
	} catch {
		return [];
	}
}

function save(list: Timer[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify(list));
	} catch {
		/* egal – dann eben nur bis zum Neuladen */
	}
}

export const timers = $state<{ list: Timer[]; now: number }>({ list: [], now: Date.now() });

let started = false;
/** Einmal im Layout aufrufen: lädt gespeicherte Timer und tickt. Gibt eine Aufräumfunktion zurück. */
export function initTimers() {
	if (started) return () => {};
	started = true;
	timers.list = load();
	timers.now = Date.now();
	const tick = setInterval(() => {
		timers.now = Date.now();
	}, 250);
	const onVisible = () => {
		timers.now = Date.now();
		if (document.visibilityState === 'visible') syncWakeLock();
	};
	document.addEventListener('visibilitychange', onVisible);
	return () => {
		started = false;
		clearInterval(tick);
		document.removeEventListener('visibilitychange', onVisible);
	};
}

export function remaining(t: Timer, now = timers.now) {
	return Math.max(0, Math.ceil((t.endsAt - now) / 1000));
}

export function isRinging(t: Timer, now = timers.now) {
	return !t.acknowledged && t.endsAt <= now;
}

export function timerFor(recipeId: number, step: number, seconds: number) {
	return timers.list.find((t) => t.recipeId === recipeId && t.step === step && t.seconds === seconds);
}

export function startTimer(recipeId: number, recipeTitle: string, step: number, seconds: number) {
	unlockAudio();
	const existing = timerFor(recipeId, step, seconds);
	if (existing) stopTimer(existing.id);
	timers.list.push({
		id: `${recipeId}-${step}-${seconds}-${Date.now()}`,
		recipeId,
		recipeTitle,
		step,
		seconds,
		endsAt: Date.now() + seconds * 1000
	});
	timers.now = Date.now();
	save(timers.list);
	syncWakeLock();
}

export function stopTimer(id: string) {
	timers.list = timers.list.filter((t) => t.id !== id);
	save(timers.list);
	syncWakeLock();
}

export function addMinute(id: string) {
	const t = timers.list.find((x) => x.id === id);
	if (!t) return;
	// Abgelaufen? Dann ab jetzt eine Minute
	t.endsAt = Math.max(t.endsAt, Date.now()) + 60_000;
	t.acknowledged = false;
	save(timers.list);
	syncWakeLock();
}

export function formatClock(sec: number) {
	const h = Math.floor(sec / 3600);
	const m = Math.floor((sec % 3600) / 60);
	const s = sec % 60;
	const mm = String(m).padStart(h ? 2 : 1, '0');
	return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

// --- Bildschirm anlassen, solange ein Timer läuft
let lock: WakeLockSentinel | null = null;
async function syncWakeLock() {
	const running = timers.list.some((t) => t.endsAt > Date.now() || isRinging(t, Date.now()));
	if (!('wakeLock' in navigator)) return;
	if (running && !lock && document.visibilityState === 'visible') {
		try {
			lock = await navigator.wakeLock.request('screen');
			lock.addEventListener('release', () => (lock = null));
		} catch {
			/* z. B. Energiesparmodus */
		}
	} else if (!running && lock) {
		await lock.release();
	}
}

// --- Klingeln: kurze Töne über Web Audio (Mobilbrowser erlauben Ton nur nach einem Tipp,
// deshalb wird der AudioContext beim Starten des Timers geweckt)
let audio: AudioContext | null = null;
function unlockAudio() {
	try {
		audio ??= new AudioContext();
		if (audio.state === 'suspended') void audio.resume();
	} catch {
		audio = null;
	}
}

export function ring() {
	navigator.vibrate?.([400, 150, 400, 150, 400]);
	if (!audio) return;
	if (audio.state === 'suspended') void audio.resume();
	const t0 = audio.currentTime + 0.02;
	for (let i = 0; i < 3; i++) {
		const osc = audio.createOscillator();
		const gain = audio.createGain();
		osc.type = 'sine';
		osc.frequency.value = i === 2 ? 1175 : 880;
		const s = t0 + i * 0.28;
		gain.gain.setValueAtTime(0.0001, s);
		gain.gain.exponentialRampToValueAtTime(0.4, s + 0.02);
		gain.gain.exponentialRampToValueAtTime(0.0001, s + 0.22);
		osc.connect(gain).connect(audio.destination);
		osc.start(s);
		osc.stop(s + 0.25);
	}
}

export function acknowledge(id: string) {
	stopTimer(id);
}
