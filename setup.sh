#!/bin/bash
# ============================================================
# ProcureMind AI — Setup Script
# Installs PostgreSQL and starts the platform
# ============================================================

set -e

echo ""
echo "╔══════════════════════════════════════════════════════╗"
echo "║       ProcureMind AI — Setup & Launch Script        ║"
echo "╚══════════════════════════════════════════════════════╝"
echo ""

BACKEND_DIR="$(cd "$(dirname "$0")/backend" && pwd)"
cd "$BACKEND_DIR"

# ── Step 1: Check for PostgreSQL ───────────────────────────────────────────────
echo "▶ Checking for PostgreSQL..."

check_postgres() {
  for cmd in psql /usr/local/bin/psql /opt/homebrew/bin/psql /Applications/Postgres.app/Contents/Versions/latest/bin/psql; do
    if command -v $cmd &>/dev/null 2>&1; then
      echo "  ✅ Found psql: $cmd"
      export PSQL_CMD=$cmd
      return 0
    fi
  done
  return 1
}

if ! check_postgres; then
  echo ""
  echo "  ⚠️  PostgreSQL not found. Installing via Homebrew..."
  echo ""

  # Install Homebrew if needed
  if ! command -v brew &>/dev/null; then
    echo "  Installing Homebrew first..."
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    # Add brew to PATH for Apple Silicon
    if [ -f "/opt/homebrew/bin/brew" ]; then
      eval "$(/opt/homebrew/bin/brew shellenv)"
    fi
  fi

  brew install postgresql@15
  brew services start postgresql@15

  # Add to PATH
  if [ -d "/opt/homebrew/opt/postgresql@15/bin" ]; then
    export PATH="/opt/homebrew/opt/postgresql@15/bin:$PATH"
  elif [ -d "/usr/local/opt/postgresql@15/bin" ]; then
    export PATH="/usr/local/opt/postgresql@15/bin:$PATH"
  fi

  sleep 3

  if ! check_postgres; then
    echo "  ❌ Could not install PostgreSQL. Please install manually:"
    echo "     https://postgresapp.com/ or brew install postgresql@15"
    exit 1
  fi
fi

# ── Step 2: Create database & user ────────────────────────────────────────────
echo ""
echo "▶ Setting up database..."

PSQL_BIN="$(dirname $PSQL_CMD)"

# Create user if not exists
$PSQL_BIN/psql -U postgres -c "DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'procuremind_user') THEN
    CREATE ROLE procuremind_user WITH LOGIN PASSWORD 'procuremind_pass';
  END IF;
END\$\$;" 2>/dev/null || \
$PSQL_BIN/createuser -s procuremind_user 2>/dev/null || true

# Create database if not exists
$PSQL_BIN/psql -U postgres -c "SELECT 1 FROM pg_database WHERE datname='procuremind'" | grep -q 1 || \
$PSQL_BIN/createdb -U postgres procuremind 2>/dev/null || \
$PSQL_BIN/createdb procuremind 2>/dev/null || true

# Grant permissions
$PSQL_BIN/psql -U postgres -d procuremind -c "GRANT ALL PRIVILEGES ON DATABASE procuremind TO procuremind_user;" 2>/dev/null || true

echo "  ✅ Database 'procuremind' ready"

# ── Step 3: Run migrations ────────────────────────────────────────────────────
echo ""
echo "▶ Running database migrations..."
node migrations/run.js

# ── Step 4: Seed data ─────────────────────────────────────────────────────────
echo ""
echo "▶ Importing CSV data..."
node seeds/import_csv.js

# ── Step 5: Start server ──────────────────────────────────────────────────────
echo ""
echo "▶ Starting ProcureMind AI server..."
echo ""
node server.js
