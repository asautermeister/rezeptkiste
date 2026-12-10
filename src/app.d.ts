declare global {
	namespace App {
		interface Locals {
			user: { id: number; name: string; role: 'admin' | 'member'; hasPassword: boolean } | null;
		}
	}
}

export {};
