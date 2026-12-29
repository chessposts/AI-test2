#!/bin/bash
# VPS Deployment Script for AI-test2 Game (Port 3001)
# Run this script on your VPS at 134.199.144.249
#
# Admin login stays turned off unless you choose a password when running it:
#   sudo ADMIN_PASS='your password' ./vps-setup.sh

set -e  # Exit on error

echo "=== AI-test2 Game Deployment Script ==="
echo "This will set up the game on port 3001"
echo ""

# Configuration
INSTALL_DIR="/var/www/AI-test2"
REPO_URL="https://github.com/chessposts/AI-test2.git"
PORT=3001

# Check if running as root
if [ "$EUID" -ne 0 ]; then
  echo "Please run as root or with sudo"
  exit 1
fi

# Install Node.js if not present
if ! command -v node &> /dev/null; then
    echo "Installing Node.js..."
    curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
    apt-get install -y nodejs
fi

# Install PM2 globally if not present
if ! command -v pm2 &> /dev/null; then
    echo "Installing PM2..."
    npm install -g pm2
fi

# Create directory and clone repository
echo "Cloning repository..."
mkdir -p /var/www
cd /var/www

if [ -d "$INSTALL_DIR" ]; then
    echo "Directory exists. Pulling latest changes..."
    cd $INSTALL_DIR
    git pull
else
    git clone $REPO_URL
    cd AI-test2
fi

# Install dependencies
echo "Installing dependencies..."
npm install

# Stop existing PM2 process if running
pm2 delete game-3001 2>/dev/null || true

# Build the project
echo "Building the project..."
npm run build

# Start with PM2. It runs the server directly, so it can restart the game if it ever crashes.
echo "Starting server with PM2..."
PORT="$PORT" ADMIN_PASS="${ADMIN_PASS:-}" pm2 start bin/server/server.js --name "game-3001"

# Save PM2 configuration
pm2 save

# Setup PM2 to start on boot
echo "Setting up PM2 startup script..."
pm2 startup systemd -u root --hp /root

echo ""
echo "=== Deployment Complete! ==="
echo "Game is running on port 3001"
echo ""
echo "Useful commands:"
echo "  pm2 status          - Check server status"
echo "  pm2 logs game-3001  - View logs"
echo "  pm2 restart game-3001 - Restart server"
echo "  pm2 stop game-3001  - Stop server"
echo ""
echo "Access your game at: http://134.199.144.249:3001"
