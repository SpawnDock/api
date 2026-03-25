#!/usr/bin/env sh
set -eu

prompt=""
output_format="json"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --term|--prompt|-p)
      if [ "$#" -lt 2 ]; then
        echo "Missing value for $1" >&2
        exit 2
      fi
      prompt="$2"
      shift 2
      ;;
    --output-format)
      if [ "$#" -lt 2 ]; then
        echo "Missing value for --output-format" >&2
        exit 2
      fi
      output_format="$2"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

if [ -z "$prompt" ]; then
  echo "Missing --term/--prompt value" >&2
  exit 2
fi

exec qwen --output-format "$output_format" --prompt "$prompt"
