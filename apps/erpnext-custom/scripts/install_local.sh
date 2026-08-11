#!/usr/bin/env bash
# install_local.sh
# Install rapidcircuitry_core on a local bench for development.
#
# Usage (run from the frappe-bench root):
#   bash /path/to/apps/erpnext-custom/scripts/install_local.sh [site-name]
#
# Prerequisites:
#   - bench init already completed with Frappe v15
#   - ERPNext installed on the target site
#   - india_compliance installed (or this script will install it)

set -euo pipefail

SITE="${1:-site1.localhost}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(dirname "$SCRIPT_DIR")"
APP_NAME="rapidcircuitry_core"

echo "==> Target site    : $SITE"
echo "==> App directory  : $APP_DIR"

# 1. Install india_compliance if missing
if ! bench --site "$SITE" list-apps 2>/dev/null | grep -q "india_compliance"; then
  echo "==> india_compliance not found -- installing..."
  bench get-app india_compliance https://github.com/resilient-tech/india-compliance
  bench --site "$SITE" install-app india_compliance
  echo "==> india_compliance installed."
fi

# 2. Link the custom app into the bench
if [ ! -d "apps/$APP_NAME" ]; then
  echo "==> Linking $APP_NAME into bench/apps/..."
  ln -sf "$APP_DIR/$APP_NAME" "apps/$APP_NAME"
fi

# 3. Install on site
echo "==> Installing $APP_NAME..."
bench --site "$SITE" install-app "$APP_NAME"

# 4. Migrate (creates tables, imports fixtures)
echo "==> Running migrate..."
bench --site "$SITE" migrate

# 5. Build front-end assets
echo "==> Building assets..."
bench build --app "$APP_NAME"

# 6. Restart workers
echo "==> Restarting bench..."
bench restart

echo ""
echo "--------------------------------------------------------------"
echo "  rapidcircuitry_core installed on $SITE"
echo "--------------------------------------------------------------"
echo ""
echo "Next steps:"
echo "  1. ERPNext -> GST Settings -> set GSTIN + IRP credentials"
echo "  2. bench set-config -s $SITE frappe_webhook_secret <32-byte-hex>"
echo "  3. bench set-config -s $SITE nextjs_base_url https://accounting.rapidcircuitry.com"
echo ""
