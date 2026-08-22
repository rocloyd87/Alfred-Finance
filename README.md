# Alfred Finance

**AI-Powered Personal Finance Management System**

A comprehensive Progressive Web Application (PWA) for tracking finances, investments, and debts with AI-powered insights, specifically designed for the Philippine market.

---

## 🚀 Project Status

**Current Phase:** Phase 1 - Foundation & Core Structure (In Progress)

### ✅ Completed Features

- ✓ Project structure and configuration setup
- ✓ IndexedDB database with Dexie.js wrapper
- ✓ LocalStorage service for settings
- ✓ Transaction service with CRUD operations
- ✓ Basic dashboard with financial overview
- ✓ Manual transaction entry form
- ✓ Responsive layout (mobile-first design)
- ✓ Dark mode support
- ✓ Service worker for offline capability
- ✓ PWA manifest for installable app
- ✓ Real-time balance calculations
- ✓ Expense categorization
- ✓ Recent transactions display
- ✓ Basic charts (Chart.js integration)

### 🚧 In Development

- Investment tracking module
- Debt management
- AI advisor integration
- ✓ OCR receipt & statement scanning ([`docs/OCR_MODULE.md`](docs/OCR_MODULE.md)) — needs a deployed service
- Google Sheets integration
- Advanced reporting

---

## 🎯 Features Overview

### Core Functionality
- **Transaction Tracking**: Income, expenses, and transfers
- **Dashboard**: Real-time financial overview with charts
- **Categories**: Auto-categorization with AI
- **Multi-Currency**: Primary support for PHP (₱)
- **Offline-First**: Works without internet connection
- **Data Export**: Backup and export capabilities

### Future Features (Upcoming Phases)
- AI-powered financial advisor (Google Gemini)
- Receipt OCR scanning (self-hosted PaddleOCR)
- Investment portfolio tracking (PSE stocks, crypto, mutual funds)
- Debt payoff calculators (snowball/avalanche methods)
- Google Sheets bidirectional sync
- Budget management and alerts
- Advanced reporting (P&L, Balance Sheet, Cash Flow)

---

## 📋 Prerequisites

### Required
- Modern web browser (Chrome, Firefox, Safari, Edge)
- IndexedDB support
- LocalStorage enabled
- JavaScript enabled

### Optional (for full features)
- HTTPS hosting (for PWA installation)
- Google Gemini API key (for AI features)
- Google Sheets API credentials (for sync)

---

## 🛠️ Technology Stack

### Frontend
- **HTML5** - Semantic markup
- **CSS3** - Modern styling with custom properties
- **JavaScript (ES6+)** - Modular architecture with ES modules
- **Tailwind CSS** - Utility-first CSS framework (via CDN)
- **DaisyUI** - Pre-built Tailwind components

### Data Management
- **IndexedDB** - Primary client-side database
- **Dexie.js** - IndexedDB wrapper for simplified queries
- **LocalStorage** - Settings and preferences

### Visualization
- **Chart.js** - Data visualization and charts

### PWA Features
- **Service Worker** - Offline functionality and caching
- **Web App Manifest** - Installable app configuration
- **Cache API** - Asset caching for offline use

### Future Integrations
- **Google Gemini API** - AI-powered financial analysis
- **PaddleOCR** - self-hosted OCR for receipts and bank statements ([`services/ocr`](services/ocr))
- **Google Sheets API** - Data synchronization
- **PSE API** - Philippine stock market data
- **CoinGecko API** - Cryptocurrency prices

---

## 🚀 Getting Started

### Installation

1. **Clone or download the repository**
   ```bash
   git clone https://github.com/yourusername/alfred-finance.git
   cd alfred-finance
   ```

2. **Serve the application**
   
   You can use any local web server. Here are some options:

   **Option A: Python HTTP Server**
   ```bash
   # Python 3
   python -m http.server 8000
   
   # Python 2
   python -m SimpleHTTPServer 8000
   ```

   **Option B: Node.js http-server**
   ```bash
   npx http-server -p 8000
   ```

   **Option C: VS Code Live Server**
   - Install "Live Server" extension in VS Code
   - Right-click `index.html` and select "Open with Live Server"

3. **Open in browser**
   ```
   http://localhost:8000
   ```

4. **Install as PWA (optional)**
   - In Chrome: Click the install icon in the address bar
   - In Edge: Click the app icon in the address bar
   - On mobile: Add to Home Screen

### First Time Setup

1. **Add your first transaction**
   - Click "Add Transaction" button
   - Fill in the transaction details
   - Click "Save Transaction"

2. **Explore the dashboard**
   - View your balance and statistics
   - Check expenses by category chart
   - Review recent transactions

3. **Connect document scanning** (optional)
   - Deploy the OCR module ([`docs/OCR_MODULE.md`](docs/OCR_MODULE.md))
   - Settings → Document Scanning: add the URL and API key, then Test Connection
   - Use **Scan** in the header or **Import Statement** on the dashboard

---

## 📁 Project Structure

```
alfred-finance/
├── index.html              # Main entry point
├── manifest.json           # PWA manifest
├── service-worker.js       # Service worker for offline
├── README.md              # This file
├── assets/
│   ├── css/
│   │   └── main.css       # Custom styles
│   ├── js/
│   │   ├── app.js         # Main application file
│   │   ├── config.js      # Configuration constants
│   │   ├── data/
│   │   │   ├── DatabaseManager.js    # IndexedDB wrapper
│   │   │   └── StorageService.js     # LocalStorage manager
│   │   ├── services/
│   │   │   └── TransactionService.js # Transaction logic
│   │   ├── components/
│   │   │   └── ReceiptScanner.js     # Scan / review / import UI
│   │   ├── integrations/
│   │   │   └── OcrService.js         # Client for the self-hosted OCR module
│   │   └── utils/         # Utility functions (coming soon)
│   ├── icons/            # PWA icons (need to be created)
│   └── images/           # UI images
├── services/
│   └── ocr/              # PaddleOCR microservice (FastAPI + Docker)
├── deploy/
│   └── hetzner/          # VPS stack: docker compose, Caddy, installer
├── docs/
│   ├── OCR_MODULE.md     # Deploying and using the OCR module
│   └── MODULES.md        # Adding further self-hosted modules
├── tests/
│   └── e2e/              # Browser test of the scan/import flow
└── pages/                # Additional page templates (coming soon)
```

---

## 💾 Data Storage

### IndexedDB (Primary Storage)

Alfred Finance uses IndexedDB for storing all financial data:

- **Transactions**: Income, expenses, transfers
- **Investments**: Stocks, crypto, mutual funds (coming soon)
- **Debts**: Loans, credit cards, mortgages (coming soon)
- **Budgets**: Category budgets and limits (coming soon)
- **AI Insights**: Recommendations and alerts (coming soon)

### LocalStorage (Settings)

User preferences and settings are stored in LocalStorage:

- Theme preference (light/dark)
- Currency settings
- API keys (encrypted)
- Last sync timestamp
- User preferences

### Data Privacy

- All data is stored locally on your device
- No data is transmitted to external servers (except when using optional sync features)
- API keys are stored encrypted
- You can export and backup your data anytime

---

## 🎨 Customization

### Theme

Toggle between light and dark mode using the theme switcher in the header.

### Currency

Default currency is PHP (₱). This can be configured in the settings (coming soon).

### Categories

Default categories are provided, but you can customize them in the settings (coming soon).

---

## 🐛 Troubleshooting

### App won't load
- Clear browser cache and reload
- Check browser console for errors
- Ensure JavaScript is enabled

### Data not saving
- Check if IndexedDB is enabled in your browser
- Check available storage space
- Try clearing old data

### PWA installation issues
- Ensure you're using HTTPS (required for PWA)
- Check if manifest.json is accessible
- Verify service worker registration

### Offline mode not working
- Ensure service worker is registered
- Check browser console for service worker errors
- Try unregistering and re-registering the service worker

---

## 🔒 Security

### Current Implementation
- Client-side data storage (IndexedDB, LocalStorage)
- No server-side processing
- Data stays on your device

### Planned Security Features (Phase 6)
- Master password protection
- AES-256 encryption for sensitive data
- Biometric authentication (WebAuthn)
- Session timeout
- Secure API key storage

---

## 📅 Development Roadmap

### Phase 1: Foundation ✅ (Current)
- Basic structure and core functionality
- Transaction management
- Dashboard with charts
- Offline capability

### Phase 2: Data Capture (3 weeks)
- OCR receipt scanning
- PDF parsing for bank statements
- Copy-paste data import
- Google Sheets integration

### Phase 3: Investment & Debt Tracking (2.5 weeks)
- PSE stock integration
- Cryptocurrency tracking
- Mutual fund management
- Debt payoff calculators

### Phase 4: AI Intelligence Layer (2.5 weeks)
- Google Gemini integration
- Auto-categorization
- Spending analysis
- AI advisor dashboard

### Phase 5: Integrations & Enhancements (2 weeks)
- YNAB integration
- Advanced reports
- Goals tracking
- Budget management

### Phase 6: Security & Polish (2 weeks)
- Data encryption
- Performance optimization
- Accessibility improvements
- Cross-browser testing

**Total Timeline:** 12-16 weeks

---

## 🤝 Contributing

This is currently a personal project. Contributions, suggestions, and feedback are welcome!

### How to Contribute
1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

---

## 📝 License

This project is open source and available under the MIT License.

---

## 📧 Contact & Support

For questions, suggestions, or bug reports, please open an issue on GitHub.

---

## 🙏 Acknowledgments

### Libraries & Frameworks
- Tailwind CSS
- DaisyUI
- Chart.js
- Dexie.js
- Font Awesome

### APIs (Planned)
- Google Gemini API
- CoinGecko API
- PSE/Phisix API
- Google Sheets API

---

## ⚠️ Disclaimer

Alfred Finance is a personal finance management tool. It is not intended to provide professional financial advice. Always consult with a qualified financial advisor for important financial decisions.

---

**Built with ❤️ for better financial management**

*Version 1.0.0 - Phase 1*
