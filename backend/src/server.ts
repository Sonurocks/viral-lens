import { createApp } from "./app";
import { config } from "./config";
import "./db";

const app = createApp();

app.listen(config.port, () => {
  console.log(`ViralLens API listening on http://localhost:${config.port}`);
});
