import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";

// Ship one compressed host binary, without tracing the installer or other platforms.
mkdirSync(".generated", { recursive: true });
writeFileSync(".generated/venue-encoder.br", brotliCompressSync(readFileSync(ffmpeg.path), {
  params: { [constants.BROTLI_PARAM_QUALITY]: 6 },
}));
