#!/usr/bin/env bash
# Refreshes the front end in web/ from the Remark42 image, keeping our custom.css, and changes the words in Remark42's
# sign-in box, so it reads like posting a comment rather than signing in to an account:
#   Sign in                        -> Post comment
#   Sign in with a social network  -> Use your Google or GitHub account
#   anonymous (heading)            -> Just your name   (shown when name-only sign-in is the only option under "or")
#   Name                           -> Your name        (and the widget asks for 4 letters, as the server does, not 3)
#   Confirm                        -> Continue  (signing in doesn't post the comment; that's the button below)
#   Send                           -> Post comment
# compose.yaml mounts web/ over the image's /srv/web, so web/ has to hold the image's own scripts and styles: since
# Remark42 v1.19 only the pages and translations are built into the server, and a file missing from web/ is missing
# from the site. Remark42's English text is in its code, not a translation file, so this edits web/remark.mjs. Run it
# on the VM from this folder before the first start and after every Remark42 upgrade (an upgrade brings back the
# original words):
#   docker compose pull remark42 && bash patch-wording.sh && docker compose up -d remark42
# then reload the page. It copies the image's files into web/ afresh each time (deleting what an older Remark42 left
# there, but never custom.css) and keeps the untouched script as remark.mjs.orig. If a line says "not found",
# Remark42's code has changed; leave that one and tell Claude.
#
# Browsers fetch changed files again by themselves: Remark42 v1.19 serves them with no-cache and an ETag of their
# content. Our styles are in web/custom.css, which Remark42 v1.19 loads after its own (see the comment at its top).
set -euo pipefail

IMAGE="${IMAGE:-ghcr.io/umputun/remark42:latest}"
dir="${1:-web}"
file="$dir/remark.mjs"

[ -f "$dir/custom.css" ] || { echo "no $dir/custom.css here"; exit 1; }
# the image's front end, taken out first, so web/ (which the running server serves) stays as it was if that fails
new="$(mktemp -d)"
trap 'rm -rf "$new"' EXIT
docker run --rm --entrypoint tar "$IMAGE" -C /srv/web -c . | tar -x -C "$new"
if [ ! -f "$new/remark.mjs" ] || [ ! -f "$new/remark.css" ]; then echo "no remark.mjs or remark.css in $IMAGE"; exit 1; fi
# in place of whatever an earlier version left in web/
find "$dir" -mindepth 1 -maxdepth 1 ! -name custom.css -exec rm -rf {} +
cp -R "$new"/. "$dir"/
cp "$file" "$file.orig"

swap() {
  if grep -qF -- "$2" "$file"; then
    echo "already done: $1"
  elif grep -qF -- "$1" "$file"; then
    FROM="$1" TO="$2" perl -0pi -e 's/\Q$ENV{FROM}\E/$ENV{TO}/' "$file"
    echo "changed: $1"
  else
    echo "not found: $1"
  fi
}

swap '{id:"auth.signin",defaultMessage:"Sign in"}' '{id:"auth.signin",defaultMessage:"Post comment"}'
swap '{id:"auth.oauth-source",defaultMessage:"Sign in with a social network"}' \
  '{id:"auth.oauth-source",defaultMessage:"Use your Google or GitHub account"}'
swap '{class:"auth-form-title"},[n[0]??""]' '{class:"auth-form-title"},["anonymous"===n[0]?"Just your name":n[0]??""]'
swap '{id:"auth.username",defaultMessage:"Name"}' '{id:"auth.username",defaultMessage:"Your name"}'
swap '{id:"auth.symbols-restriction",defaultMessage:"Name must be 3 to 64 characters long and may only contain letters, numbers, underscores, dots, hyphens and spaces"}' \
  '{id:"auth.symbols-restriction",defaultMessage:"Use 4 to 64 letters, numbers, spaces, dots, hyphens or underscores"}'
swap '[\p{L}\d _.\-]{1,62}' '[\p{L}\d _.\-]{2,62}'
swap '{id:"auth.submit",defaultMessage:"Confirm"}' '{id:"auth.submit",defaultMessage:"Continue"}'
swap '{id:"commentForm.send",defaultMessage:"Send"}' '{id:"commentForm.send",defaultMessage:"Post comment"}'
