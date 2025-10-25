# Alfred Finance - Quick Start Guide ⚡

Get Alfred Finance running in **under 5 minutes**!

---

## Step 1: Open a Terminal/Command Prompt

**Windows:** Press `Win + R`, type `cmd`, press Enter  
**Mac:** Press `Cmd + Space`, type `terminal`, press Enter  
**Linux:** Press `Ctrl + Alt + T`

---

## Step 2: Navigate to the Project Folder

```bash
cd path/to/alfred-finance
```

*Replace `path/to/alfred-finance` with the actual path where you saved the project*

---

## Step 3: Start the Web Server

### If you have Python:

```bash
python -m http.server 8000
```

### If you have Node.js:

```bash
npx http-server -p 8000
```

### If you have VS Code:

1. Open the `alfred-finance` folder in VS Code
2. Install "Live Server" extension
3. Right-click on `index.html`
4. Click "Open with Live Server"

---

## Step 4: Open in Browser

Open your web browser and go to:

```
http://localhost:8000
```

---

## Step 5: Add Your First Transaction

1. Click the blue **"Add Transaction"** button
2. Fill in:
   - **Type:** Expense (or Income)
   - **Amount:** 100
   - **Date:** Today
   - **Category:** Food & Dining
   - **Description:** Lunch (optional)
3. Click **"Save Transaction"**

---

## ✅ Done!

You should now see:
- Your transaction on the dashboard
- Updated balance
- A chart (after adding a few more transactions)

---

## 🎯 What to Do Next

### Add More Transactions
Add 5-10 transactions to see the dashboard come alive with:
- Income and expense totals
- Balance calculations
- Category breakdown chart
- Recent transaction list

### Try Dark Mode
Click the moon icon (🌙) in the header to toggle dark mode

### Install as an App
Look for the install icon in your browser's address bar and click it to install Alfred Finance as a desktop/mobile app

### Test Offline Mode
1. Add some transactions
2. Turn off your internet
3. Refresh the page
4. Everything still works! 🎉

---

## 🐛 Troubleshooting

**"Cannot GET /"** → You need to start a web server (see Step 3)

**Nothing happens when I click buttons** → Check browser console (F12) for errors

**Page won't load** → Make sure you're using `http://localhost:8000` not `file:///`

**Python not found** → [Download Python](https://www.python.org/downloads/)

**Node.js not found** → [Download Node.js](https://nodejs.org/)

---

## 📚 More Information

- **Full Documentation:** See `README.md`
- **Setup Guide:** See `SETUP.md`
- **Project Status:** See `PROJECT_STATUS.md`
- **Icon Guide:** See `assets/icons/ICONS_README.md`

---

## 💡 Pro Tips

1. **Use Chrome or Edge** for best PWA experience
2. **Add sample data** to see all features
3. **Install as PWA** for native app feel
4. **Enable dark mode** to save battery on mobile
5. **Test offline** to see PWA magic

---

## 🎉 Enjoy Alfred Finance!

Start tracking your finances better today!

**Questions?** Check the documentation or create an issue on GitHub.

---

*Version 1.0.0 | Phase 1*
