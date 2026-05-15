# 🔐 Ultra-Secure Chat

**E2E encrypted messaging on the Internet Computer — powered by real vetKD**

Private chat rooms, one-on-one direct messaging, and genuine end-to-end encryption where keys are derived by the IC distributed threshold system — never stored, never transmitted.

## Features

- **Real IC vetKD encryption** — keys derived by the Internet Computer's distributed threshold system
- **Private chat rooms** with identity-bound access control
- **One-on-one direct messaging** with per-DM encryption context
- **Session salts** for forward secrecy — rotate keys at any time
- **Sender names** displayed above every message
- **Delete rooms and individual messages**
- **Push notifications** for Android and iOS
- **AI chatbot integration** (Ollama support)
- **PWA** — installable on home screen
- **Internet Identity** authentication

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Blockchain** | Internet Computer (ICP) |
| **Backend** | Motoko + vetKD |
| **Frontend** | React 19 + Vite + TypeScript |
| **UI** | shadcn/ui + Tailwind CSS |
| **Auth** | Internet Identity |
| **Crypto** | vetKD + Web Crypto API |
| **Package Manager** | pnpm + mops |

## Architecture

```
┌─────────────────────────────────┐
│  IC Canister (Motoko Backend)   │
│  ┌───────────────────────────┐  │
│  │  vetKD Key Derivation     │  │
│  │  Room/DM Management       │  │
│  │  Message Store            │  │
│  │  Access Control           │  │
│  └───────────────────────────┘  │
└─────────────────────────────────┘
           ▲           │
           │  Candid   │
           │  API      │
           ▼           ▼
┌─────────────────────────────────┐
│  React Frontend (Vite + TS)     │
│  ┌───────────────────────────┐  │
│  │  shadcn/ui Components     │  │
│  │  vetkd Client Library     │  │
│  │  Internet Identity Auth   │  │
│  │  PWA + Push Notifications │  │
│  └───────────────────────────┘  │
└─────────────────────────────────┘
```

## Getting Started

### Prerequisites

- [DFX SDK](https://internetcomputer.org/docs/current/developer-docs/setup/install/) (v0.20+)
- [Node.js](https://nodejs.org/) 18+
- [pnpm](https://pnpm.io/) 9+
- [mops](https://mops.one/) (Motoko package manager)

### Setup

```bash
# Install frontend dependencies
cd src/frontend
pnpm install --prefer-offline

# Install backend dependencies
cd ../backend
mops install

# Back to root
cd ../..

# Generate bindings (frontend ↔ backend)
pnpm bindgen
```

### Development

```bash
# Start local IC replica
dfx start --background

# Deploy canisters locally
dfx deploy

# Frontend dev server
cd src/frontend
pnpm dev
```

### Build & Deploy

```bash
# Build frontend
cd src/frontend
pnpm build

# Deploy to IC mainnet
cd ../..
dfx deploy --network ic
```

## Security Model

- **Keys never leave the IC** — vetKD derives encryption keys inside the threshold system
- **Identity-bound** — each Internet Identity gets unique encryption keys
- **Forward secrecy** — session salts can be rotated at any time
- **Per-room/per-DM contexts** — separate encryption contexts for each conversation

## License

MIT
