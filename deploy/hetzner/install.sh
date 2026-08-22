#!/usr/bin/env bash
#
# Bootstrap the Alfred module stack on a fresh Hetzner Cloud VPS
# (Ubuntu 22.04/24.04, x86). Safe to re-run: every step checks before acting
# and nothing is deleted.
#
#   curl -fsSL https://raw.githubusercontent.com/rocloyd87/alfred-finance/main/deploy/hetzner/install.sh -o install.sh
#   less install.sh          # read before running anything as root
#   sudo bash install.sh
#
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/rocloyd87/alfred-finance.git}"
REPO_BRANCH="${REPO_BRANCH:-main}"
INSTALL_DIR="${INSTALL_DIR:-/opt/alfred}"
STACK_DIR="$INSTALL_DIR/deploy/hetzner"
SWAP_FILE="/swapfile"
SWAP_SIZE_GB="${SWAP_SIZE_GB:-2}"

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run this with sudo."

# --- 1. Base packages -----------------------------------------------------
log "Installing base packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git ufw

# --- 2. Docker ------------------------------------------------------------
if command -v docker >/dev/null 2>&1; then
  log "Docker already installed ($(docker --version))"
else
  log "Installing Docker Engine + Compose plugin"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
fi

# --- 3. Swap --------------------------------------------------------------
# Building the paddlepaddle wheel layer and loading the models both spike
# memory. On a 4 GB Hetzner plan the build gets OOM-killed without swap.
if swapon --show | grep -q .; then
  log "Swap already active"
elif [[ -e "$SWAP_FILE" ]]; then
  warn "$SWAP_FILE exists but is not active; leaving it alone"
else
  log "Creating ${SWAP_SIZE_GB}G swap file"
  fallocate -l "${SWAP_SIZE_GB}G" "$SWAP_FILE" || dd if=/dev/zero of="$SWAP_FILE" bs=1M count=$((SWAP_SIZE_GB*1024))
  chmod 600 "$SWAP_FILE"
  mkswap "$SWAP_FILE" >/dev/null
  swapon "$SWAP_FILE"
  grep -q "^$SWAP_FILE" /etc/fstab || echo "$SWAP_FILE none swap sw 0 0" >> /etc/fstab
fi

# --- 4. Firewall ----------------------------------------------------------
# Only SSH and the TLS ports Caddy needs. The OCR container is never published
# directly, so nothing else has to be opened.
log "Configuring ufw"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp   >/dev/null
ufw allow 443/tcp  >/dev/null
ufw --force enable >/dev/null
ufw status verbose | sed 's/^/    /'

# --- 5. Source ------------------------------------------------------------
if [[ -d "$INSTALL_DIR/.git" ]]; then
  log "Updating existing checkout at $INSTALL_DIR"
  git -C "$INSTALL_DIR" fetch --quiet origin "$REPO_BRANCH"
  git -C "$INSTALL_DIR" checkout --quiet "$REPO_BRANCH"
  git -C "$INSTALL_DIR" pull --quiet --ff-only origin "$REPO_BRANCH"
else
  log "Cloning $REPO_URL into $INSTALL_DIR"
  git clone --quiet --branch "$REPO_BRANCH" "$REPO_URL" "$INSTALL_DIR"
fi

# --- 6. Configuration -----------------------------------------------------
cd "$STACK_DIR"
if [[ -f .env ]]; then
  log ".env already present; keeping your settings"
else
  log "Creating .env from the template with a generated API key"
  cp .env.example .env
  generated_key="$(openssl rand -hex 32)"
  sed -i "s|^ALFRED_OCR_API_KEYS=.*|ALFRED_OCR_API_KEYS=${generated_key}|" .env
  chmod 600 .env
  warn "Edit $STACK_DIR/.env and set OCR_DOMAIN, ACME_EMAIL and ALFRED_OCR_CORS_ORIGINS,"
  warn "then re-run this script (or: docker compose up -d --build)."
  echo
  echo "    Your generated API key: ${generated_key}"
  echo "    Store it in a password manager - it is not shown again."
  echo
  exit 0
fi

# Refuse to start with template values still in place; a wrong OCR_DOMAIN
# burns Let's Encrypt rate limits.
if grep -qE '^(OCR_DOMAIN=ocr\.example\.com|ACME_EMAIL=you@example\.com|ALFRED_OCR_API_KEYS=replace-me)$' .env; then
  die "Placeholder values still in $STACK_DIR/.env - fill them in first."
fi

# --- 7. Build and start ---------------------------------------------------
log "Building and starting the stack (first build takes 10-20 minutes)"
docker compose pull --quiet caddy || true
docker compose up -d --build

log "Waiting for the OCR service to report healthy"
for _ in $(seq 1 60); do
  if docker compose exec -T ocr curl -fsS http://127.0.0.1:8080/health >/dev/null 2>&1; then
    log "OCR service is up"
    docker compose exec -T ocr curl -fsS http://127.0.0.1:8080/health | sed 's/^/    /'
    break
  fi
  sleep 10
done

domain="$(grep -E '^OCR_DOMAIN=' .env | cut -d= -f2-)"
echo
log "Done. Verify from your laptop:"
echo "    curl https://${domain}/health"
echo "    open https://${domain}/docs"
