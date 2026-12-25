"use client";

/**
 * Live workforce map — every checked-in employee as a live marker; tap one
 * for their shift card, or lock on to follow their movement in real time.
 */

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ScreenHeader } from "@/components/shell";
import { FeatureGate, useFeature } from "@/components/FeatureGate";
import { SiteMap, type MapMarker } from "@/components/SiteMap";
import { Avatar, BottomSheet, Chip, SearchField, Segmented, useNowTick } from "@/components/ui";
import { StatusPills, countByStatus } from "@/components/StatusPills";

import {
  fmtClock,
  fmtDistance,
  fmtDuration,
  fmtRelative,
  fmtTime,
  initialsOf,
} from "@/lib/format";
import { liveBoard, trailFor, type LiveStatus } from "@/lib/metrics";
import { useWorkforce } from "@/lib/store";
import { IArrowR, ICrosshair, IRoute } from "@/components/WfIcons";
import { matches } from "@/lib/search";

export default function LiveMapPage() {
  return (
    <Suspense fallback={<div className="px-4 pt-6 text-sm text-[var(--wf-muted)]">Loading…</div>}>
      <LiveGated />
    </Suspense>
  );
}

/*
 * The map is the feature, so the gate covers the screen rather than a panel
 * inside it — it is reached by deep link as well as from the dashboard, so
 * hiding the entry points is not enough on its own.
 *
 * The header is rendered here only when the gate closes, because LiveInner
 * draws its own. One screen, one header, one way back, whichever branch runs.
 */
function LiveGated() {
  const allowed = useFeature("liveTracking");
  if (allowed) return <LiveInner />;
  return (
    <div>
      <ScreenHeader title="Live" />
      <FeatureGate feature="liveTracking">{null}</FeatureGate>
    </div>
  );
}

function LiveInner() {
  const { state } = useWorkforce();
  const params = useSearchParams();
  const now = useNowTick(5);
  const [projectId, setProjectId] = useState(
    () => params.get("project") ?? state.projects[0]?.id ?? "",
  );
  const [selectedId, setSelectedId] = useState<string | null>(params.get("track"));
  const [tracking, setTracking] = useState(!!params.get("track"));

  const project = state.projects.find((p) => p.id === projectId) ?? null;
  const board = useMemo(() => liveBoard(state, projectId, now), [state, projectId, now]);
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState<string | null>(null);

  // Everyone checked in here, placed at their last fix — or, until the first
  // fix arrives (or when the phone stops sending them), at the spot they
  // checked in. Requiring a fix dropped those people altogether: the
  // dashboard said six on site while this map said "Nobody is checked in".
  const working = board.filter(
    (b) => b.state === "working" && (b.lastPoint || b.attendance?.checkIn?.coords),
  );

  // Counts over everyone on site, before the department filter — so
  // picking one trade does not blank the others (see StatusPills).
  const deptCounts = useMemo(
    () => countByStatus(working, (b) => b.user.department || "Unassigned"),
    [working],
  );

  const roster = useMemo(() => {
    return working
      .filter((b) => !dept || (b.user.department || "Unassigned") === dept)
      .filter(
        (b) => matches(query, b.user.name, b.user.employeeCode, b.user.designation),
      )
      .sort(
        (a, b) =>
          (a.attendance?.checkIn?.at ?? Infinity) -
          (b.attendance?.checkIn?.at ?? Infinity),
      );
  }, [working, dept, query]);
  const selected = board.find((b) => b.user.id === selectedId) ?? null;

  const trail = useMemo(
    () =>
      tracking && selected?.attendance
        ? trailFor(state, selected.attendance.id).map((p) => ({ lat: p.lat, lng: p.lng, at: p.at, segmentStart: p.segmentStart }))
        : [],
    [tracking, selected, state],
  );

  const markers: MapMarker[] = working.map((b) => {
    const at = b.lastPoint ?? b.attendance!.checkIn!.coords;
    return {
      id: b.user.id,
      coords: { lat: at.lat, lng: at.lng },
      kind: "worker" as const,
      hue: b.user.avatarHue,
      initials: initialsOf(b.user.name),
      label: b.lastPoint
        ? `${b.user.name.split(" ")[0]} — ${b.place}`
        : `${b.user.name.split(" ")[0]} — checked in here ${fmtTime(b.attendance!.checkIn!.at)}, no GPS since`,
      // Only a live fix pulses; a check-in spot is where they were, not are.
      pulse: !!b.lastPoint,
      selected: b.user.id === selectedId,
      dim: (!!selectedId && b.user.id !== selectedId) || !b.lastPoint,
      onClick: () => {
        setSelectedId(b.user.id);
        setTracking(false);
      },
    };
  });

  const followPoint =
    tracking && selected?.lastPoint
      ? { lat: selected.lastPoint.lat, lng: selected.lastPoint.lng }
      : null;

  return (
    <div>
      <ScreenHeader
        back
        title="Live Workforce Map"
        sub={`${working.length} employee${working.length === 1 ? "" : "s"} on site right now`}
      />
      <div className="flex flex-col gap-4 px-4">
        <Segmented
          ariaLabel="Project"
          value={projectId}
          onChange={(id) => {
            setProjectId(id);
            setSelectedId(null);
            setTracking(false);
          }}
          size="sm"
          options={state.projects.map((p) => ({
            value: p.id,
            label: p.name.split(" ").slice(0, 2).join(" "),
          }))}
        />

        <SiteMap
          project={project}
          markers={markers}
          trail={trail}
          trailColor="var(--wf-green)"
          follow={followPoint}
          heightClass="h-[420px] md:h-[500px]"
        >
          {tracking && selected && (
            <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-xl bg-black/75 px-3 py-2 text-[0.74rem] font-bold text-white shadow-lg backdrop-blur">
              <span className="wf-pulse-dot" style={{ background: "var(--wf-green)", width: 8, height: 8 }} />
              Tracking {selected.user.name}
              <button
                className="ml-1 cursor-pointer rounded-md bg-white/15 px-2 py-0.5 text-[0.66rem] hover:bg-white/25"
                onClick={() => setTracking(false)}
              >
                Stop
              </button>
            </div>
          )}
        </SiteMap>

        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Search name, code, trade…"
        />

        {/* Who is on site, by trade. The same counts-that-filter the
            attendance tables use — a supervisor asking "how many masons do
            I have right now" is asking the same shape of question. */}
        <StatusPills
          counts={deptCounts}
          value={dept}
          onChange={setDept}
          emptyLabel="Nobody is checked in on this project right now."
        />

        {/* Ordered by who arrived first, not alphabetically. The question
            this list answers on a site is "who has been here longest" —
            and it puts the person nearing overtime at the top rather than
            whoever happens to be called Arun. */}
        <div className="flex flex-col gap-2">
          {roster.map((b) => (
            <button
              key={b.user.id}
              onClick={() => {
                setSelectedId(b.user.id);
                setTracking(false);
              }}
              className={`wf-card2 flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition ${
                b.user.id === selectedId
                  ? "border-[var(--wf-amber)]"
                  : "hover:border-[var(--wf-line-strong)]"
              }`}
              style={
                b.user.id === selectedId
                  ? { boxShadow: "0 0 0 1.5px var(--wf-amber)" }
                  : undefined
              }
            >
              <Avatar name={b.user.name} hue={b.user.avatarHue} photo={b.user.photo} size={36} ring="green" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{b.user.name}</span>
                <span className="block truncate text-[0.72rem] text-[var(--wf-muted)]">
                  {b.user.department} · {b.place}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-semibold tabular-nums text-[var(--wf-green)]">
                  {fmtDuration(Math.round(b.workedMs / 60000))}
                </span>
                <span className="block text-[0.66rem] tabular-nums text-[var(--wf-faint)]">
                  in {b.attendance?.checkIn ? fmtTime(b.attendance.checkIn.at) : "—"}
                </span>
              </span>
            </button>
          ))}
          {roster.length === 0 && working.length > 0 && (
            <p className="wf-card2 px-4 py-6 text-center text-sm text-[var(--wf-muted)]">
              Nobody here matches.
            </p>
          )}
        </div>
      </div>

      {/* employee card */}
      <BottomSheet
        open={!!selected && !tracking}
        onClose={() => setSelectedId(null)}
        title={selected?.user.name}
      >
        {selected && <LiveCard status={selected} now={now} onTrack={() => setTracking(true)} />}
      </BottomSheet>
    </div>
  );
}

function LiveCard({
  status: b,
  now,
  onTrack,
}: {
  status: LiveStatus;
  now: number;
  onTrack: () => void;
}) {
  const { state } = useWorkforce();
  const todayUpdate = state.updates.find(
    (u) => u.employeeId === b.user.id && u.attendanceId === b.attendance?.id,
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Avatar name={b.user.name} hue={b.user.avatarHue} photo={b.user.photo} size={52} ring="green" />
        <div className="min-w-0 flex-1">
          <p className="text-[0.78rem] text-[var(--wf-muted)]">
            {b.user.designation} · {b.user.employeeCode}
          </p>
          <p className="flex items-center gap-1.5 text-[0.8rem] font-semibold text-[var(--wf-green)]">
            <span className="wf-pulse-dot" style={{ background: "var(--wf-green)", width: 7, height: 7 }} />
            Working · {b.place}
          </p>
        </div>
        <Chip tone="neutral">
          {b.lastPoint ? `updated ${fmtRelative(b.lastPoint.at, now)}` : "no fix"}
        </Chip>
      </div>
      <div className="grid grid-cols-3 gap-2.5 text-center">
        <div className="wf-card2 px-2 py-2.5">
          <div className="wf-display text-[1rem] tabular-nums">{b.attendance?.checkIn ? fmtTime(b.attendance.checkIn.at) : "—"}</div>
          <div className="text-[0.6rem] font-bold uppercase tracking-wider text-[var(--wf-faint)]">Check-in</div>
        </div>
        <div className="wf-card2 px-2 py-2.5">
          <div className="wf-display text-[1rem] tabular-nums text-[var(--wf-green)]">{fmtClock(b.workedMs).slice(0, 5)}</div>
          <div className="text-[0.6rem] font-bold uppercase tracking-wider text-[var(--wf-faint)]">Duration</div>
        </div>
        <div className="wf-card2 px-2 py-2.5">
          <div className="wf-display text-[1rem] tabular-nums text-[var(--wf-blue)]">{fmtDistance(b.attendance?.distanceMeters ?? 0)}</div>
          <div className="text-[0.6rem] font-bold uppercase tracking-wider text-[var(--wf-faint)]">Distance</div>
        </div>
      </div>
      {todayUpdate ? (
        <div className="wf-card2 p-3.5">
          <p className="mb-1 text-[0.66rem] font-bold uppercase tracking-wider text-[var(--wf-violet)]">
            Today&apos;s work update · {fmtTime(todayUpdate.at)}
          </p>
          <p className="text-[0.82rem] leading-snug">{todayUpdate.description}</p>
        </div>
      ) : (
        <p className="text-center text-[0.76rem] text-[var(--wf-faint)]">No work update yet today.</p>
      )}
      {/* Stacked, not side by side: "Track employee" wraps to two lines
          in half a row at phone widths, so each action gets the full row
          instead of a cramped half. */}
      <div className="flex flex-col gap-2">
        <button className="wf-btn wf-btn-primary w-full" onClick={onTrack}>
          <ICrosshair size={16} /> Track employee
        </button>
        <Link
          href={`/manager/history?att=${b.attendance?.id ?? ""}`}
          className="wf-btn wf-btn-ghost w-full"
        >
          <IRoute size={16} /> Route so far
        </Link>
      </div>
      <Link
        href={`/manager/employee?id=${b.user.id}`}
        className="flex items-center justify-center gap-1 text-[0.78rem] font-semibold text-[var(--wf-muted)] hover:text-[var(--wf-fg)]"
      >
        Full profile <IArrowR size={13} />
      </Link>
    </div>
  );
}
