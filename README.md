# Afterglow

Neon lyrics for whatever you play on Spotify, for Windows.

**[Download the latest version](https://github.com/abidurrahman6598-lgtm/afterglow/releases/latest)** (Afterglow-Setup.exe)

## Install
Run `Afterglow-Setup.exe`. If Windows warns you, click **More info**, then **Run anyway**.
Afterglow updates itself when a new version is out.

## Connect Spotify (once)
1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and press **Create app**.
2. Under **Redirect URIs** add `http://127.0.0.1:43821/callback`, tick **Web API**, and press **Save**.
3. Copy the **Client ID** into Afterglow and press **Connect Spotify**.

You need Spotify Premium.

## What it does
- Synced lyrics in nine views, with a neon glow that follows the music
- Glow around your whole screen, and a floating lyrics bar
- Skip, pause, seek, volume, shuffle, repeat and like, straight from the app
- Tap-to-time lyrics, lyric cards, tray icon, hotkeys, Discord status

Lyrics come from [LRCLIB](https://lrclib.net).

## Building it yourself
```
npm install
npm start
```
`tools/` has the scripts that build the app page and the tests.
