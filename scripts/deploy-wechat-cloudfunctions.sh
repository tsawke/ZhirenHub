#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 3 ]; then
  echo "Usage: scripts/deploy-wechat-cloudfunctions.sh <wechat-devtools-cli> <env-id> <miniapp-project-path>"
  echo "Example: scripts/deploy-wechat-cloudfunctions.sh /Applications/wechatwebdevtools.app/Contents/MacOS/cli cloud1-xxxx ./apps/miniapp"
  exit 1
fi

WECHAT_CLI="$1"
ENV_ID="$2"
PROJECT_PATH="$3"

"$WECHAT_CLI" cloud functions deploy \
  --e "$ENV_ID" \
  --n zhirenHubApi \
  --r \
  --project "$PROJECT_PATH"

echo "Uploaded zhirenHubApi to CloudBase environment: $ENV_ID"
