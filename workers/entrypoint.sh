#!/bin/sh
set -eu

mkdir -p /tmp/fileforge
export TMPDIR=/tmp/fileforge
export HOME=/tmp/fileforge

exec "$@"
