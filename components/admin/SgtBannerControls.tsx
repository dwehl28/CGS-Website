"use client";

import { useState } from "react";
import { sgtBannerHref, sgtBannerOptions, type SgtBannerTournamentGroup } from "@/lib/cgl-sgt-banner";
import { absoluteUrl } from "@/lib/seo";

const selectStyle = "field-control min-w-0 text-base font-medium";

export default function SgtBannerControls({ tours, tournamentGroups }: {
  tours: { id: string; name: string }[];
  tournamentGroups: SgtBannerTournamentGroup[];
}) {
  const [selection, setSelection] = useState(`tour:${tours[0]?.id ?? "all"}`);
  const [mode, setMode] = useState("net");
  const [edge, setEdge] = useState("bottom");
  const [message, setMessage] = useState("");
  const [scope, id] = selection.split(":");
  const href = sgtBannerHref(sgtBannerOptions(scope === "tournament" ? { tournament: id, mode, edge } : { tour: id, mode, edge }));
  const url = absoluteUrl(href);
  const selectedName = scope === "tournament"
    ? tournamentGroups.flatMap((group) => group.options).find((item) => item.id === id)?.label
    : tours.find((tour) => tour.id === id)?.name ?? "All club tournaments";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("OBS link copied.");
    } catch {
      setMessage("Clipboard access was unavailable. Select the link above and copy it manually.");
    }
  }

  return <section className="panel rounded-[2rem] p-5 sm:p-8" aria-labelledby="sgt-banner-title">
    <div className="eyebrow">OBS browser source</div>
    <h2 id="sgt-banner-title" className="mt-3 text-3xl">SGT Scoreboard Banner</h2>
    <p className="mt-3 text-zinc-300">Add a Browser Source in OBS at <strong>1920 &times; 1080</strong>, then paste the link below. The rest of the canvas is transparent. Each page stays on screen for eight seconds.</p>
    <div className="my-6 grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <label className="grid min-w-0 gap-2 text-sm font-semibold">Tournament or tour
        <select className={selectStyle} aria-describedby="sgt-source-hint" value={selection} onChange={(event) => { setSelection(event.target.value); setMessage(""); }}>
          {tournamentGroups.map((group) => <optgroup key={group.label} label={group.label}>
            {group.options.map((item) => <option key={item.id} value={`tournament:${item.id}`}>{item.label}</option>)}
          </optgroup>)}
          <optgroup label="Whole tours">
            {tours.map((item) => <option key={item.id} value={`tour:${item.id}`}>{item.name}</option>)}
            <option value="tour:all">All club tournaments</option>
          </optgroup>
        </select>
      </label>
      <label className="grid min-w-0 gap-2 text-sm font-semibold">Score display
        <select className={selectStyle} value={mode} onChange={(event) => { setMode(event.target.value); setMessage(""); }}>
          <option value="net">Nett</option><option value="gross">Gross</option>
        </select>
      </label>
      <label className="grid min-w-0 gap-2 text-sm font-semibold">Screen placement
        <select className={selectStyle} value={edge} onChange={(event) => { setEdge(event.target.value); setMessage(""); }}>
          <option value="bottom">Bottom of screen</option><option value="top">Top of screen</option>
        </select>
      </label>
    </div>
    <p id="sgt-source-hint" className="mb-4 text-base text-zinc-400"><strong className="block [overflow-wrap:anywhere]">Selected: {selectedName}</strong>Pick a tournament for just that event, or a whole tour to rotate through its tournaments. Newly created SGT tournaments appear after a successful sync and page refresh.</p>
    <label className="grid min-w-0 gap-2 text-sm font-semibold">OBS Browser Source URL
      <textarea className={`${selectStyle} resize-y [field-sizing:content] [overflow-wrap:anywhere]`} readOnly rows={4} value={url} onFocus={(event) => event.currentTarget.select()} />
    </label>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" className="btn-primary" onClick={copyLink}>Copy OBS link</button>
      <a className="btn-secondary" href={href} target="_blank" rel="noopener noreferrer">Open banner preview</a>
      <span role="status" className="text-sm text-zinc-300">{message}</span>
    </div>
    <p className="mt-5 text-sm text-zinc-400">No login is needed in OBS. Changing these settings creates a new link; paste it into OBS to switch the view.</p>
  </section>;
}
