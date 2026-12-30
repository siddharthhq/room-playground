#!/bin/zsh
# Double-click after copying a Gemini key: saves it from the clipboard to .env without showing it.
cd "${0:A:h}" || exit 1
key="$(pbpaste | tr -d '[:space:]')"
if [[ ! "$key" =~ '^[A-Za-z0-9._-]{30,200}$' ]]; then
  echo "That does not look like a key. Click the copy icon next to your key, then double-click this file again."
  exit 1
fi
umask 077
printf 'GEMINI_API_KEY=%s\n' "$key" > .env && chmod 600 .env && echo "Saved. Go back to the room and send a message."
