export type Candidate = {
  file: File;
  time: number;
  score: number;
  hash: number;
  color: number[];
  thumb: string;
  fallback: boolean;
};
function similar(a: Candidate, b: Candidate) {
  let bits = (a.hash ^ b.hash) >>> 0,
    count = 0;
  while (bits) {
    bits &= bits - 1;
    count++;
  }
  return (
    count <= 3 &&
    a.color.every((channel, i) => Math.abs(channel - b.color[i]) < 15)
  );
}
export function shortlist(rows: Candidate[], limit: number) {
  const unique: Candidate[] = [];
  for (const item of [...rows].sort((a, b) => b.score - a.score)) {
    if (!unique.some((other) => similar(other, item))) unique.push(item);
  }
  unique.sort(
    (a, b) =>
      a.time - b.time ||
      a.file.name.localeCompare(b.file.name, undefined, { numeric: true }),
  );
  if (unique.length <= limit) return unique;
  // Keep the first and last milestones, then select the clearest shot in each chronological group.
  const chosen = [unique[0]];
  for (let i = 0; i < limit - 2; i++) {
    const edge = (j: number) =>
      1 + Math.floor((j * (unique.length - 2)) / (limit - 2));
    chosen.push(
      unique
        .slice(edge(i), edge(i + 1))
        .reduce((a, b) => (a.score >= b.score ? a : b)),
    );
  }
  return [...chosen, unique[unique.length - 1]];
}
export async function inspect(file: File): Promise<Candidate> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 16000000)
    throw Error();
  const { parse } = await import("exifr");
  const meta = await parse(file, ["DateTimeOriginal", "CreateDate"]).catch(
    () => null,
  );
  const date = meta?.DateTimeOriginal ?? meta?.CreateDate;
  const captured = date instanceof Date && Number.isFinite(date.getTime());
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = 112;
  canvas.height = 112;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, 112, 112);
  bmp.close();
  const data = ctx.getImageData(0, 0, 112, 112).data;
  let edges = 0,
    clipped = 0;
  const color = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) color[c] += data[i + c] / 12544;
    const v = data[i + 1];
    if (v < 16 || v > 239) clipped++;
    if (i >= 448 && i % 448)
      edges += Math.abs(v - data[i - 3]) + Math.abs(v - data[i - 447]);
  }
  const thumb = canvas.toDataURL("image/jpeg", 0.65);
  ctx.drawImage(canvas, 0, 0, 9, 4);
  const small = ctx.getImageData(0, 0, 9, 4).data;
  let hash = 0;
  for (let i = 0; i < 36; i++)
    if (i % 9 !== 8)
      hash = (hash << 1) | Number(small[i * 4 + 1] > small[i * 4 + 5]);
  return {
    file,
    score: edges / 12544 - (60 * clipped) / 12544,
    hash,
    color,
    time: captured ? date.getTime() : file.lastModified,
    fallback: !captured,
    thumb,
  };
}
