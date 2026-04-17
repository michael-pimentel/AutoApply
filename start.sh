#!/bin/bash
set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${GREEN}=============================${NC}"
echo -e "${GREEN}   AutoApply Startup${NC}"
echo -e "${GREEN}=============================${NC}"
echo ""

# 1. Ensure .env exists
if [ ! -f .env ]; then
    cp env.example .env
    echo -e "${YELLOW}[!] .env created from env.example${NC}"
    echo -e "${YELLOW}    Please edit .env with your DATABASE_URL, JWT_SECRET, and GROQ_API_KEY.${NC}"
    echo ""
fi

# 2. Install npm dependencies if node_modules is missing
if [ ! -d node_modules ]; then
    echo "[1/3] Installing dependencies..."
    npm install
    echo ""
else
    echo "[1/3] Dependencies already installed."
fi

# 3. Sync Prisma schema to the database
echo "[2/3] Syncing database..."
npx prisma generate --silent 2>/dev/null || npx prisma generate
npx prisma db push --skip-generate 2>/dev/null || true
echo ""

# 4. Start the dev server
echo "[3/3] Starting AutoApply..."
echo -e "${GREEN}      http://localhost:3000${NC}"
echo ""
npm run dev
