#!/usr/bin/env bash
# Offers the changed files as a pull request to main, always the same one for a
# branch, and closes it if main already has their content. Workflows run it on a
# checkout of main. Only the named files get into the commit.
#
# Usage: pull-request.sh <branch> <title> <file>...
#   The title is also the message of the commit. The text of the pull request
#   comes from stdin.
set -euo pipefail

branch="$1"
title="$2"
: "${3:?no file}"
files=("${@:3}")
body="$(cat)"

# Forks can have a branch of the same name.
open="$(gh pr list --base main --head "$branch" --state open --json number,isCrossRepository \
  --jq 'map(select(.isCrossRepository | not))[0].number // empty')"

# main can have moved on during a long run. Keeps the files as they are.
git fetch --quiet --depth=1 origin main
git reset --quiet FETCH_HEAD

if [ -z "$(git status --porcelain -- "${files[@]}")" ]; then
  echo "main is up to date."
  if [ -n "$open" ]; then
    gh pr close "$open" --comment "\`main\` is already up to date." --delete-branch
  fi
  exit 0
fi

# A new commit would need its checks approved again, so push only a change.
if git fetch --quiet --depth=2 origin "$branch" 2> /dev/null &&
  git diff --quiet FETCH_HEAD -- "${files[@]}" && git diff --quiet FETCH_HEAD^ HEAD -- "${files[@]}"; then
  echo "$branch is up to date."
else
  git add -- "${files[@]}"
  git -c user.name='github-actions[bot]' \
    -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit --quiet -m "$title"
  git push --quiet --force origin "HEAD:refs/heads/$branch"
fi

if [ -z "$open" ]; then
  gh pr create --base main --head "$branch" --title "$title" --body "$body"
else
  # Not `gh pr edit`: it can also ask for projects, which the token of a workflow
  # can't read.
  gh api --silent --method PATCH "repos/{owner}/{repo}/pulls/$open" --raw-field body="$body"
fi
