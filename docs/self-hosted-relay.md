# Eigener Relay für Zugriff über Mobilfunk (Selbst-Hosting)

Die Planer (Cable / Light / MultiCam) synchronisieren live über **y-webrtc** —
die Geräte verbinden sich **peer-to-peer** (WebRTC), die Plandaten laufen also
**nicht** über einen zentralen Server. Nötig ist nur ein kleiner **Signaling-
Relay**, der die Verbindung vermittelt. Über **mobile Daten** funktioniert das,
sobald dieser Relay öffentlich erreichbar ist.

Grundsatz: **Jeder hostet seinen eigenen Relay** — keine Abhängigkeit von einem
fremden Dienst, DSGVO-freundlich, volle Kontrolle. Ohne eigenen Relay greifen
die öffentlichen y-webrtc-Server (Default) — okay zum Testen, nicht für Produktiv.

## 0. Der Vorgabe-Relay `relay.zumpelars.de` (#869)

Ohne eigenen Eintrag nutzt die App `wss://relay.zumpelars.de` (dazu den
lokalen LAN-Server und den öffentlichen y-webrtc-Server als Reserve). Mit
Konto der Gerätebibliothek holt sie sich außerdem kurzlebige TURN-Zugangsdaten
für den coturn daneben (`/api/turn-credentials`, 12 h gültig) — ein TURN ohne
Konto gibt es nicht, sonst wäre er ein offenes Relay auf Kosten des VPS.
Eigener Relay und „Nur lokal" bleiben wählbar und haben Vorrang.

| Was den Server berührt | Was nicht |
|---|---|
| Raumkennung, IP-Adressen, Verbindungsaufbau (SDP) — nur im Speicher | der Plan: Updates laufen Ende-zu-Ende zwischen den Geräten, mit Raum-Passwort verschlüsselt |
| TURN: Nutzdaten im Durchlauf, wenn P2P scheitert (verschlüsselt, nicht gespeichert) | irgendetwas auf Platte |

Betrieb: `relay.zumpelars.de` läuft auf demselben Server wie die
Gerätebibliothek. Begrenzt ist er auf 96 MB/0,25 CPU für den Relay und
128 MB/0,5 CPU für coturn, auf 500 kB/s je Sitzung und 5 MB/s gesamt sowie
auf den Portbereich 49160–49200. Weiterleitungen in private Netze gibt es
nicht. TURN-Zugangsdaten bekommen nur Konten mit dem Pro-Paket „Cloud“ der
Gerätebibliothek; ohne Pro fällt die Zusammenarbeit auf öffentliche Reserve
oder LAN zurück. Bausteine liegen in `deploy/relay/`. Das TURN-Secret
entsteht auf dem Server und landet nie im Repo. Zugänge, Pfade und Abläufe
für den eigenen Server stehen im privaten Betriebshandbuch, nicht hier.

## 1. Relay starten

Der Relay ist ein einzelnes Node-Skript ohne Electron-Abhängigkeit:

```bash
# aus dem Repo:
PORT=4444 npm run relay
# oder direkt (nur `ws` als Dependency nötig):
PORT=4444 node scripts/signaling-server.mjs
```

Er hört auf `ws://0.0.0.0:4444` und vermittelt nur Signaling (Räume/Topics).

Grenzen per Umgebungsvariable:

| Variable | Vorgabe | Wirkung |
|---|---|---|
| `ALLOWED_ORIGINS` | `https://larszu.github.io,https://devices.zumpelars.de,file://,null` | Komma-Liste erlaubter Origins. Ohne Origin (Desktop, Node) und `http://localhost:*` sind immer erlaubt; `*` schaltet die Prüfung ab. Eigene Web-Ausgabe hier eintragen. |
| `MAX_PAYLOAD` | `65536` | größte Nachricht in Byte; darüber wird getrennt |
| `PUBLISH_RATE` / `PUBLISH_BURST` | `20` / `100` | Token-Bucket je Verbindung für `publish`; Überschuss wird verworfen |
| `MAX_CONNECTIONS` / `MAX_PER_IP` / `MAX_TOPICS` | `1000` / `50` / `50` | Verbindungen gesamt, je IP, Räume je Verbindung |

## 2. Öffentlich + verschlüsselt erreichbar machen (wss://)

Mobile Browser verlangen **wss://** (TLS). Stelle den Relay hinter einen
Reverse-Proxy mit Zertifikat (z. B. Caddy — automatisches Let's-Encrypt):

```
# Caddyfile
relay.example.com {
    reverse_proxy 127.0.0.1:4444
}
```

Alternativ nginx mit `proxy_pass` + `Upgrade`/`Connection`-Headern für WebSocket.
Als Dauerläufer: systemd-Service oder `pm2 start scripts/signaling-server.mjs`.

## 3. TURN für Mobilfunk-NAT (empfohlen)

Im Mobilfunk (Carrier-Grade-NAT) klappt reines STUN oft nicht — dann kommt keine
P2P-Verbindung zustande. Abhilfe: ein eigener **TURN-Server** (coturn):

```bash
# grob:
apt install coturn
# /etc/turnserver.conf: realm, listening-port=3478, lt-cred-mech, user=...:...
```

Die TURN-Zugangsdaten trägst du in der App unter **Zusammenarbeit →
STUN-/TURN-Server** ein — eine Zeile je Server, Felder mit `|` getrennt:

```
stun:stun.example.com:3478
turn:turn.example.com:3478|benutzer|geheim
turns:turn.example.com:5349|benutzer|geheim
```

Getrennt wird mit `|` und nicht mit `:` oder `@`, weil coturn-Passwörter aus
`lt-cred-mech` beides regelmäßig enthalten. Eine Zeile ohne bekanntes Schema —
oder ein `turn:` ohne Zugangsdaten, das jede Allocation abwiese — meldet das
Panel als „Nicht verwertbar", statt sie stillschweigend zu verwerfen.

**Jeder Teilnehmer trägt seinen eigenen TURN-Server ein.** Die Zugangsdaten
bleiben auf dem jeweiligen Rechner: sie stehen weder im Einladungslink noch in
der mDNS-Ankündigung der Session. Ein Einladungslink wird in einen Chat
gepastet — ein TURN-Passwort, das dort mitfährt, ist damit veröffentlicht.

Ohne eingetragene Server gelten die Default-STUN-Server der WebRTC-Bibliothek
(Google und Twilio); sie sehen die öffentliche IP-Adresse, nicht den Plan. Die
reichen im WLAN meist; zwischen zwei Netzen hinter symmetrischem NAT reichen
sie nicht.

## 4. In der App eintragen

**Zusammenarbeit** (Collab-Panel) → **Signaling-Server**:

```
wss://relay.example.com
```

Alle Teilnehmer tragen denselben Relay + denselben **Raum** ein → sie finden sich
auch über Mobilfunk. Der **„Nur lokal"-Schalter** nutzt ausschließlich
das lokale Netz (mDNS/LAN) — für sensible Umgebungen. Relays außerhalb des LAN
und alle STUN-/TURN-Server bleiben dann unbenutzt, auch die Vorgaben der
Bibliotheken, ebenso Teilnehmer mit öffentlicher Adresse. Als LAN gelten private
und Link-Local-Adressen, `.local`, `.home.arpa`, `.internal` und Namen ohne
Punkt; VPN-Adressen aus `100.64.0.0/10` (Tailscale) zählen nicht dazu.

## Sicherheit

- Der Relay sieht **keine Plandaten** (nur verschlüsselte WebRTC-Handshakes).
- Der **Raumname** ist das gemeinsame Geheimnis — wähle einen nicht-ratbaren
  Namen (und optional das Collab-Passwort). Wer Raum + Relay kennt, kann
  mitmachen.
- Für maximale Abschottung: **„Nur lokal"** aktivieren — dann spricht die
  Zusammenarbeit nichts außerhalb des LAN an. Der Schalter gilt je Rechner;
  jeder Teilnehmer setzt ihn selbst.
