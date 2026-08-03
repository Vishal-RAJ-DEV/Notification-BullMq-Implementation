require('dotenv').config();

const app = require('./src/app');

// The server entry point owns process-level concerns like ports and startup
// logging. The Express app itself stays importable and focused.
const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`demo-service listening on http://localhost:${port}`);
});
