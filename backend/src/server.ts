import "dotenv/config";
import app from "./app";
import { env } from "./config/env";

app.listen(env.PORT, () => {
  console.log(`SPIDR backend listening on port ${env.PORT}`);
});
