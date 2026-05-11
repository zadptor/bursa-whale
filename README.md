# AI Stock Trader

A simulated stock trading platform featuring an AI agent that can execute trades on your behalf. Designed with a sleek, dark-themed UI and real-time market data visualization.

## Features

- **Real-Time Market Data Simulation:** Live chart visualization using Lightweight Charts.
- **Manual Trading:** Execute Buy and Sell market or limit orders.
- **AI Agent Trading:** Powered by Google Gemini (or mock providers) with customizable system instructions (persona). The agent can interact with your portfolio and execute trades securely.
- **Whale Watcher & Market News:** Simulated real-time market alerts and updates.
- **Portfolio Management:** Real-time calculation of portfolio balance, holdings, and order logs.

## Tech Stack

- **Frontend:** React 18, Vite, Tailwind CSS, TypeScript
- **UI Components:** Customized base components (Radix UI) styled with Tailwind.
- **Charts:** Lightweight Charts by TradingView
- **Icons:** Lucide React
- **Animations:** Motion (Framer Motion)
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

### Installation

1. Install dependencies:

   ```bash
   npm install
   ```

2. Set up environment variables:

   Ensure your AI Studio environment has the Gemini API Key, or create a `.env` file locally:

   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

### Running the Application

To run the application in development mode (starts both the Express server and Vite frontend):

```bash
npm run dev
```

The application will be accessible at `http://localhost:3000`.

### Building for Production

To build the frontend application and serve it statically via the Express server:

```bash
npm run build
npm start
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
