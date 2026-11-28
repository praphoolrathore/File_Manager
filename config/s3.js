const { S3Client } = require('@aws-sdk/client-s3');

/**
 * S3 client — works with both real AWS and LocalStack.
 *
 * LocalStack runs on http://localhost:4566 and simulates AWS S3 for free.
 * Set S3_ENDPOINT in .env to point to LocalStack.
 * Leave S3_ENDPOINT unset (or empty) to use real AWS with IAM/env credentials.
 */
const s3 = new S3Client({
  region: process.env.AWS_REGION || 'us-east-1',

  // When S3_ENDPOINT is set, we are pointing at LocalStack (or a custom S3-compatible store)
  ...(process.env.S3_ENDPOINT && {
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: true, // Required for LocalStack: uses path-style URLs (host/bucket/key)
    credentials: {
      // LocalStack accepts any non-empty string as credentials
      accessKeyId:     process.env.AWS_ACCESS_KEY_ID     || 'test',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
    },
  }),
});

const BUCKET = process.env.S3_BUCKET_NAME || 'file-manager-bucket';

module.exports = { s3, BUCKET };
