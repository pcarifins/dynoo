import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFirebaseConfig } from '../src/services/firebase.ts';

const emulatorOnlyConfig = {
  VITE_FIREBASE_API_KEY: 'AIza' + 'a'.repeat(35),
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-dynodyn-phase1.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'demo-dynodyn-phase1',
  VITE_FIREBASE_APP_ID: '1:1:web:abc123',
};

test('requires valid Firebase Web App values and reports variable names only', () => {
  assert.throws(() => readFirebaseConfig({}), /VITE_FIREBASE_API_KEY.*VITE_FIREBASE_AUTH_DOMAIN.*VITE_FIREBASE_PROJECT_ID.*VITE_FIREBASE_APP_ID/);
  assert.throws(() => readFirebaseConfig({
    ...emulatorOnlyConfig, VITE_FIREBASE_AUTH_DOMAIN: 'https://wrong.test/path',
  }), /VITE_FIREBASE_AUTH_DOMAIN/);
  assert.throws(() => readFirebaseConfig({
    ...emulatorOnlyConfig, VITE_FIREBASE_PROJECT_ID: 'INVALID',
  }), /VITE_FIREBASE_PROJECT_ID/);
});

test('uses the default database for blank or explicit default configuration', () => {
  assert.equal(readFirebaseConfig(emulatorOnlyConfig).databaseId, '(default)');
  assert.equal(readFirebaseConfig({
    ...emulatorOnlyConfig, VITE_FIREBASE_FIRESTORE_DATABASE_ID: ' (default) ',
  }).databaseId, '(default)');
});

test('accepts a configured named database and rejects malformed IDs', () => {
  assert.equal(readFirebaseConfig({
    ...emulatorOnlyConfig, VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'dynodyn-qa',
  }).databaseId, 'dynodyn-qa');
  assert.throws(() => readFirebaseConfig({
    ...emulatorOnlyConfig, VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'bad/database',
  }), /VITE_FIREBASE_FIRESTORE_DATABASE_ID/);
});
