/** Gang eines Rezepts – feste Auswahl, damit z. B. „Was koche ich heute?“ nur Hauptgerichte zieht. */
export const COURSES = ['hauptgericht', 'vorspeise', 'suppe', 'salat', 'beilage', 'nachspeise', 'gebaeck', 'sonstiges'] as const;
export type Course = (typeof COURSES)[number];

export const COURSE_LABEL: Record<Course, string> = {
	hauptgericht: 'Hauptgericht',
	vorspeise: 'Vorspeise',
	suppe: 'Suppe',
	salat: 'Salat',
	beilage: 'Beilage',
	nachspeise: 'Nachspeise',
	gebaeck: 'Kuchen & Gebäck',
	sonstiges: 'Sonstiges'
};

/** Gemeinsame Regel für Erkennung und Nachträge – süße Hauptgerichte sind der Knackpunkt. */
export const COURSE_RULE = `Gang des Rezepts:
- "hauptgericht": wird als Mahlzeit gegessen – auch süße Hauptgerichte wie Kaiserschmarrn, Dampfnudeln,
  Germknödel, Pfannkuchen, Arme Ritter, Grießbrei, Milchreis oder Apfelstrudel/Strudel als Mahlzeit;
  ebenso Eintöpfe, Aufläufe, Pasta, Pizza, Quiche.
- "suppe": Suppen, die als Vorspeise oder kleine Mahlzeit gedacht sind (Eintöpfe sind "hauptgericht").
- "nachspeise": Pudding, Creme, Mousse, Eis, Kompott, Grütze, Tiramisu, Obstsalat.
- "gebaeck": Kuchen, Torten, Kekse, Plätzchen, Brot, Brötchen, Hefezopf.
- "vorspeise", "salat", "beilage" (Knödel, Spätzle, Kartoffelsalat als Beilage, Soßen), sonst "sonstiges"
  (Getränke, Marmelade, Gewürzmischungen, Grundrezepte).`;
