# NFC Tag Tool

A small installable web app for reading and writing NFC tags, built on the
[Web NFC API](https://developer.mozilla.org/en-US/docs/Web/API/Web_NFC_API).

## What it does

- **Read** — scans for NFC tags and shows their NDEF records (text, URLs,
  MIME payloads, etc.), with each scan saved to a local history.
- **Write** — writes plain text, URLs, Wi-Fi network credentials, or custom
  MIME-typed data to a tag. Can also erase a tag by writing an empty message.
- **History** — a local, on-device log of everything you've scanned. Nothing
  is sent to a server; `localStorage` is the only storage used.
- Installable as a PWA (add to home screen) with offline caching of the app
  shell via a service worker.

## Browser/device support

Web NFC currently only works in **Google Chrome for Android** (v89+), served
over **HTTPS** (or `http://localhost` during development). It does not work
in Safari, Firefox, desktop Chrome, or iOS at all — there is no NFC read/write
API exposed to the browser on those platforms. The app detects support on
load and shows a badge plus a warning if it's running somewhere unsupported.

You'll also need:
- NFC turned on in the phone's system settings.
- To grant the "NFC" site permission when Chrome prompts for it.
- To keep the tag steady on the back of the phone for the read/write to
  complete — placement varies by device.

## Running it locally

This is a static site with no build step or dependencies. Any static file
server works. Since Web NFC requires a secure context, use HTTPS or
`localhost`:

```bash
cd nfc-app
python3 -m http.server 8080
```

Then, on the Android phone (on the same network as your dev machine), either:

- Forward the port over USB with `adb reverse tcp:8080 tcp:8080` and browse
  to `http://localhost:8080` in Chrome, or
- Use a tunnel (e.g. `npx localtunnel --port 8080` or `ngrok http 8080`) to
  get an HTTPS URL reachable from the phone.

## Deploying

Any static host with HTTPS works, e.g. GitHub Pages, Netlify, Vercel, or
Cloudflare Pages. Point it at the `nfc-app/` directory — there's nothing to
build.

For GitHub Pages: enable Pages for this repo, set the source to the branch
containing this app, and set the folder to `/nfc-app` (or move the contents
to the repo root / a `docs/` folder, depending on your Pages configuration).

## Project layout

```
nfc-app/
├── index.html            # markup for the Read / Write / History tabs
├── styles.css             # styling (light + dark mode aware)
├── app.js                  # Web NFC logic, history, UI wiring
├── manifest.webmanifest   # PWA metadata
├── sw.js                  # offline app-shell caching
└── icons/                 # app icons
```

## Notes on the Wi-Fi record type

The "Wi-Fi network" write option encodes credentials as a standard
`WIFI:T:<security>;S:<ssid>;P:<password>;;` text record, the same format used
by Wi-Fi QR codes. Many Android phones will recognize this on scan and offer
to join the network automatically.
