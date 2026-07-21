const result = require('dotenv').config();
console.log('dotenv result:', result.error ? result.error.message : 'OK');
console.log('DATABASE_URL:', process.env.DATABASE_URL ? process.env.DATABASE_URL.slice(0, 50) + '...' : 'NOT SET');
