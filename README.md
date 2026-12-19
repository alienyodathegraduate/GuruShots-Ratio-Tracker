# GuruShots Ratio Tracker v1.1.0

A lightweight Chrome extension that tracks how a photo's votes and views change while it is in regular GuruShots challenges.

The tracker records a local baseline when a photo enters an active challenge and calculates the additional votes received relative to additional views.

## Features

- Tracks photos in regular challenges with 2, 3, or 4 photos.
- Detects challenge entries using data that GuruShots already loads.
- Saves each photo's votes and views as a local baseline.
- Displays the votes / views ratio when hovering over a tracked photo.
- Provides a floating dashboard with tracked photos in active challenges.
- Supports dragging the dashboard button and remembers its position.
- Uses an install-time baseline for photos already in challenges when the extension is first installed.
- Starts a new baseline when a photo leaves a challenge and later re-enters it.
- Includes a direct Ko-fi support link in the tracker panel.

## How the Ratio Works

The tracker calculates:

`(current votes - baseline votes) / (current views - baseline views)`

The result represents additional votes per additional view since the saved baseline.

If there are no new views yet, the ratio is not available. Results based on fewer than 100 additional views are marked as low data.

## Screenshots

### Ratio Tracker Dashboard

![GuruShots Ratio Tracker dashboard with Ko-fi support link](screenshots/ratio-tracker-panel.png)

### Photo Ratio Tooltip

![Votes and views ratio tooltip](screenshots/photo-ratio-tooltip.png)

### Ko-fi Support

![Buy a Coffee support link](screenshots/ratio-tracker-kofi-support.png)

## Installation

GuruShots Ratio Tracker is installed manually in Chrome using Developer mode.

See **[INSTALLATION.md](INSTALLATION.md)** for the complete step-by-step guide.

## Data and Privacy

- Tracking data is stored locally in the browser's `localStorage` for `gurushots.com`.
- Tracking data is not synchronized to an external server by this extension.
- The extension reads photo statistics through the GuruShots `get_image_data` endpoint.
- The extension does not write data to GuruShots.
- Photo descriptions are never modified.
- Saved tracking data can be cleared from the Ratio Tracker panel.

Clearing saved data removes the stored baselines.

## Support

If you find GuruShots Ratio Tracker useful, you can support its development:

[Buy a Coffee on Ko-fi](https://ko-fi.com/grgautovoter)

## Version

**1.1.0**