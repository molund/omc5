#!/usr/bin/env bash
# Changes the words in Remark42's sign-in box, so it reads like posting a comment rather than signing in to an account:
#   Sign In             -> Post comment
#   Use Social Network  -> Use your Google or GitHub account
#   anonymous (heading) -> Just your name   (shown when name-only sign-in is the only option under "or")
#   Username            -> Your name        (and the widget asks for 4 letters, as the server does, not 3)
#   Submit              -> Continue  (signing in doesn't post the comment; that's the button below)
#   Send                -> Post comment
# Remark42's English text is in its code, not a translation file, so this edits web/remark.mjs in place. Run it on the
# VM from this folder after every Remark42 upgrade (an upgrade brings back the original words):
#   bash patch-wording.sh            (or: bash patch-wording.sh path/to/remark.mjs)
# then restart Remark42 and reload the page. It keeps the untouched file as remark.mjs.orig the first time, and running
# it again changes nothing. If a line says "not found", Remark42's code has changed; leave that one and tell Claude.
#
# It also puts VERSION on remark.mjs and remark.css in web/iframe.html (keeping it as iframe.html.orig), so browsers
# fetch them again instead of keeping old copies. VERSION must match v in REMARK42 (src/lib/comments.js), which makes
# browsers fetch iframe.html again: change both whenever the wording or remark.css changes.
set -euo pipefail

VERSION=20261203

file="${1:-web/remark.mjs}"
[ -f "$file" ] || { echo "no $file here"; exit 1; }
[ -f "$file.orig" ] || cp "$file" "$file.orig"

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

swap '{id:"auth.signin",defaultMessage:"Sign In"}' '{id:"auth.signin",defaultMessage:"Post comment"}'
swap '{id:"auth.oauth-source",defaultMessage:"Use Social Network"}' \
  '{id:"auth.oauth-source",defaultMessage:"Use your Google or GitHub account"}'
swap 'children:o[0]},void 0):w("div",{className:K("auth-tabs"' \
  'children:"anonymous"===o[0]?"Just your name":o[0]},void 0):w("div",{className:K("auth-tabs"'
swap '{id:"auth.username",defaultMessage:"Username"}' '{id:"auth.username",defaultMessage:"Your name"}'
swap '{id:"auth.symbols-restriction",defaultMessage:"Username must contain only letters, numbers, underscores or spaces"}' \
  '{id:"auth.symbols-restriction",defaultMessage:"Use at least 4 letters, numbers or spaces, with no punctuation"}'
swap 'name:"username",minLength:3,' 'name:"username",minLength:4,'
swap '{id:"auth.submit",defaultMessage:"Submit"}' '{id:"auth.submit",defaultMessage:"Continue"}'
swap '{id:"commentForm.send",defaultMessage:"Send"}' '{id:"commentForm.send",defaultMessage:"Post comment"}'

# the version on the widget files in iframe.html: remark.mjs (Remark42 has its own ?v=1 on it) and remark.css
page="$(dirname "$file")/iframe.html"
if [ ! -f "$page" ]; then
  echo "not found: $page"
else
  [ -f "$page.orig" ] || cp "$page" "$page.orig"
  for asset in remark.mjs remark.css; do
    if grep -qF -- "\"$asset?v=$VERSION\"" "$page"; then
      echo "already done: $asset?v=$VERSION"
    elif grep -qE -- "\"$asset(\?v=[^\"]*)?\"" "$page"; then
      A="$asset" V="$VERSION" perl -0pi -e 's/"\Q$ENV{A}\E(\?v=[^"]*)?"/"$ENV{A}?v=$ENV{V}"/g' "$page"
      echo "changed: $asset -> $asset?v=$VERSION"
    else
      echo "not found: $asset in $page"
    fi
  done
fi
