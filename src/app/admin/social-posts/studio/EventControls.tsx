"use client";
import { useState } from "react";
import {
  attendance,
  venues,
  weather,
  movement,
  zones,
  pausedPlay,
  isIndoor,
  type EventScene,
} from "@/lib/social-posts/event-scene";
import {
  actionsFor,
  cameras,
  moods,
  people,
  roles,
  type Product,
} from "@/lib/social-posts/creative";
import { fresh, type Project, type Shot } from "./project";
import { moveScene, startEvent, crowdSummary } from "./event";
import { Select, Upload, Field, BlobView } from "./controls";

export type SavedClip = { title: string; url: string };
export function EventControls({
  tab,
  products,
  project: d,
  p,
  clips,
  patch,
  go,
  file,
  run,
  notice,imports=false,incoming,onImported,
}: {
 imports?:boolean; incoming?:SavedClip;onImported?:()=>void;
  tab: string;
  products: Product[];
  project: Project;
  p: Product;
  clips: SavedClip[];
  patch: (v: Partial<Project>) => void;
  go: (v: string) => void;
  file: (f: File, cb: (f: File) => void) => Promise<void>;
  run: (v: string, job: (signal: AbortSignal) => Promise<void>) => void;
  notice: (v: string) => void;
}) {
  const i = d.index,
    s = d.shots[i],
    e = s.event!,
    n = d.shots.length;
  const [custom, name] = useState("");
  const [manage, manageScenes] = useState(imports||!!incoming);
  const choices = products.filter(
    (x) =>
      x.slug !== p.slug &&
      x.slug !== "facility" &&
      !/tiger belly|4-in-1/i.test(x.title),
  );
  const common = [
    "Cornhole boards",
    "Popcorn cart",
    "Sno-cone machine",
    "Cotton candy machine",
    "Concession tent",
    "Generator",
    "Picnic tables",
    "Folding chairs",
    "Shade canopy",
    "Face painting booth",
    "Balloon arch",
    "Check-in tent",
  ];
  function change(v: Partial<Shot>, review = false) {
    patch({
      shots: d.shots.map((x, j) => (j === i ? { ...x, ...v } : x)),
      ...(review ? { approved: false } : {}),
    });
  }
  function scene(v: Partial<EventScene>, review = false) {
    change({ event: { ...e, ...v } }, review);
  }
  function add(title: string, reference = "") {
    if (!title.trim() || e.extras.length >= 6) return;
    const zone = /generator/i.test(title)
      ? "Service area"
      : zones[e.extras.length % 4];
    scene(
      {
        extras: [
          ...e.extras,
          { name: title.trim().slice(0, 120), quantity: 1, zone, reference },
        ],
      },
      !!reference,
    );
    name("");
  }
  function append(next: Shot) {
    if (n >= 10) return;
    patch({
      shots: [...d.shots, next],
      index: n,
      approved: false,
      format: "Reel",
    });
    go(next.imported ? "Render" : "Place");
  }
  function insert(input: File | SavedClip) {
    run("Checking clip", async (signal) => {
      let clip: Blob;
      if (input instanceof File) clip = input;
      else {
        const r = await fetch(input.url, { signal, credentials: "omit" });
        if (!r.ok) throw Error("Video unavailable. Upload the downloaded MP4.");
        clip = await r.blob();
      }
      if (!clip.size || clip.size > 50000000)
        throw Error("Choose an MP4 under 50 MB.");
      const { Input, MP4, BlobSource } = await import("mediabunny");
      const media = new Input({ source: new BlobSource(clip), formats: [MP4] });
      try {
        const video = await media.getPrimaryVideoTrack();
        if (
          !video ||
          !(await video.canDecode()) ||
          !(await video.computeDuration())
        )
          throw Error("Choose a playable MP4.");
      } finally {
        media.dispose();
      }
      signal.throwIfAborted();
      const next = {
        ...startEvent(fresh(p), p).shots[0],
        clip,
        imported: input instanceof File ? input.name : input.title,
      };
      if (
        n === 1 &&
        !s.clip &&
        !s.still &&
        confirm(
          "Replace the unrendered first scene with this clip? Cancel to append it instead.",
        )
      ) {
        patch({ shots: [next], index: 0, format: "Reel", approved: false });
        go("Render");
      } else append(next);
      if (input===incoming) onImported?.();
    });
  }
  const manager = (
    <>
    {incoming&&<button className="primary" disabled={n===10} onClick={()=>insert(incoming)}>Add {incoming.title}</button>}
      <div className="pair">
        <button
          disabled={n === 10}
          onClick={() => append(startEvent(fresh(p), p).shots[0])}
        >
          + New scene
        </button>
        <button
          disabled={n === 10 || !!s.imported}
          onClick={() =>
            append({
              ...s,
              still: undefined,
              clip: undefined,
              clipKey: undefined,
              stillKey: undefined,
              text: "",
            })
          }
        >
          Copy settings
        </button>
      </div>
      <div className="switches">
        <button disabled={!i} onClick={() => patch(moveScene(d, i - 1))}>
          ← Earlier
        </button>
        <button
          disabled={n === 1 && !s.imported && !s.still}
          onClick={() => {
            if (confirm("Remove this scene and its takes?")) {
              if (n === 1) patch(startEvent(fresh(p), p));
              else
                patch({
                  shots: d.shots.filter((_, k) => k !== i),
                  index: Math.min(i, n - 2),
                });
            }
          }}
        >
          Remove
        </button>
        <button
          disabled={i === n - 1}
          onClick={() => patch(moveScene(d, i + 1))}
        >
          Later →
        </button>
      </div>
      {n < 10 ? (
        <div className="pair">
          <Upload label="+ Import MP4" accept="video/mp4" change={insert} />
          <label>
            Prior renders
            <select
              disabled={!clips.length}
              value=""
              onChange={(ev) => insert(clips[+ev.target.value])}
            >
              <option value="" disabled>
                {clips.length ? "Add a video…" : "None saved"}
              </option>
              {clips.map((x, j) => (
                <option key={j} value={j}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <small>10 scenes · 50 seconds</small>
      )}
      <small>
        Each clip fits 5 seconds. The reel uses your Finish soundtrack instead
        of clip audio.
      </small>
      <button
        onClick={() => {
          if (confirm("Clear this event journey, including every clip?")) {
            patch({ ...startEvent(fresh(p), p), draft: undefined });
            manageScenes(false);
            go("Place");
          }
        }}
      >
        Start over
      </button>
    </>
  );
  if (s.imported)
    return (
      <>
        <h2>Imported · {s.imported}</h2>
        <p>
          This scene is already filmed. Add another scene to stage a new
          location.
        </p>
        {manager}
        <button className="primary" onClick={() => go("Finish")}>
          Finish reel
        </button>
      </>
    );
  if (tab === "Place")
    return (
      <>
        <div className="switches">
          <button aria-pressed={!manage} onClick={() => manageScenes(false)}>
            Location
          </button>
          <button aria-pressed={manage} onClick={() => manageScenes(true)}>
            Scenes &amp; imports · {n}
          </button>
        </div>
        {manage ? (
          manager
        ) : (
          <>
            <div className="pair">
              <Select
                label="Venue"
                list={venues}
                value={e.venue}
                change={(v) => scene({ venue: v as EventScene["venue"] })}
              />
              <Select
                label="Weather & light"
                list={weather}
                value={e.weather}
                change={(v) => scene({ weather: v as EventScene["weather"] })}
              />
            </div>
            <Field
              label="Location & event details"
              value={e.notes}
              max={280}
              change={(notes) => scene({ notes })}
              placeholder="Friday night lights, bleachers beyond the tents"
            />
            <div className="pair">
              <label>
                Main attraction
                <select
                  value={p.slug}
                  onChange={(ev) => {
                    const x = products.find((a) => a.slug === ev.target.value)!;
                    change(
                      {
                        unit: x.slug,
                        source: undefined,
                        action: actionsFor(x)[0],
                        event: {
                          ...e,
                          extras: e.extras.filter(
                            (a) => a.reference !== x.slug,
                          ),
                        },
                      },
                      true,
                    );
                  }}
                >
                  {products.map((x) => (
                    <option key={x.slug} value={x.slug}>
                      {x.title}
                    </option>
                  ))}
                </select>
              </label>
              <Select
                label="Position"
                list={zones}
                value={e.mainZone}
                change={(v) => scene({ mainZone: v as EventScene["mainZone"] })}
              />
            </div>
            <div className="pair">
              <Upload
                label={s.venuePhoto ? "Replace venue" : "+ Venue photo"}
                change={(f) =>
                  file(f, (venuePhoto) =>
                    change(
                      {
                        venuePhoto,
                        event: { ...e, locationRef: crypto.randomUUID() },
                      },
                      true,
                    ),
                  )
                }
              />
              <Upload
                label={s.source ? "Replace rental" : "+ Rental photo"}
                change={(f) =>
                  file(f, (source) =>
                    change(
                      { source, stillKey: undefined, clipKey: undefined },
                      true,
                    ),
                  )
                }
              />
            </div>
            {s.venuePhoto ? (
              <div className="line venue">
                <BlobView file={s.venuePhoto} type="image" />
                <button
                  onClick={() =>
                    change({
                      venuePhoto: undefined,
                      event: { ...e, locationRef: "" },
                    })
                  }
                >
                  Generate venue instead
                </button>
              </div>
            ) : (
              <small>
                AI creates the venue unless you add a real location photo.
              </small>
            )}
            {s.source && (
              <button
                onClick={() =>
                  change(
                    {
                      source: undefined,
                      stillKey: undefined,
                      clipKey: undefined,
                    },
                    true,
                  )
                }
              >
                Use listing photo
              </button>
            )}
            <button className="primary" onClick={() => go("Extras")}>
              Choose extras →
            </button>
          </>
        )}
      </>
    );
  if (tab === "Extras")
    return (
      <>
        <h2>Event stations · {e.extras.length}/6</h2>
        {e.extras.length < 6 && (
          <>
            <div className="pair">
              <label>
                Catalog photos
                <select
                  value=""
                  onChange={(ev) => {
                    const x = choices.find((x) => x.slug === ev.target.value)!;
                    add(x.title, x.slug);
                  }}
                >
                  <option value="" disabled>
                    + Real rental
                  </option>
                  {choices.map((x) => (
                    <option key={x.slug} value={x.slug}>
                      {x.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                AI props
                <select value="" onChange={(ev) => add(ev.target.value)}>
                  <option value="" disabled>
                    + Add prop
                  </option>
                  {common.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="pair">
              <Field
                label="Other prop"
                max={100}
                value={custom}
                change={name}
                placeholder="Ticket booth"
              />
              <button disabled={!custom.trim()} onClick={() => add(custom)}>
                Add prop
              </button>
            </div>
          </>
        )}
        {e.extras.map((x, j) => {
          const update = (v: Partial<typeof x>) =>
            scene({
              extras: e.extras.map((a, k) => (k === j ? { ...a, ...v } : a)),
            });
          return (
            <div key={j}>
              <div className="line">
                <strong>
                  {x.name} · {x.reference ? "Catalog" : "AI"}
                </strong>
                <button
                  aria-label={"Remove " + x.name}
                  onClick={() =>
                    scene({ extras: e.extras.filter((_, k) => k !== j) })
                  }
                >
                  ×
                </button>
              </div>
              <div className="pair">
                <Select
                  label="Quantity"
                  list={Array.from({ length: 12 }, (_, k) => String(k + 1))}
                  value={String(x.quantity)}
                  change={(v) => update({ quantity: +v })}
                />
                {/generator/i.test(x.name) ? (
                  <small>Isolated outdoor service area only</small>
                ) : (
                  <Select
                    label="Area"
                    list={zones}
                    value={x.zone}
                    change={(v) => update({ zone: v as typeof x.zone })}
                  />
                )}
              </div>
            </div>
          );
        })}
        <button className="primary" onClick={() => go("Crowd")}>
          Set the crowd →
        </button>
        <small>
          AI props are illustrative. Verify what’s actually available before
          advertising.
        </small>
      </>
    );
  if (tab === "Crowd")
    return (
      <>
        <div className="pair">
          <Select
            label="Crowd size"
            list={attendance}
            value={e.crowd}
            change={(v) => scene({ crowd: v as EventScene["crowd"] })}
          />
          <Select
            label="Camera"
            list={cameras}
            value={s.camera}
            change={(camera) => change({ camera })}
          />
        </div>
        {e.crowd !== "Setup only" && !pausedPlay(e) ? (
          <>
            <Select
              label="Background movement"
              list={movement}
              value={e.flow}
              change={(v) => scene({ flow: v as EventScene["flow"] })}
            />
            <div className="pair">
              <Select
                label="Featured guests"
                list={people.slice(0, -2)}
                value={s.cast}
                change={(cast) =>
                  change({
                    cast,
                    action: ["Adults", "Corporate team"].includes(cast)
                      ? actionsFor(p).at(-1)!
                      : actionsFor(p)[0],
                  })
                }
              />
              <Select
                label="Mood"
                list={moods}
                value={s.mood}
                change={(mood) => change({ mood })}
              />
            </div>
            <div className="pair">
              <Select
                label="Role"
                list={roles}
                value={s.role}
                change={(role) => change({ role })}
              />
              <Select
                label="Activity"
                list={
                  ["Adults", "Corporate team"].includes(s.cast)
                    ? actionsFor(p).slice(-6)
                    : actionsFor(p)
                }
                value={s.action}
                change={(action) => change({ action })}
              />
            </div>
            <Field
              label="Action"
              value={s.action}
              max={350}
              change={(action) => change({ action })}
            />
            <Field
              label="Reaction"
              value={s.reaction}
              max={220}
              change={(reaction) => change({ reaction })}
            />
          </>
        ) : (
          <p>{crowdSummary(e)}</p>
        )}
        <button
          className="primary"
          onClick={() => {
            if (
              e.venue === "Custom location" &&
              !e.notes.trim() &&
              !e.locationRef
            ) {
              notice("Describe your location or add a photo.");
              return;
            }
            go("Render");
          }}
        >
          Review scene →
        </button>
      </>
    );
  return (
    <>
      <h2>
        {e.venue} · {e.weather}
      </h2>
      <p>
        {p.title} · {crowdSummary(e)}
      </p>
      {!!e.extras.length && (
        <small>
          {e.extras.map((x) => x.quantity + " × " + x.name).join(" · ")}
        </small>
      )}
      {isIndoor(e) && <small>Weather is visible outside only.</small>}
    </>
  );
}
