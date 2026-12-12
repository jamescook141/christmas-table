# Christmas Table

A small, shared, no-account Christmas lunch planner. Vanilla JavaScript, HTML and CSS in the browser, a dependency-free Node.js HTTP server, Server-Sent Events for live updates and a persistent JSON file. No database server, build step, third-party fonts, analytics or external services.

## Run with Docker Compose

1. Clone this repository and open a terminal in the `christmas-table` directory.
2. Run `docker compose up -d --build`.
3. Open `http://localhost:8080` on the Docker host, or `http://<docker-host-LAN-IP>:8080` on another device on the same network.
4. Use **Share with family** after opening the app at an address your family can actually reach. A localhost link only works on the same device.

The sample menu is created on first startup. Anyone can add, change or delete dishes, requests and contributions. Select a display name (not an account), vote for the dishes you want, and volunteer to bring dishes with an optional quantity. Use the three-dot menu to manage other people's requests and contributions, or edit or delete the dish. Filter by course, coverage or your own requests and contributions. Edit lunch details to set the date, title and family note.

### Bringing food

Each dish can be claimed by one person. After someone volunteers, other guests see **Already covered** instead of the volunteer button. The person bringing it sees **I’m bringing** and can edit or remove their contribution. Anyone can still edit the existing contribution by selecting the contributor’s name or using the three-dot menu. Removing the contribution makes the dish available again. The server rejects simultaneous duplicate claims. If an older menu already contains multiple contributions for a dish, they are preserved and remain editable; no further contributions can be added until the dish is unclaimed.

### Returning and new guests

Choose an existing name on the welcome screen to continue on any device, or select **I’m someone new** to add a name. The name button lets you switch between family members. Names are case-insensitive and extra spaces are normalised. Existing selections and contributions remain attached to the same name. A guest remains on the list even if they remove all their choices. Anyone can choose any guest; this is not authentication.

### Reordering the menu

Select **Reorder menu** and use the up and down arrows to move dishes within their course. Changes save immediately and update on other devices. Choose **Done reordering** when finished. To move a dish to another course, edit its category. Votes and contributions stay attached to the dish.

### Personal menus and kitchen orders

- **My menu** shows your requested dishes by course, with a separate list of what you have volunteered to bring. You can remove choices or edit contributions directly.
- **Everyone's orders** shows each person's requested dishes, with a person filter and a printable kitchen sheet. People who have only volunteered to bring something are marked as having no food choices yet. Guests who have selected or added their name but have not chosen food are also marked as having no food choices yet.
- New visitors see a three-step welcome guide, with buttons pointing directly to the menu controls. Dismiss it when finished, or reopen it using **How to use**.

Orders are calculated from the existing shared menu and update live. The guest list is saved with the menu; upgrading older data automatically recovers names from existing requests and contributions. No manual migration or new Docker configuration is needed.

### Different host port

Edit `compose.yaml`, changing `"8080:8080"` to e.g. `"8090:8080"`, then run `docker compose up -d` again. The right-hand port stays 8080.

### Without Compose

```sh
docker build -t christmas-table .
docker run -d --name christmas-table --restart unless-stopped -p 8080:8080 -v christmas-data:/app/data christmas-table
```

### Access from outside your home

Use a private network/VPN (e.g. your existing Tailscale setup) or your own HTTPS reverse proxy. **The app intentionally has no authentication or access control.** Anyone who can reach it can read, edit and delete everything and can choose any name. A public URL is not private just because it is hard to guess. Do not store sensitive information or expose it directly to the public internet unless you accept that risk. The Docker port mapping binds to all interfaces by default; use `127.0.0.1:8080:8080` if your reverse proxy runs on the same host and you do not need direct LAN access.

The app assumes it is served at the root of a hostname, not a URL subpath. Reverse proxies must allow streaming responses to `/api/events`, disable buffering for that route and use an idle timeout longer than 15 seconds. Example Nginx location (inside your HTTPS server block, when proxying to the host port):

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 1h;
}
```

## Data and backups

The Docker named volume `christmas-data` holds `/app/data/menu.json`. Changes are written atomically before being broadcast to clients. The app is designed for a single running server instance; do not point multiple replicas at the same volume. `docker compose down` preserves your data; `docker compose down -v` **deletes** it. Rebuilding or restarting does not replace your edited menu.

Back up while running:

```sh
docker compose cp christmas-table:/app/data/menu.json ./menu-backup.json
```

To restore a valid backup, stop the service and copy the file as the node user using a temporary container (Compose v2):

```sh
docker compose stop
docker compose run --rm -T --no-deps christmas-table sh -c 'cat > /app/data/menu.json.tmp && mv /app/data/menu.json.tmp /app/data/menu.json' < menu-backup.json
docker compose up -d
```

The sample menu will return only if the data file is missing. For local development, data defaults to `./data/menu.json`.

## Local development

Node.js 22+ is required. No npm install is necessary.

```sh
npm start
npm test
```

Set `PORT` or `DATA_DIR` to override the defaults. Tests start an isolated server in a temporary directory, exercise the HTTP API, verify the live event stream and check persistence across restarts. The UI uses modern browser features (`dialog`, `EventSource` and `fetch`); use a reasonably current browser.

## API

- `GET /health` — health check
- `GET /api/state` — current menu and revision
- `GET /api/events` — SSE stream with full menu snapshots on connect and after changes
- `POST /api/action` — JSON operations: `add`, `edit`, `delete`, `vote`, `bring`, `unbring`, `event`, `register`, `move`

Operations are applied to the latest server state, rather than replacing it with a stale browser snapshot. A simultaneous edit to the same dish details is last-write-wins. Names are case-insensitive, not verified identities; use distinct names if two family members share one. Network interruptions automatically reconnect, but failed writes must be retried by the user. There is no offline queue or undo history.
