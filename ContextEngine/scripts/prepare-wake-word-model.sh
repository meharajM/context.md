#!/bin/sh
set -eu

OUTPUT_ROOT=${1:?Usage: prepare-wake-word-model.sh OUTPUT_ROOT}
MODEL_DIR_NAME=sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01-mobile
MODEL_URL=https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/${MODEL_DIR_NAME}.tar.bz2
MODEL_SHA256=2e6ac2577310bfa2f4b6b5fab0478b868c9d0b2cb2c51b3e13b50581b588864d

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
TMP_ROOT=${TMPDIR:-/tmp}
WORK_DIR=$(mktemp -d "${TMP_ROOT%/}/contextengine-kws.XXXXXX")
trap 'rm -rf "$WORK_DIR"' EXIT INT TERM

ARCHIVE="$WORK_DIR/model.tar.bz2"
curl --fail --location --retry 3 --silent --show-error "$MODEL_URL" --output "$ARCHIVE"

if command -v shasum >/dev/null 2>&1; then
  ACTUAL_SHA256=$(shasum -a 256 "$ARCHIVE" | awk '{print $1}')
elif command -v sha256sum >/dev/null 2>&1; then
  ACTUAL_SHA256=$(sha256sum "$ARCHIVE" | awk '{print $1}')
else
  echo "Neither shasum nor sha256sum is available" >&2
  exit 1
fi

if [ "$ACTUAL_SHA256" != "$MODEL_SHA256" ]; then
  echo "Wake-word model checksum mismatch: expected $MODEL_SHA256, got $ACTUAL_SHA256" >&2
  exit 1
fi

tar -xjf "$ARCHIVE" -C "$WORK_DIR"
SOURCE_DIR="$WORK_DIR/$MODEL_DIR_NAME"
DEST_DIR="$OUTPUT_ROOT/wakeword"
mkdir -p "$DEST_DIR"

copy_and_verify() {
  source_file=$1
  destination_file=$2
  expected_hash=$3
  cp "$source_file" "$destination_file"
  if command -v shasum >/dev/null 2>&1; then
    actual_hash=$(shasum -a 256 "$destination_file" | awk '{print $1}')
  else
    actual_hash=$(sha256sum "$destination_file" | awk '{print $1}')
  fi
  if [ "$actual_hash" != "$expected_hash" ]; then
    echo "Wake-word model file checksum mismatch: $destination_file" >&2
    exit 1
  fi
}

copy_and_verify \
  "$SOURCE_DIR/encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx" \
  "$DEST_DIR/encoder.onnx" \
  7d5a25fbc14b423074fe0c58e1be388ccf3f1a815c649980232a0c47f81875e4
copy_and_verify \
  "$SOURCE_DIR/decoder-epoch-12-avg-2-chunk-16-left-64.onnx" \
  "$DEST_DIR/decoder.onnx" \
  f61ebd3eed3773a44d088d53dfae92dbb6aec4839f4dcaee2d402414741663a3
copy_and_verify \
  "$SOURCE_DIR/joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx" \
  "$DEST_DIR/joiner.onnx" \
  eae9da0c7e1e6c6a3f4cc42d167899c388f6c6701b94cb96320e4f55df79624c
copy_and_verify \
  "$SOURCE_DIR/tokens.txt" \
  "$DEST_DIR/tokens.txt" \
  fd2ded4050a55d2b1578870ba8697d02371980217806b7558bd0a5cc60f3ba53

cp "$SCRIPT_DIR/wake-word/keywords.txt" "$DEST_DIR/keywords.txt"
cat > "$DEST_DIR/NOTICE.txt" <<EOF
English keyword-spotting model: sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01-mobile
Model card: https://www.modelscope.cn/pkufool/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01
Runtime source: https://github.com/k2-fsa/sherpa-onnx
Model card license: Apache License 2.0
Model archive SHA-256: $MODEL_SHA256
EOF
