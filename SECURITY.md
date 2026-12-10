# Sicherheit

Bitte Sicherheitslücken **nicht** als öffentliches Issue melden, sondern vertraulich über
GitHub: *Security → Report a vulnerability* in diesem Repository.

Hilfreich sind: betroffene Version bzw. Commit, Schritte zum Nachstellen und die mögliche Auswirkung.
Ich melde mich in der Regel innerhalb einer Woche.

Unterstützt wird jeweils die neueste Version (`latest` bzw. der aktuelle Stand von `main`).

## Hinweise für den Betrieb

- Die App nur hinter einem Reverse Proxy mit HTTPS betreiben; der Port ist standardmäßig nur an
  `127.0.0.1` gebunden.
- `SESSION_SECRET` lang und zufällig wählen (`openssl rand -base64 48`), `.env` mit `chmod 600` schützen.
- Das gemeinsame `APP_PASSWORD` in der *Verwaltung* abschalten, sobald alle ein eigenes Passwort haben.
