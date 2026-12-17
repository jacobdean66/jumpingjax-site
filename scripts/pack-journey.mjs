import { copyFileSync, mkdirSync } from "node:fs";
const source = "node_modules/@vladmandic/face-api";
const target = "public/journey-models";
mkdirSync(target, { recursive: true });
for (const file of [
  "LICENSE",
  "dist/face-api.js",
  ...["tiny_face_detector_model", "face_landmark_68_tiny_model"].flatMap(
    (name) =>
      [".bin", "-weights_manifest.json"].map((ext) => "model/" + name + ext),
  ),
]) {
  copyFileSync(source + "/" + file, target + "/" + file.split("/").pop());
}
