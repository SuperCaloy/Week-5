import { createConfig } from "./config.js";

const config = createConfig();
console.log(
  `Stage 0 scaffold ready. Target: ${config.baseUrl}, maxPages: ${config.maxPages}`
);
