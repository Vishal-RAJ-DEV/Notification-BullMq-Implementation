const express = require('express');
const notifyRoute = require('./routes/notify.route');

// App setup lives apart from server startup so tests or other entry points can
// import the Express app without opening a network port.
const app = express();

app.use(express.json());
app.use(notifyRoute);

app.use((err, req, res, next) => {
  console.error('Request failed:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

module.exports = app;
