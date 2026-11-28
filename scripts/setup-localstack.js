#!/usr/bin/env node
/**
 * One-time LocalStack setup script.
 *
 * Run ONCE after starting LocalStack, before starting the app:
 *   node scripts/setup-localstack.js
 *
 * What it does:
 *   1. Connects to LocalStack at S3_ENDPOINT (default: http://localhost:4566)
 *   2. Creates the S3 bucket defined in S3_BUCKET_NAME (default: file-manager-bucket)
 */

require('dotenv').config();

const {
  S3Client,
  CreateBucketCommand,
  HeadBucketCommand,
  ListBucketsCommand,
} = require('@aws-sdk/client-s3');

const ENDPOINT = process.env.S3_ENDPOINT || 'http://localhost:4566';
const REGION   = process.env.AWS_REGION   || 'us-east-1';
const BUCKET   = process.env.S3_BUCKET_NAME || 'file-manager-bucket';

const s3 = new S3Client({
  region:         REGION,
  endpoint:       ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId:     process.env.AWS_ACCESS_KEY_ID     || 'test',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
  },
});

async function setup() {
  console.log('\n📦  LocalStack S3 Setup');
  console.log(`   Endpoint : ${ENDPOINT}`);
  console.log(`   Region   : ${REGION}`);
  console.log(`   Bucket   : ${BUCKET}\n`);

  // 1. Test connection
  try {
    await s3.send(new ListBucketsCommand({}));
    console.log('✅  Connected to LocalStack successfully.');
  } catch (err) {
    console.error('❌  Could not connect to LocalStack:', err.message);
    console.error('\nMake sure LocalStack is running. Start it with:');
    console.error('   docker run -d -p 4566:4566 --name localstack localstack/localstack\n');
    process.exit(1);
  }

  // 2. Check / create bucket
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
    console.log(`✅  Bucket "${BUCKET}" already exists.`);
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
    console.log(`✅  Bucket "${BUCKET}" created.`);
  }

  console.log('\n🚀  Setup complete!');
  console.log('   Make sure your .env has:  STORAGE_DRIVER=s3');
  console.log('   Then start the app with:  npm run dev\n');
}

setup();
