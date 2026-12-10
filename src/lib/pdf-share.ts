/** PDF eines Rezepts holen und teilen bzw. speichern – von der Rezeptseite und aus der PDF-Ansicht. */

export function pdfFileName(title: string) {
	return `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Rezept'}.pdf`;
}

export async function fetchPdf(href: string, title: string): Promise<File> {
	const res = await fetch(href);
	if (!res.ok) throw new Error(String(res.status));
	return new File([await res.blob()], pdfFileName(title), { type: 'application/pdf' });
}

/** Als Datei speichern (ohne die Seite zu verlassen – wichtig in der installierten App). */
export function downloadFile(file: File) {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(file);
	a.download = file.name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Teilen-Menü des Handys; ohne Teilen-Menü (z. B. am Rechner) wird gespeichert. */
export async function shareOrDownload(file: File, title: string) {
	if (navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file], title });
		} catch (err) {
			if ((err as DOMException).name !== 'AbortError') throw err;
		}
	} else downloadFile(file);
}

/** Läuft die Seite als installierte App (ohne Browser-Leiste)? */
export function isStandalone() {
	return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}
