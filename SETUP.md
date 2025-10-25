# Alfred Finance - Setup Guide

Quick setup guide to get Alfred Finance running on your local machine.

---

## Prerequisites Check

Before starting, ensure you have:

- ✅ A modern web browser (Chrome, Firefox, Safari, or Edge)
- ✅ A local web server (Python, Node.js, or VS Code with Live Server)
- ✅ Text editor (VS Code, Sublime Text, etc.)

---

## Quick Start (5 minutes)

### Step 1: Download the Project

```bash
# If you have git
git clone https://github.com/yourusername/alfred-finance.git
cd alfred-finance

# Or download the ZIP file and extract it
```

### Step 2: Start a Local Server

Choose one of these methods:

#### Option A: Python HTTP Server (Easiest)

```bash
# Python 3 (recommended)
python -m http.server 8000

# Python 2
python -m SimpleHTTPServer 8000
```

#### Option B: Node.js http-server

```bash
# Install globally (first time only)
npm install -g http-server

# Start server
http-server -p 8000
```

#### Option C: VS Code Live Server

1. Install "Live Server" extension in VS Code
2. Open the project folder in VS Code
3. Right-click on `index.html`
4. Select "Open with Live Server"

### Step 3: Open in Browser

```
http://localhost:8000
```

That's it! Alfred Finance should now be running.

---

## First Time Setup

### 1. Allow Permissions

When you first open the app, you may be prompted to allow:

- **Storage**: Required for saving your data locally
- **Notifications** (optional): For budget alerts and reminders

### 2. Add Your First Transaction

1. Click the "Add Transaction" button in the header
2. Fill in the form:
   - **Type**: Choose Income or Expense
   - **Amount**: Enter the amount
   - **Date**: Select the date
   - **Category**: Choose a category
   - **Description**: Optional notes
3. Click "Save Transaction"

### 3. Explore the Dashboard

You should now see:
- Your total balance
- Income and expenses for the month
- A chart showing expenses by category
- Your recent transactions

---

## Installing as a Progressive Web App (PWA)

### On Desktop (Chrome/Edge)

1. Open Alfred Finance in your browser
2. Look for the install icon (⊕) in the address bar
3. Click the icon
4. Click "Install" in the popup
5. The app will open in its own window

### On Mobile (iOS/Android)

#### iOS (Safari)
1. Open Alfred Finance in Safari
2. Tap the Share button (⎙)
3. Scroll down and tap "Add to Home Screen"
4. Tap "Add"

#### Android (Chrome)
1. Open Alfred Finance in Chrome
2. Tap the menu (⋮)
3. Tap "Install App" or "Add to Home Screen"
4. Tap "Install"

---

## Configuration (Optional)

### API Keys for Advanced Features

Some features require API keys (all free tier available):

#### Google Gemini API (for AI features)
1. Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Create a new API key
3. In Alfred Finance: Settings → API Keys → Gemini API Key
4. Paste your key and save

#### Google Sheets API (for sync)
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project
3. Enable Google Sheets API
4. Create OAuth 2.0 credentials
5. Configure in Alfred Finance settings

*Note: AI and sync features will be available in later phases*

---

## Testing the Offline Capability

1. Open Alfred Finance
2. Add a few transactions
3. Open browser DevTools (F12)
4. Go to Network tab
5. Check "Offline" mode
6. Refresh the page
7. The app should still work!

---

## Troubleshooting

### Problem: "Cannot GET /"

**Solution**: You need a web server. Use one of the methods in Step 2 above.

### Problem: Service Worker not registering

**Solution**: 
- Ensure you're using `http://localhost` (not file://)
- For HTTPS features, use a service like `ngrok` or deploy to GitHub Pages

### Problem: Data not persisting

**Solution**: 
- Check if IndexedDB is enabled in your browser
- Clear browser cache and try again
- Check browser console for errors

### Problem: Charts not displaying

**Solution**: 
- Ensure Chart.js is loading from CDN
- Check browser console for errors
- Try adding some transactions first

### Problem: App is slow

**Solution**: 
- Clear old cached data
- Check browser performance in DevTools
- Reduce number of transactions (export old data)

---

## Development Setup

If you want to modify the code:

### File Structure

```
alfred-finance/
├── index.html              # Main entry point
├── service-worker.js       # PWA service worker
├── manifest.json          # PWA manifest
├── assets/
│   ├── css/
│   │   └── main.css       # Custom styles
│   └── js/
│       ├── app.js         # Main app logic
│       ├── config.js      # Configuration
│       ├── data/          # Data layer
│       └── services/      # Business logic
```

### Making Changes

1. Edit the files you want to modify
2. Refresh the browser to see changes
3. For service worker changes:
   - Update the `CACHE_NAME` version in `service-worker.js`
   - Hard refresh (Ctrl+Shift+R or Cmd+Shift+R)

### Browser Developer Tools

- **Console**: View logs and errors
- **Application**: Inspect IndexedDB, LocalStorage, Service Worker
- **Network**: Monitor API calls and caching
- **Performance**: Profile app performance

---

## Next Steps

After basic setup:

1. ✅ **Add transactions regularly** to see meaningful data
2. ✅ **Explore categories** and customize them
3. ✅ **Try the dark mode** using the theme toggle
4. ✅ **Test offline mode** by disconnecting internet
5. ✅ **Install as PWA** for a native app experience

---

## Getting Help

### Resources
- 📖 [Full Documentation](./README.md)
- 🐛 [Report Issues](https://github.com/yourusername/alfred-finance/issues)
- 💡 [Feature Requests](https://github.com/yourusername/alfred-finance/discussions)

### Common Questions

**Q: Is my data secure?**  
A: All data is stored locally on your device. Nothing is sent to external servers unless you enable sync features.

**Q: Can I use this on multiple devices?**  
A: Yes! Each device stores data independently. Google Sheets sync (coming soon) will enable cross-device synchronization.

**Q: Is an internet connection required?**  
A: No! Alfred Finance works fully offline after the initial load.

**Q: Can I export my data?**  
A: Yes! Use the Export feature in Settings to download your data as JSON.

---

## Support the Project

If you find Alfred Finance useful:

- ⭐ Star the repository
- 🐛 Report bugs
- 💡 Suggest features
- 🤝 Contribute code
- 📢 Share with friends

---

**Happy Budgeting! 💰**

*Last updated: October 25, 2025*
