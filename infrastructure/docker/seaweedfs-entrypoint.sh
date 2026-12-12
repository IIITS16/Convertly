#!/bin/sh
set -eu

if [ -z "${S3_ACCESS_KEY:-}" ] || [ -z "${S3_SECRET_KEY:-}" ]; then
  echo "S3_ACCESS_KEY and S3_SECRET_KEY must be set" >&2
  exit 1
fi

umask 077
cat > /tmp/s3.json <<EOF
{
  "identities": [
    {
      "name": "fileforge-service",
      "credentials": [
        {
          "accessKey": "${S3_ACCESS_KEY}",
          "secretKey": "${S3_SECRET_KEY}"
        }
      ],
      "actions": [
        "Admin",
        "Read",
        "Write",
        "List",
        "Tagging"
      ]
    }
  ]
}
EOF
chown seaweed:seaweed /tmp/s3.json 2>/dev/null || true
chmod 0600 /tmp/s3.json

exec /entrypoint.sh server \
  -dir=/data \
  -ip=seaweedfs \
  -master \
  -volume \
  -filer \
  -s3 \
  -s3.port=8333 \
  -s3.config=/tmp/s3.json \
  -s3.autoCreateBucket=false
