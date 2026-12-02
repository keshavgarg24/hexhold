#!/usr/bin/env bash
# Creates the server, firewall, backup bucket and a billing alert, then writes their addresses into
# production.env. Safe to run again: AWS changes only what differs.
#   ALERT_EMAIL=you@example.com ./deploy/aws-setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
env_file=deploy/production.env
[ -f "$env_file" ] || { echo "Run ./deploy/init-env.sh first." >&2; exit 1; }
command -v aws >/dev/null || { echo "Install the AWS CLI: brew install awscli" >&2; exit 1; }

region="${AWS_REGION:-ap-south-1}"
stack="${STACK_NAME:-hexhold}"
key_name="${KEY_NAME:-hexhold}"
key_file="$HOME/.ssh/$key_name.pem"

echo "== Checking your AWS sign-in"
aws sts get-caller-identity --query Arn --output text || {
  echo "AWS rejected the saved credentials. Create new ones (docs/DEPLOY.md, step 1) and run: aws configure" >&2
  exit 1
}
printf 'Create or update the stack "%s" in %s on the account above? This starts billing. Type "yes": ' "$stack" "$region"
read -r answer
[ "$answer" = yes ] || { echo "Nothing was changed."; exit 1; }

echo "== SSH key"
if aws ec2 describe-key-pairs --region "$region" --key-names "$key_name" >/dev/null 2>&1; then
  [ -f "$key_file" ] || { echo "AWS has a key called $key_name but $key_file is missing. Set KEY_NAME to a new name." >&2; exit 1; }
else
  [ ! -e "$key_file" ] || { echo "$key_file already exists. Set KEY_NAME to a new name." >&2; exit 1; }
  mkdir -p "$HOME/.ssh"
  (umask 077 && aws ec2 create-key-pair --region "$region" --key-name "$key_name" --key-type ed25519 \
    --query KeyMaterial --output text > "$key_file")
  chmod 400 "$key_file"
  echo "Saved $key_file. Keep a copy: AWS cannot give it to you again."
fi

address="$(curl -fsS --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')"
[ -n "$address" ] || { echo "Could not find your internet address." >&2; exit 1; }
echo "== Building the stack (SSH allowed only from $address)"
parameters=("KeyName=$key_name" "AdminCidr=$address/32")
[ -z "${ALERT_EMAIL:-}" ] || parameters+=("AlertEmail=$ALERT_EMAIL" "MonthlyBudgetUSD=${MONTHLY_BUDGET_USD:-20}")
aws cloudformation deploy --region "$region" --stack-name "$stack" --template-file deploy/aws/stack.yml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides "${parameters[@]}"

output() {
  aws cloudformation describe-stacks --region "$region" --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
server="$(output ServerAddress)"
bucket="$(output BackupBucket)"
firewall="$(output FirewallId)"
[ -n "$server" ] && [ -n "$bucket" ] || { echo "The stack did not report its addresses." >&2; exit 1; }

echo "== Opening port 443 to Cloudflare only"
./deploy/cloudflare-ips.sh "$firewall" "$region"

set_line() {
  if grep -q "^$1=" "$env_file"; then
    sed "s|^$1=.*|$1=$2|" "$env_file" > "$env_file.new" && mv "$env_file.new" "$env_file"
  else
    echo "$1=$2" >> "$env_file"
  fi
  chmod 600 "$env_file"
}
set_line SERVER "ubuntu@$server"
set_line SSH_KEY "$key_file"
set_line BACKUP_BUCKET "$bucket"
echo
echo "Server $server and backup bucket $bucket are written to $env_file."
[ -n "${ALERT_EMAIL:-}" ] || echo "No billing alert was made. Run again with ALERT_EMAIL=you@example.com to add one."
