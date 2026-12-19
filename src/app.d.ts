declare global {
	namespace App {
		interface Locals {
			user: { id: number; name: string; role: 'admin' | 'member'; /** eigenes Passwort oder PocketID – sonst nur das gemeinsame Passwort */ ownLogin: boolean } | null;
		}
	}
}

export {};
