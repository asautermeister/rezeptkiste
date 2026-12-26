/** Meldung des Browsers über seine Koch-Timer (POST /timer) */
export interface TimerReport {
	/** neu oder geändert; `left` = Restzeit in Millisekunden */
	running: { id: string; recipe: number; step: number; seconds: number; left: number }[];
	/** Kennungen beendeter Timer */
	stopped: string[];
}
