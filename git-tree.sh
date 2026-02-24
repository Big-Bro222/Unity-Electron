#!/usr/bin/env bash

set -e

MAX_DEPTH=99
OUTPUT="tree.txt"
INCLUDE_FILES=false

while [[ $# -gt 0 ]]; do
  case $1 in
    -d|--depth)
      MAX_DEPTH="$2"
      shift 2
      ;;
    -o|--output)
      OUTPUT="$2"
      shift 2
      ;;
    -f|--files)
      INCLUDE_FILES=true
      shift
      ;;
    *)
      shift
      ;;
  esac
done

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Not inside a git repository."
  exit 1
fi

REPO_ROOT=$(git rev-parse --show-toplevel)
cd "$REPO_ROOT"

is_ignored() {
  git check-ignore -q "$1"
}

print_tree() {
  local path="$1"
  local prefix="$2"
  local depth="$3"

  if [ "$depth" -gt "$MAX_DEPTH" ]; then
    return
  fi

  # 目录
  for dir in "$path"/*/; do
    [ -d "$dir" ] || continue
    rel="${dir#./}"
    rel="${rel%/}"

    if [[ "$rel" == ".git"* ]]; then
      continue
    fi

    if is_ignored "$rel"; then
      continue
    fi

    echo "${prefix}├── $(basename "$dir")/"

    print_tree "$dir" "${prefix}│   " $((depth + 1))
  done

  # 文件（可选）
  if $INCLUDE_FILES; then
    for file in "$path"/*; do
      [ -f "$file" ] || continue
      rel="${file#./}"

      if is_ignored "$rel"; then
        continue
      fi

      echo "${prefix}├── $(basename "$file")"
    done
  fi
}

{
  root_name=$(basename "$REPO_ROOT")
  echo "${root_name}/"
  print_tree "." "" 1
} > "$OUTPUT"

echo "Tree written to $OUTPUT"