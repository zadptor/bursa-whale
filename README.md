# AI Stock Trader

A simulated stock trading platform featuring an AI agent that can execute trades on your behalf. Designed with a sleek, dark-themed UI and real-time market data visualization. This project connects to the **MooMoo API** to provide real-time data and synchronize live accounts, positions, and quotes.

## Features

- **Real-Time Market Data Stream:** Backend connects to MooMoo API to stream live quotes and K-Line data via Server-Sent Events (SSE).
- **Manual Trading:** Execute Buy and Sell market or limit orders.
- **AI Agent Trading:** Powered by Google Gemini (or mock providers) with customizable system instructions (persona). The agent is restricted to focus exclusively on MAYBANK stock.
- **Live Sync & Portfolio Management:** Periodically syncs your cash balance and positions with your real MooMoo API account. Order execution logs and transaction fees calculation included.
- **Whale Watcher & Market News:** Simulated real-time market alerts and updates.

## Tech Stack

- **Frontend:** React 18, Vite, Tailwind CSS, TypeScript
- **Backend:** Express.js, MooMoo API TCP Client (Node.js `net` module), Server-Sent Events (SSE)
- **UI Components:** Customized base components (Radix UI) styled with Tailwind.
- **Charts:** Lightweight Charts by TradingView
- **AI Integration:** `@google/genai` (Google Gemini API)

## Project Structure

```text
├── server.ts                 # Express server with Vite middleware & API endpoints
├── src
│   ├── App.tsx               # Main application component layout & composition
│   ├── main.tsx              # React entry point
│   ├── types.ts              # Global TypeScript interfaces
│   ├── index.css             # Global Tailwind CSS and fonts
│   ├── components
│   │   ├── Chart.tsx                # Context-aware chart component
│   │   ├── AgentPanel.tsx           # AI Agent chat interface
│   │   ├── AgentSettingsDialog.tsx  # Configuration for AI Agent settings
│   │   ├── ConfirmOrderDialog.tsx   # Order confirmation modal
│   │   ├── TradePanel.tsx           # Manual trading controls
│   │   └── ui/                      # Reusable modular UI components
│   ├── hooks
│   │   └── useAgent.ts              # Custom hook encapsulating AI agent logic
│   └── lib
│       ├── tradeUtils.ts            # Trade calculation and utility functions
│       └── utils.ts                 # General utility functions (clsx, tailwind-merge)
```

## Getting Started

### Prerequisites

- Node.js (v18 or higher recommended)
- npm
- Python 3
- `futu-api` Python package, which provides the official MooMoo API Python bindings
- **MooMoo API** running locally and logged in. The default config expects `127.0.0.1:11111`.

### Installation

1. Install dependencies:

   ```bash
   npm install
   ```

2. Install the MooMoo API Python SDK used by account sync:

   ```bash
   pip install futu-api
   ```

3. Set up environment variables:

   Ensure your AI Studio environment has the Gemini API Key, or create a `.env` file locally:

   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   MOOMOO_API_HOST=127.0.0.1
   MOOMOO_API_PORT=11111
   ```

   Optional account-sync overrides:

   ```env
   MOOMOO_API_ACC_ID=your_preferred_account_id
   MOOMOO_API_SECURITY_FIRM=FUTUMY
   ```

### Running the Application

1. Start MooMoo API and confirm it is listening on `127.0.0.1:11111`.

2. Run the application in development mode. This starts both the Express API server and Vite frontend:

```bash
npm run dev
```

On Windows PowerShell, if `npm` is blocked by the execution policy, use:

```powershell
npm.cmd run dev
```

The application will be accessible at `http://localhost:3000`.

To verify MooMoo API account sync, open:

```text
http://localhost:3000/api/account
```

The response should include `moomooApi.accountFound: true` and `moomooApi.lastError: null`.

### Building for Production

To build the frontend application and serve it statically via the Express server:

```bash
npm run build
npm start
```

On Windows PowerShell:

```powershell
npm.cmd run build
npm.cmd start
```

## Naming Conventions and Best Practices

- **Components:** PascalCase (e.g., `TradePanel.tsx`, `ConfirmOrderDialog.tsx`).
- **Hooks:** camelCase with `use` prefix (e.g., `useAgent.ts`).
- **Utilities/Libraries:** camelCase (e.g., `tradeUtils.ts`).
- **Types/Interfaces:** Defined in `types.ts` using PascalCase.
- **State Management:** Local component state with React Hooks (`useState`, `useEffect`, `useRef`).
- **Styling:** Tailwind CSS utility classes are utilized inline for scoped, modular styling.
- **SOLID Principles:** The architecture leverages standard clean code principles—extracting logic like AI interaction into custom hooks (`useAgent`) and breaking out discrete UI views into separated, responsible components.

## License

This project is licensed under the MIT License.
