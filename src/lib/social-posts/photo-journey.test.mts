import test from "node:test";
import assert from "node:assert/strict";
import { mesh } from "../../app/admin/social-posts/photo-journey/engine";

test("the mesh pins the four frame corners and maps each facial feature to its own destination", () => {
  const data = mesh(
    [
      [0.25, 0.25],
      [0.5, 0.75],
    ],
    [
      [0.5, 0.25],
      [0.5, 0.5],
    ],
  );
  const vertices = new Set<string>();
  let area = 0;
  for (let i = 0; i < data.length; i += 12) {
    const mid = (j: number) => (data[i + j] + data[i + j + 2]) / 2;
    for (const j of [0, 4, 8])
      vertices.add(data.slice(i + j, i + j + 4).join());
    area +=
      Math.abs(
        (mid(4) - mid(0)) * (mid(9) - mid(1)) -
          (mid(8) - mid(0)) * (mid(5) - mid(1)),
      ) / 2;
  }
  assert.deepEqual(
    vertices,
    new Set([
      "0,0,0,0",
      "1,0,1,0",
      "1,1,1,1",
      "0,1,0,1",
      "0.25,0.25,0.5,0.25",
      "0.5,0.75,0.5,0.5",
    ]),
  );
  assert.equal(area, 1);
});

import {
  shortlist,
  type Candidate,
} from "../../app/admin/social-posts/photo-journey/album-selection";
test("album choices remove near duplicates, prefer sharp shots and preserve chronological endpoints", () => {
  const sample = (n: number, score: number): Candidate => ({
    file: new File([], "sample" + n),
    thumb: "",
    fallback: false,
    color: [n * 20, 0, 0],
    time: n,
    score,
    hash: 0,
  });
  const album = [
    sample(6, 1),
    sample(5, 2),
    sample(4, 8),
    sample(3, 8),
    sample(2, 1),
    sample(1, 1),
    sample(3, 10),
  ];
  assert.deepEqual(
    shortlist(album, 4).map((p) => [p.time, p.score]),
    [
      [1, 1],
      [3, 10],
      [4, 8],
      [6, 1],
    ],
  );
  assert.equal(shortlist(album, 12).length, 6);
});
