#!/usr/bin/env bash
# Offers the version.json that update.mjs has written as a pull request to
# main, always the same one. Runs in .github/workflows/vyos-stream.yml, on a
# checkout of main. Only fixed text gets into the commit and the pull request.
set -euo pipefail

file=vyos-stream/version.json
branch=chore/vyos-stream-versions
title="chore: update the versions of VyOS Stream"
body="Updates \`$file\` to the versions on https://vyos.net/get/stream/ whose ISO can be downloaded. Routers that use this file are offered its first entry as an update."

# Forks can have a branch of the same name.
open="$(gh pr list --base main --head "$branch" --state open --json number,isCrossRepository \
  --jq 'map(select(.isCrossRepository | not))[0].number // empty')"

if [ -z "$(git status --porcelain -- "$file")" ]; then
  echo "main has the current versions."
  if [ -n "$open" ]; then
    gh pr close "$open" --comment "\`main\` already has the current versions." --delete-branch
  fi
  exit 0
fi

# A new commit would need its checks approved again, so push only a change.
if git fetch --quiet --depth=2 origin "$branch" 2> /dev/null &&
  git diff --quiet FETCH_HEAD -- "$file" && git diff --quiet FETCH_HEAD^ HEAD -- "$file"; then
  echo "$branch is up to date."
else
  git add -- "$file"
  git -c user.name='github-actions[bot]' \
    -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit --quiet -m "$title"
  git push --quiet --force origin "HEAD:refs/heads/$branch"
fi

if [ -z "$open" ]; then
  gh pr create --base main --head "$branch" --title "$title" --body "$body"
fi
