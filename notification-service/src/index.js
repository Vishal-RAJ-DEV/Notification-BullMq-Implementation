require('dotenv').config();

// Importing the worker starts it. Keeping this tiny entry point mirrors how
// production services often separate process startup from worker definitions.
require('./workers/email.worker');

console.log('notification-service worker is listening for email jobs...');
