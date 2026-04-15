#!/bin/bash
set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}=============================${NC}"
echo -e "${GREEN}   AutoApply Startup${NC}"
echo -e "${GREEN}=============================${NC}"
echo ""

# 1. Ensure .env exists
if [ ! -f .env ]; then
    cp .env.example .env
    echo -e "${YELLOW}[!] .env created from .env.example${NC}"
    echo -e "${YELLOW}    Please edit .env and set a strong JWT_SECRET before using the app.${NC}"
    echo ""
fi

# 2. Install npm dependencies if node_modules is missing
if [ ! -d node_modules ]; then
    echo "[1/4] Installing dependencies..."
    npm install
    echo ""
else
    echo "[1/4] Dependencies already installed."
fi

# 3. Sync Prisma schema to the database
echo "[2/4] Syncing database..."
npx prisma generate --silent 2>/dev/null || npx prisma generate
npx prisma db push --skip-generate 2>/dev/null || true
echo ""

# 4. Check / start Ollama
echo "[3/4] Checking Ollama..."
if curl -sf http://localhost:11434 > /dev/null 2>&1; then
    echo "      Ollama is running."
else
    if command -v ollama &>/dev/null; then
        echo -e "${YELLOW}      Ollama not running — starting it in background...${NC}"
        ollama serve > /tmp/ollama.log 2>&1 &
        sleep 2
        if ! curl -sf http://localhost:11434 > /dev/null 2>&1; then
            echo -e "${RED}      Failed to start Ollama. Check /tmp/ollama.log for details.${NC}"
        else
            echo "      Checking for llama3 model..."
            ollama pull llama3 2>/dev/null || echo -e "${YELLOW}      Could not pull llama3. Resume tailoring may not work.${NC}"
        fi
    else
        echo -e "${YELLOW}      Ollama not installed. Resume tailoring will be unavailable.${NC}"
        echo -e "${YELLOW}      Install it from https://ollama.ai if you want LLM features.${NC}"
    fi
fi
echo ""

# 5. Start the dev server
echo "[4/4] Starting AutoApply..."
echo -e "${GREEN}      http://localhost:3000${NC}"
echo ""
npm run dev
