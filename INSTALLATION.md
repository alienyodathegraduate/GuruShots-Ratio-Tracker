# GuruShots Ratio Tracker - Installation Guide

## Requirements

- Google Chrome desktop browser.
- Access to GuruShots.
- The GuruShots Ratio Tracker project folder extracted on your computer.

This extension is loaded manually in Chrome. It is not installed from the Chrome Web Store.

## Step 1 - Download the Extension

1. Open the GuruShots Ratio Tracker GitHub repository.
2. Click the green **Code** button.
3. Select **Download ZIP**.
4. Extract the downloaded ZIP file to a folder on your computer.

Keep the extracted folder in a location where it will not be accidentally deleted or moved.

## Step 2 - Open Chrome Extensions

1. Open Google Chrome.
2. Enter `chrome://extensions` in the address bar.
3. Press Enter.
4. Enable **Developer mode** using the switch in the upper-right corner.

## Step 3 - Load the Extension

1. Click **Load unpacked**.
2. Browse to the extracted GuruShots Ratio Tracker project folder.
3. Select the folder that directly contains `manifest.json` and `content.js`.
4. Confirm the selection.

GuruShots Ratio Tracker should now appear in your Chrome extensions list.

## Step 4 - Use the Tracker

1. Open [GuruShots](https://gurushots.com/).
2. Sign in to your account.
3. Visit your active regular challenges.
4. Allow the tracker a few seconds to collect the initial photo data.
5. Use the floating Ratio Tracker button to open the dashboard.
6. Hover over a tracked photo to view its votes / views ratio.

The extension creates a baseline for photos it detects in active challenges. Subsequent changes are calculated relative to that baseline.

## Updating the Extension

When a newer version is released:

1. Download the latest ZIP from the GitHub repository.
2. Extract the updated project files.
3. Open `chrome://extensions`.
4. Locate GuruShots Ratio Tracker.
5. Click **Reload** after updating the local extension files.

Keep the extension in the same folder if you want to continue using the existing unpacked installation.

## Troubleshooting

**The extension does not appear in Chrome**

- Confirm that Developer mode is enabled.
- Make sure you selected the folder containing `manifest.json`, not an outer folder containing another project folder.
- Check for errors displayed on the extension card in `chrome://extensions`.

**The tracker does not show any photos**

- Confirm that you are signed in to GuruShots.
- Open an active regular challenge.
- Allow a few seconds for the page to load its photo data.
- Refresh the GuruShots page and check again.

**The ratio is not available**

- A ratio requires additional views after the saved baseline.
- Results based on fewer than 100 additional views are marked as low data.

## Data and Privacy

Tracking data is stored locally in the browser for the GuruShots website. The extension does not synchronize tracking data to an external server.

You can clear saved tracking data using the **Clear saved data** control in the Ratio Tracker panel.

## Support

If you find the extension useful, you can support its development:

[Buy a Coffee on Ko-fi](https://ko-fi.com/grgautovoter)