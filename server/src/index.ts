require("dotenv").config();
const { createApp } = require("./app");
const { openDatabase } = require("./lib/database");

const app = createApp();

async function start() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }

  openDatabase();

  const port = process.env.PORT || 4000;
  app.listen(port, () => {
    console.log(`API listening on port ${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { app, start };
