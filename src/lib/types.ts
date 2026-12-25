/**
 * Workfence — construction workforce attendance & live-site tracking.
 *
 * Domain entities. Everything is serialisable so the whole store can be
 * persisted to localStorage and replayed offline (see `store.tsx`).
 *
 * Timestamps are epoch milliseconds; dates are ISO `YYYY-MM-DD` strings in the
 * project's local calendar so a shift never straddles two "days".
 */

/**
 * Access levels, lowest to highest:
 *   employee   — own attendance and shift only
 *   manager    — the projects they run, inside their client org
 *   admin      — Client Owner/Admin: everything inside their client org
 *   superadmin — Product Owner: the platform itself, across all clients
 */
export type Role = "employee" | "manager" | "admin" | "superadmin";

export type LatLng = { lat: number; lng: number };

/* ------------------------------------------------------------------ users */

/**
 * A membership's state. `revoked` is the company ending it: the row stays,
 * because the attendance and payroll that point at it are the company's
 * records, but nothing resolves for the person there any more.
 */
export type EmployeeStatus = "active" | "inactive" | "on-leave" | "revoked";

export interface User {
  id: string;
  /** Owning tenant. Empty for the platform Super Admin, who has no org. */
  orgId: string;
  name: string;
  employeeCode: string;
  role: Role;
  designation: string;
  department: string;
  /**
   * The identity. Email is what a person signs in with, so it doubles as
   * the unique key across the org — two people cannot share one.
   */
  email: string;
  /** Contact number. Useful, but no longer how anyone is identified. */
  phone?: string;
  /** Initials-based avatar tint, drawn whenever there is no photo. */
  avatarHue: number;
  /**
   * A photograph, if there is one. Filled from Google or Outlook when the
   * person signs in with them, unless somebody has set one by hand.
   */
  photo?: string;
  /**
   * Which identity provider last vouched for this person, and when.
   *
   * Written by the database at every sign-in, never by the app: who
   * confirmed an address is not something a client gets to say about
   * itself. Absent in demo data and for anyone who has never signed in.
   */
  authProvider?: "google" | "azure" | "email" | (string & {});
  /** The provider has confirmed the address. */
  emailVerified?: boolean;
  /** Last sign-in, ms since epoch. Absent for an invitee who never has. */
  lastSignInAt?: number;
  status: EmployeeStatus;
  projectIds: string[];
  /** Contracted shift for punctuality scoring, minutes from midnight. */
  shiftStart: number;
  shiftEnd: number;
  joinedAt: number;
  supervisorRating?: number;
  /**
   * Whether this person may sign in to the mobile app.
   *
   * Their email address is the identity they sign in with. Someone without
   * app access still appears in the roster, is still marked present, and is
   * still paid; they simply never sign in.
   */
  appAccess?: boolean;
  /**
   * Enrolled face, for verifying who is checking in.
   *
   * Descriptors, not photographs: 128 floats per sample that can be
   * compared against another face and cannot be turned back into one.
   * Several samples because a face reads differently in different light,
   * and the enrolment is worth more than one good frame.
   *
   * Biometric data, held on the device that captured it and removed when
   * the enrolment is deleted.
   */
  face?: {
    descriptors: number[][];
    enrolledAt: number;
    enrolledBy?: string;
  };
  /** Assigned vehicle — decides the petrol rate that applies to their travel. */
  vehicle?: Vehicle;
}

/* --------------------------------------------------------------- vehicles */

export type VehicleType = "two-wheeler" | "four-wheeler" | "none";

/**
 * The vehicle a person travels for work in. Permission-controlled like
 * salary: it carries a registration number, which is personal data, and the
 * rate it selects is money.
 */
export interface Vehicle {
  type: VehicleType;
  ownership: "personal" | "company" | "rental" | "other";
  registration?: string;
  fuelType?: string;
}

/* --------------------------------------------------------------- projects */

export type ProjectStatus =
  | "planning"
  | "active"
  | "on-hold"
  | "completed";

export type GeofenceKind = "polygon" | "circle";

export interface Geofence {
  kind: GeofenceKind;
  /** Polygon vertices (>=3) in draw order. Empty for circle fences. */
  polygon: LatLng[];
  /** Circle centre + radius (metres). Ignored for polygon fences. */
  center: LatLng;
  radius: number;
  /** Grace band outside the fence that still counts as "at the gate". */
  bufferMeters: number;
}

/** Named area inside a site — used to label where a worker actually is. */
export interface SiteZone {
  id: string;
  name: string;
  center: LatLng;
  radius: number;
  kind: "work" | "material" | "welfare" | "access" | "hazard";
}

/**
 * What a premise is. Both are geofenced places a worker can be assigned to;
 * the distinction exists because a shift under `outside-only` tracking has to
 * be closed at one of them, and "go back to the office" is a different
 * instruction from "go back to the site".
 */
export type PremiseKind = "site" | "office";

/**
 * When a shift's location trail is recorded.
 *
 * - `full-shift` — continuously from check-in to checkout. The worker's
 *   movement around the site is part of the record.
 * - `outside-only` — nothing is recorded while the worker is inside the
 *   boundary; recording starts when they leave and runs until checkout. For
 *   crews whose on-site movement is nobody's business but whose trips away
 *   from it are: material runs, client visits, site-to-site transfers.
 *
 * The second mode is what makes the checkout rule necessary. If the shift
 * could be closed anywhere, a worker could leave and end the trail in the
 * middle of the trip — so under `outside-only` checkout is only accepted
 * inside one of their assigned premises.
 */
export type TrackingMode = "full-shift" | "outside-only";

export interface Project {
  id: string;
  /** Owning tenant — every project read is scoped by this. */
  orgId: string;
  /** Site or office. Both are valid places to start and end a shift. */
  kind: PremiseKind;
  /** Whether on-site movement is recorded. See {@link TrackingMode}. */
  trackingMode: TrackingMode;
  /**
   * Whether work travel may be recorded from this premise at all.
   *
   * Independent of `trackingMode` on purpose (spec §7): a site can record
   * nothing of a worker's movement around it and still let them log an
   * approved run to a supplier. Absent on projects created before travel
   * existed, where it reads as off.
   */
  travelTracking?: boolean;
  code: string;
  name: string;
  client: string;
  address: string;
  siteContact: string;
  siteContactPhone: string;
  managerId: string;
  startDate: string;
  endDate: string;
  status: ProjectStatus;
  description: string;
  location: LatLng;
  geofence: Geofence;
  zones: SiteZone[];
  employeeIds: string[];
  /** Rules that decide "late", "early out" and geofence-exit handling. */
  rules: {
    shiftStart: number;
    shiftEnd: number;
    lateGraceMinutes: number;
    minShiftMinutes: number;
    /** Minutes outside the fence before an exit alert is raised. */
    exitAlertMinutes: number;
    autoCheckoutHours: number;
    /**
     * Whether a checked-in employee sees co-workers on this site on their
     * shift map. An admin's call, per project. Absent reads as on — the
     * crew view shipped on — so only `false` hides it. Kept in `rules`
     * because that column is already free-form, so no migration is needed.
     */
    showCrewOnMap?: boolean;
  };
  createdAt: number;
}

/* ----------------------------------------------------------------- travel */

/** Why a run was made. Only configured purposes qualify for allowance. */
export const TRAVEL_PURPOSES = [
  "Material Pickup",
  "Client Visit",
  "Supplier Visit",
  "Other Project Site",
  "Government Office",
  "Inspection",
  "Meeting",
  "Delivery",
  "Other",
] as const;

export type TravelPurpose = (typeof TRAVEL_PURPOSES)[number];

/** Where a travel session started or finished, and what that place was. */
export interface TravelAnchor {
  kind: "base" | "project" | "office" | "custom";
  name: string;
  address?: string;
  coords: LatLng;
  at: number;
  /** Set when the anchor is one of the org's premises. */
  projectId?: string;
}

/** A GPS reading the engine refused to trust, kept so a manager can see why. */
export interface TravelFlag {
  at: number;
  kind: "gps-jump" | "gps-gap" | "low-accuracy" | "offline";
  detail: string;
}

export type TravelStatus = "active" | "pending" | "approved" | "rejected";

/**
 * One approved work run: start point, route, end point, and what it earns.
 *
 * The distance is measured from the trail points tagged with this session's
 * id — never from the whole day — so ordinary movement around a site can
 * never turn into reimbursable travel (spec §1, §6, §7).
 */
export interface TravelSession {
  id: string;
  employeeId: string;
  projectId: string;
  /** The shift this run happened during, when there was one. */
  attendanceId?: string;
  date: string;
  start: TravelAnchor;
  end?: TravelAnchor;
  purpose: TravelPurpose;
  note?: string;
  vehicleType: VehicleType;
  /** Metres accepted by the sanitiser — GPS drift and jumps excluded. */
  distanceMeters: number;
  /** Readings the sanitiser rejected or found suspicious. */
  flags: TravelFlag[];
  status: TravelStatus;
  /** Distance a manager settled on, metres. Set only when they edited it. */
  approvedMeters?: number;
  decidedBy?: string;
  decidedAt?: number;
  decisionNote?: string;
  selfie?: string;
}

/* ------------------------------------------------------------- allowances */

/**
 * Petrol allowance policy: what a kilometre is worth, to whom, with what
 * ceilings. Never hard-coded — a client's rates live in these records
 * (spec §9, §27).
 */
export interface PetrolRule {
  id: string;
  orgId: string;
  name: string;
  vehicleType: VehicleType;
  ratePerKm: number;
  /** Ceilings; null = uncapped. */
  maxDailyKm: number | null;
  maxDailyAmount: number | null;
  approval: "auto" | "manager";
  /** Empty arrays mean "everyone" / "every project". */
  projectIds: string[];
  employeeIds: string[];
  effectiveFrom: string;
  status: "active" | "archived";
  createdAt: number;
}

export const MEAL_TYPES = [
  "Breakfast",
  "Lunch",
  "Dinner",
  "Night Meal",
  "Other",
] as const;

export type MealType = (typeof MEAL_TYPES)[number];

/**
 * Food allowance policy: a meal, a window, an amount, and what event has to
 * land inside the window to earn it. The event is always a verified record —
 * a geofenced check-in — never a typed-in arrival time (spec §18).
 */
export interface FoodRule {
  id: string;
  orgId: string;
  name: string;
  meal: MealType;
  /** Eligibility window, minutes from midnight. */
  startMinute: number;
  endMinute: number;
  trigger: "check-in" | "check-out";
  amount: number;
  projectIds: string[];
  employeeIds: string[];
  /** Empty = every shift; otherwise only these shifts qualify (spec §21). */
  shiftIds: string[];
  approval: "auto" | "manager";
  effectiveFrom: string;
  status: "active" | "archived";
  createdAt: number;
}

/**
 * A manager's decision on one earned allowance.
 *
 * Amounts are never stored — they are recomputed from the rule and the
 * attendance, exactly like pay. What is stored is the judgement: approved,
 * rejected, and by whom.
 */
export interface AllowanceDecision {
  id: string;
  employeeId: string;
  date: string;
  ruleId: string;
  status: "approved" | "rejected";
  by: string;
  at: number;
  note?: string;
}

/* ----------------------------------------------------------------- shifts */

/**
 * How a shift's clock works.
 *  - `fixed`     — a start and an end on the same calendar day.
 *  - `flexible`  — a required number of minutes; no fixed start/end.
 *  - `overnight` — the end lands on the following calendar day; attendance
 *                  stays filed under the check-in date.
 *  - `custom`    — same mechanics as fixed, named so managers can mark the
 *                  odd one out.
 */
export type ShiftKind = "fixed" | "flexible" | "overnight" | "custom";

/** A named, scheduled break inside a shift — a lunch window, a tea break. */
export interface BreakRule {
  id: string;
  name: string;
  /** Scheduled window, minutes from midnight. Optional — ad-hoc allowances have none. */
  startMinute?: number;
  endMinute?: number;
  durationMinutes: number;
  paid: boolean;
}

/** One overtime pay tier: from `afterHours` of OT onward, this multiplier. */
export interface OvertimeTier {
  afterHours: number;
  multiplier: number;
}

export interface OvertimeConfig {
  enabled: boolean;
  /** Minutes past shift end that count as nothing before OT begins. */
  graceMinutes: number;
  /**
   * OT has to reach this before any of it counts. Staying ten minutes late
   * is not overtime; it is staying ten minutes late.
   */
  minimumMinutes: number;
  /**
   * Credit OT in whole blocks of this size — 30 gives half-hours, 15 gives
   * quarter-hours, 0 counts every minute. Part-blocks are not credited, so
   * the figure on a payslip is one a person can check against a clock.
   */
  incrementMinutes: number;
  approval: "auto" | "manager";
  /** How the OT hour is priced. */
  method: "fixed-hourly" | "salary-multiplier";
  /** ₹ per OT hour when method is fixed-hourly. */
  hourlyRate: number;
  /** Multiplier tiers when method is salary-multiplier, sorted by afterHours. */
  tiers: OvertimeTier[];
  /** Flat bonus once OT crosses a threshold; null = no bonus rule. */
  bonusAfterHours: number | null;
  bonusAmount: number;
}

/**
 * A reusable shift definition. Assignments point at it; the payroll engine
 * reads it; nothing about pay is hard-coded here beyond structure.
 */
export interface ShiftDef {
  id: string;
  orgId: string;
  name: string;
  code: string;
  kind: ShiftKind;
  /** Minutes from midnight. For overnight shifts end < start. */
  startMinute: number;
  endMinute: number;
  /** Required minutes for flexible shifts; expected minutes otherwise. */
  requiredMinutes: number;
  /** Late grace after startMinute. */
  graceMinutes: number;
  breakRules: BreakRule[];
  maxBreaksPerShift: number;
  minBreakMinutes: number;
  maxBreakMinutes: number;
  /** Whether workers may start breaks themselves from the app. */
  employeeBreaksAllowed: boolean;
  breakApprovalRequired: boolean;
  overtime: OvertimeConfig;
  /** Working days, 0 = Sunday … 6 = Saturday. */
  workingDays: number[];
  projectIds: string[];
  status: "active" | "archived";
  createdAt: number;
}

/** Who is on which shift, from when. The latest effective one wins. */
export interface ShiftAssignment {
  id: string;
  employeeId: string;
  shiftId: string;
  /** ISO date this assignment starts applying. */
  effectiveFrom: string;
  assignedBy: string;
  at: number;
}

/* ----------------------------------------------------------- compensation */

export type SalaryType = "monthly" | "daily" | "hourly";

/**
 * One salary revision. History is the list of these — a change appends a new
 * record, it never rewrites an old one.
 */
export interface CompRecord {
  id: string;
  employeeId: string;
  type: SalaryType;
  /** ₹ per month / day / hour according to `type`. */
  amount: number;
  effectiveFrom: string;
  /** Working days per month, for deriving a daily rate from monthly pay. */
  workingDaysPerMonth: number;
  /** Standard paid minutes in a working day, for deriving an hourly rate. */
  standardDayMinutes: number;
  note?: string;
  setBy: string;
  at: number;
}

/** Org-wide payroll rules. Configuration, never code. */
export interface PayPolicy {
  lateDeduction: "none" | "per-minute" | "fixed";
  /** ₹ per late minute beyond grace (per-minute mode). */
  latePerMinuteRate: number;
  /** ₹ once per late day beyond grace (fixed mode). */
  lateFixedAmount: number;
  earlyOutDeduction: "none" | "per-minute" | "fixed";
  earlyPerMinuteRate: number;
  earlyFixedAmount: number;
  absenceDeduction: "full-day" | "none";
  /** Deduct break time beyond the shift's paid allowance. */
  excessBreakUnpaid: boolean;
  /** Whether managers may see salary figures (admins always can). */
  managerSeesSalary: boolean;
}

/* ---------------------------------------------------------------- payroll */

export type PayrollStatus =
  | "draft"
  | "calculated"
  | "review"
  | "approved"
  | "locked";

export interface PayrollAdjustment {
  id: string;
  employeeId: string;
  /** Signed ₹ — positive adds, negative deducts. */
  amount: number;
  note: string;
  by: string;
  at: number;
}

/**
 * One month's payroll for one org. The figures themselves are recomputed
 * from attendance + rules on demand; the run holds the workflow state and
 * the human decisions (adjustments, approval, lock).
 */
export interface PayrollRun {
  id: string;
  orgId: string;
  /** YYYY-MM */
  month: string;
  status: PayrollStatus;
  adjustments: PayrollAdjustment[];
  approvedBy?: string;
  approvedAt?: number;
  lockedAt?: number;
}

/* ------------------------------------------------------------- attendance */

export type AttendanceStatus =
  | "present"
  | "absent"
  | "late"
  | "early-checkout"
  | "missing-checkout"
  | "on-leave"
  | "holiday";

export interface AttendanceMark {
  at: number;
  coords: LatLng;
  accuracy: number;
  /** Data-URL of the captured selfie (or a generated placeholder). */
  selfie: string;
  /**
   * How the check-in selfie compared to the enrolled face.
   *
   * Absent when the person has no enrolment or the device cannot run the
   * model — which is not a failure and must not read as one. `verified:
   * false` means the comparison ran and disagreed.
   */
  faceCheck?: {
    verified: boolean;
    /** Distance to the nearest enrolled sample; lower is closer. */
    distance: number;
  };
  /**
   * What the phone's own sensor said when the person was asked to prove
   * they were holding it.
   *
   * A different question from `faceCheck`, kept beside it rather than folded
   * into it: this one says the device agreed, that one says the face at the
   * boundary matched the enrolment. Neither substitutes for the other, and
   * `"unavailable"` — a phone with no sensor, or nothing enrolled on it — is
   * recorded as plainly as a pass so that a reader can tell a device that
   * could not ask from one that asked and was answered.
   */
  deviceAuth?: "ok" | "cancelled" | "failed" | "unavailable";
  /** Human-readable zone/landmark resolved from the site plan. */
  place: string;
  insideGeofence: boolean;
  /** Set when the record was captured offline and synced later. */
  syncedAt?: number;
}

/** One break inside a shift. Open while `end` is unset. */
export interface BreakEntry {
  id: string;
  start: number;
  end?: number;
  coordsStart?: LatLng;
  coordsEnd?: LatLng;
  /** Which scheduled break this was taken against, if any. */
  ruleId?: string;
}

/** The optional checkout voice note, recorded on the device. */
export interface VoiceNote {
  /**
   * data-URL of the audio (webm/ogg/mp4 per browser). Empty when the phone
   * would not give the recorder and the speech recogniser the microphone at
   * the same time — the transcript survives, the audio does not.
   */
  dataUrl: string;
  seconds: number;
  at: number;
  coords?: LatLng;
  place?: string;
  /** What the worker said, as dictated on-device. */
  transcript?: string;
  /** BCP-47 tag the recogniser was listening in. */
  transcriptLang?: string;
}

export type OvertimeStatus = "auto-approved" | "pending" | "approved" | "rejected";

/** Overtime worked on one attendance day, and what became of it. */
export interface OvertimeRecord {
  minutes: number;
  status: OvertimeStatus;
  /** Manager may trim the minutes on approval; original kept for the trail. */
  approvedMinutes?: number;
  decidedBy?: string;
  decidedAt?: number;
  note?: string;
}

export interface Attendance {
  id: string;
  employeeId: string;
  projectId: string;
  date: string;
  checkIn?: AttendanceMark;
  checkOut?: AttendanceMark;
  /** Worked minutes; computed on checkout, null while the shift is open. */
  workedMinutes?: number;
  distanceMeters: number;
  status: AttendanceStatus;
  /** Geofence exit/return events recorded during the shift. */
  events: ShiftEvent[];
  /** Breaks taken during this shift, in order. Absent on old records. */
  breaks?: BreakEntry[];
  /** Shift definition in force when the day opened. */
  shiftId?: string;
  /** Overtime detected at checkout, with its approval state. */
  overtime?: OvertimeRecord;
  /** Optional voice note captured at checkout. */
  voiceNote?: VoiceNote;
  autoClosed?: boolean;
  /**
   * Who recorded this and how, when it was not the worker themselves.
   *
   * A day marked from a supervisor's group photo is a different kind of
   * record from one a person checked into: no selfie of their own, no GPS
   * fix from their phone, and someone else's judgement in the middle of
   * it. Saying so is the difference between a register and a guess.
   */
  markedBy?: {
    userId: string;
    method: "group-photo" | "manual";
    at: number;
    /** The capture this came from, so the photo is always one hop away. */
    groupAttendanceId?: string;
    teamId?: string;
  };
  note?: string;
}

export type ShiftEventKind =
  | "geofence-exit"
  | "geofence-return"
  | "gps-lost"
  | "gps-restored"
  | "low-accuracy"
  | "offline"
  | "synced"
  | "auto-checkout";

export interface ShiftEvent {
  id: string;
  at: number;
  kind: ShiftEventKind;
  detail: string;
}

/* --------------------------------------------------------- location trail */

export interface LocationPoint {
  id: string;
  attendanceId: string;
  employeeId: string;
  projectId: string;
  lat: number;
  lng: number;
  accuracy: number;
  /** metres/second */
  speed: number;
  /** degrees clockwise from true north */
  heading: number;
  at: number;
  /** True while the point sat in the offline outbox. */
  queued?: boolean;
  /**
   * The travel session this fix belongs to, when one was running. Only these
   * points are measured for petrol allowance — a shift trail is presence,
   * not reimbursable travel (spec §1, §6).
   */
  travelSessionId?: string;
  /**
   * First fix of a new stretch of recording. Only `outside-only` projects
   * produce these: the trail is a series of excursions with the on-site time
   * between them missing entirely, so the distance from the previous point is
   * not travel that was measured and the polyline must not be drawn through
   * the gap.
   */
  segmentStart?: boolean;
}

/** A place the worker stayed put — derived from the trail, not stored raw. */
export interface DwellSegment {
  start: number;
  end: number;
  center: LatLng;
  place: string;
  minutes: number;
}

/* ------------------------------------------------------------ work update */

export const WORK_CATEGORIES = [
  "Site Inspection",
  "Civil Work",
  "Electrical",
  "Plumbing",
  "Material Handling",
  "Quality Inspection",
  "Safety",
  "Supervision",
  "Documentation",
  "Other",
] as const;

export type WorkCategory = (typeof WORK_CATEGORIES)[number];

export interface WorkUpdate {
  id: string;
  employeeId: string;
  projectId: string;
  attendanceId?: string;
  /**
   * Logged against a whole gang rather than one worker.
   *
   * `employeeId` still names the author — a site engineer writing on behalf
   * of the team — because someone is always accountable for a statement
   * about work. The team is what the statement is *about*.
   */
  teamId?: string;
  date: string;
  at: number;
  category: WorkCategory;
  /** "shift" = logged during the day, "daily" = end-of-day summary. */
  kind: "shift" | "daily";
  description: string;
  completed?: string;
  inProgress?: string;
  blockers?: string;
  materials?: string;
  safety?: string;
  tomorrow?: string;
  photos: string[];
  voiceNoteSeconds?: number;
  coords?: LatLng;
  place?: string;
  status: "synced" | "queued";
}

/* ---------------------------------------------------------- notifications */

export type NotificationKind =
  | "check-in"
  | "check-out"
  | "late-check-in"
  | "missing-checkout"
  | "geofence-exit"
  | "tracking-interrupted"
  | "low-accuracy"
  | "work-update"
  | "tracking-started"
  | "reminder"
  | "sync"
  /* Membership and company events, raised by the database in the same
     transaction as the change — so one cannot exist without the other. */
  | "member-invited"
  | "member-joined"
  | "member-removed"
  | "member-restored"
  | "invitation-declined"
  | "company-renamed"
  | "company-updated"
  /* Raised by set_project_members, in the transaction that changes the
     roster — so being put on a site cannot happen without being told. */
  | "project-assigned";

export interface AppNotification {
  id: string;
  audience: Role;
  /** Scope to one user; undefined = everyone with the audience role. */
  userId?: string;
  kind: NotificationKind;
  title: string;
  body: string;
  at: number;
  read: boolean;
  severity: "info" | "success" | "warning" | "critical";
  link?: string;
}

/* -------------------------------------------------------------- telemetry */

export interface AuditEntry {
  id: string;
  at: number;
  actorId: string;
  action: string;
  target: string;
  detail?: string;
}

/** Anything captured while offline waits here until connectivity returns. */
export interface OutboxItem {
  id: string;
  at: number;
  kind: "location" | "attendance" | "work-update" | "selfie";
  label: string;
  payloadId: string;
}

/* ------------------------------------------------------------------ prefs */

export interface Permissions {
  location: "granted" | "denied" | "prompt";
  camera: "granted" | "denied" | "prompt";
  privacyAccepted: boolean;
}

export interface Settings {
  /** Where GPS fixes come from. Simulated keeps the app usable off-site. */
  locationSource: "simulated" | "device";
  /** Seconds between recorded fixes — the battery/accuracy dial. */
  samplingSeconds: number;
  /** Discard fixes worse than this many metres. */
  accuracyFloor: number;
  /** Ignore fixes closer than this to the previous one (dedupe). */
  minMoveMeters: number;
  forceOffline: boolean;
  retentionDays: number;
  units: "metric" | "imperial";
}

/* ---------------------------------------------------------- labour teams */

/**
 * The trades a construction crew is actually organised by.
 *
 * A site does not think in individuals, it thinks in gangs: the plumbing
 * team turned up, the mason team is on Level 3. This list is the vocabulary
 * a manager already uses, offered so nobody has to type it — but it is only
 * a starting list, never a closed set. `type` is a plain string precisely so
 * a site with a False Ceiling gang is not told its own trade is invalid.
 */
export const LABOUR_TEAM_TYPES = [
  "Plumbing",
  "Painting",
  "Electrical",
  "Mason",
  "Carpentry",
  "Welding",
  "Flooring",
  "HVAC",
  "Steel / Rebar",
  "Concrete",
  "Tile",
  "Fabrication",
  "Scaffolding",
  "Civil",
  "Waterproofing",
  "Landscaping",
  "General Labour",
] as const;

export type LabourTeamStatus = "active" | "paused" | "completed" | "archived";

export interface LabourTeam {
  id: string;
  /** Owning tenant — every team read is scoped by this. */
  orgId: string;
  projectId: string;
  name: string;
  /** One of LABOUR_TEAM_TYPES, or whatever this site calls its trade. */
  type: string;
  code: string;
  /** The ganger: a worker who leads, not a manager account. */
  leaderId?: string;
  /** Site engineer accountable for the team's attendance and work. */
  siteEngineerId?: string;
  /** Supervisor over the team, where the org runs one. */
  supervisorId?: string;
  description?: string;
  status: LabourTeamStatus;
  startDate?: string;
  endDate?: string;
  /** A zone on the project geofence, so "where" is a place not a sentence. */
  workZoneId?: string;
  /** Default shift for the crew; individual assignments still win. */
  shiftId?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export type TeamMemberStatus =
  | "active"
  | "inactive"
  | "on-leave"
  | "transferred"
  | "completed";

/**
 * One worker's spell in one team.
 *
 * Membership is a record with a start and an end rather than a field on the
 * worker, because the question a manager asks is almost always historical:
 * who was in this gang in March, which team was this man on when that pour
 * went wrong. Overwriting a `teamId` answers neither.
 */
export interface LabourTeamMember {
  id: string;
  orgId: string;
  teamId: string;
  employeeId: string;
  joinedAt: number;
  /** Set when they leave; absent while they are still on the team. */
  leftAt?: number;
  status: TeamMemberStatus;
  /** Where they went, when this ended in a transfer. */
  transferredToTeamId?: string;
}

/* ------------------------------------------------------ group attendance */

/**
 * Whether a face was found in the photograph at all.
 *
 * Kept apart from `matchStatus` on purpose. Detecting a face and knowing
 * whose it is are different claims, and collapsing them is how a register
 * ends up asserting an identity the software never established.
 */
export type FaceDetectionStatus = "detected" | "not-detected";

/** How confidently the detected face was attributed to this worker. */
export type FaceMatchStatus =
  | "matched"
  | "low-confidence"
  | "unmatched"
  /** No face involved: a person the reviewer marked present themselves. */
  | "manual";

export type GroupAttendanceStatus = "draft" | "confirmed" | "discarded";

export type GeofenceCheck = "inside" | "outside" | "unknown";

/**
 * One capture event: a supervisor, a crew, a place, a moment, and the
 * photographs that stand as evidence for it.
 *
 * The individual Attendance rows it produces reference this by id, so a
 * day marked from a group photo can always be traced back to the picture,
 * the person who confirmed it, and where they were standing.
 */
export interface GroupAttendanceRecord {
  id: string;
  orgId: string;
  projectId: string;
  teamId: string;
  shiftId?: string;
  /** The site engineer or supervisor who took and confirmed the capture. */
  siteEngineerId: string;
  /** data-URLs. More than one, because a large gang will not fit in a frame. */
  photos: string[];
  capturedAt: number;
  coords?: LatLng;
  /** Whether the capturing device was inside the project geofence. */
  geofenceStatus: GeofenceCheck;
  /** Faces found across all photos, after de-duplication. */
  faceCount: number;
  matchedCount: number;
  status: GroupAttendanceStatus;
  confirmedBy?: string;
  confirmedAt?: number;
  note?: string;
}

export interface GroupAttendanceMember {
  id: string;
  orgId: string;
  groupAttendanceId: string;
  employeeId: string;
  detectionStatus: FaceDetectionStatus;
  matchStatus: FaceMatchStatus;
  /** What the reviewer decided. Nothing is written until they decide. */
  attendanceStatus: "present" | "absent";
  /** Whether a human touched this row, and how. */
  reviewStatus: "proposed" | "confirmed" | "corrected";
  /** Euclidean distance of the winning descriptor, for audit. */
  distance?: number;
  /** The individual Attendance row this produced, once confirmed. */
  attendanceId?: string;
}

/* ---------------------------------------------------------- project notes */

export const NOTE_CATEGORIES = [
  "General",
  "Safety",
  "Material",
  "Labour",
  "Client",
  "Quality",
  "Schedule",
  "Payment",
  "Inspection",
  "Important",
  "Handover",
  "Other",
] as const;

export type NotePriority = "low" | "normal" | "important" | "critical";

/**
 * Who may read a note.
 *
 * Default-closed, and deliberately so: a project's notes carry commercial
 * terms, payment disputes and things said about people. A safety
 * instruction should reach the whole site; a note about a subcontractor's
 * invoice should not reach the subcontractor's crew.
 */
export type NoteVisibility =
  | "management"
  | "managers-engineers"
  | "project-team"
  | "selected";

export type NoteStatus = "open" | "done" | "archived";

export interface ProjectNote {
  id: string;
  orgId: string;
  projectId: string;
  authorId: string;
  title: string;
  body: string;
  /** One of NOTE_CATEGORIES, or a category this org invented. */
  category: string;
  priority: NotePriority;
  visibility: NoteVisibility;
  /** User ids, when visibility is "selected". */
  visibleTo?: string[];
  status: NoteStatus;
  dueDate?: string;
  /** Epoch ms for the reminder, if one was set. */
  remindAt?: number;
  reminderSent?: boolean;
  pinned: boolean;
  /** Where the note was written, when the author allowed it. */
  coords?: LatLng;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectNoteAttachment {
  id: string;
  orgId: string;
  noteId: string;
  /** data-URL for images and voice notes; a name for documents. */
  file: string;
  name: string;
  type: "image" | "pdf" | "document" | "voice";
  size: number;
  createdBy: string;
  createdAt: number;
}

/* ---------------------------------------------------------- work tenders */

/**
 * Work given to a mestry (a labour contractor) on a project.
 *
 * A site lets its labour two ways and usually both at once: rate work, paid
 * by what was built (brick work by the cubic metre, steel by the kilo), and
 * NMR, paid by the head per day. The tender is the agreement that fixes
 * both price lists, and what is held back from every bill.
 */
export type TenderStatus = "active" | "closed";

/** One priced item of rate work: "Brick work, m³, ₹1,200". */
export interface TenderRateItem {
  id: string;
  description: string;
  unit: string;
  rate: number;
}

/** One NMR category and its day wage: "Mason, ₹1,500 a day". */
export interface TenderWageRate {
  id: string;
  category: string;
  dayRate: number;
}

export interface WorkTender {
  id: string;
  orgId: string;
  projectId: string;
  /** Short reference, unique on the project: WT-01. */
  code: string;
  mestryName: string;
  mestryPhone?: string;
  mestryAddress?: string;
  /**
   * The mestry's own app login, when he enters his crew himself. Absent
   * when the site office keeps his book for him.
   */
  mestryUserId?: string;
  /** Who checks the mestry's day sheets before they go for approval. */
  siteEngineerId?: string;
  /** What was let: "Civil — brick work & RCC". */
  natureOfWork: string;
  rateItems: TenderRateItem[];
  wageRates: TenderWageRate[];
  /** Held back from each bill until the work is accepted (the 5%). */
  retentionPct: number;
  /** Income tax deducted at source on each bill. */
  tdsPct: number;
  /** Hours that make one NMR day; shorter or longer timings pay pro rata. */
  dayHours: number;
  startDate?: string;
  endDate?: string;
  status: TenderStatus;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

/** "Rate work" labour is recorded but paid through out-turn; NMR is paid by the day. */
export type LabourBasis = "rate" | "nmr";

export interface TenderLabourLine {
  id: string;
  category: string;
  persons: number;
  /** HH:MM, 24-hour. */
  start: string;
  end: string;
  breakMinutes: number;
  basis: LabourBasis;
}

export interface TenderWorkLine {
  id: string;
  /** The rate item this quantity is paid at. */
  rateItemId: string;
  qty: number;
  /** Where on the site: "Block B, Level 2 columns". */
  location?: string;
}

/**
 * Where a day sheet is in its sign-off — the DLR's signature row.
 *
 *   draft      the mestry is still filling it in; nobody else sees it
 *   submitted  the mestry has signed; waiting for the site engineer
 *   verified   the site engineer has checked heads and work
 *   approved   the manager has passed it; only these go on a bill
 *   returned   sent back to the mestry with a note
 */
export type DayLogStatus = "draft" | "submitted" | "verified" | "approved" | "returned";

/** One mestry's day: who turned up, for how long, and what they built. */
export interface TenderDayLog {
  id: string;
  orgId: string;
  tenderId: string;
  projectId: string;
  /** YYYY-MM-DD. */
  date: string;
  labour: TenderLabourLine[];
  work: TenderWorkLine[];
  remarks?: string;
  recordedBy: string;
  /** Absent on sheets the office recorded before the sign-off flow: approved. */
  status?: DayLogStatus;
  submittedBy?: string;
  submittedAt?: number;
  verifiedBy?: string;
  verifiedAt?: number;
  approvedBy?: string;
  approvedAt?: number;
  returnedBy?: string;
  returnedAt?: number;
  /** Why it went back — shown to the mestry until he resubmits. */
  returnNote?: string;
  createdAt: number;
  updatedAt: number;
}

export type TenderBillStatus = "draft" | "approved" | "paid";

/**
 * A payment period for one tender — the weekly payment list.
 *
 * The figures are stored, not only derived: once approved a bill is a
 * commercial document, and correcting a day's entry next month must not
 * quietly change what was paid last month.
 */
export interface TenderBill {
  id: string;
  orgId: string;
  tenderId: string;
  projectId: string;
  /** Running number per tender: RA bill 1, 2, 3… */
  number: number;
  from: string;
  to: string;
  dayLogIds: string[];
  outturn: number;
  nmr: number;
  retentionPct: number;
  retention: number;
  advance: number;
  otherDeductions: number;
  otherNote?: string;
  tdsPct: number;
  tds: number;
  payable: number;
  status: TenderBillStatus;
  approvedBy?: string;
  approvedAt?: number;
  paidAt?: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

/* ------------------------------------------------------------------ store */

export interface Session {
  userId: string;
  role: Role;
  at: number;
}

export interface WorkforceState {
  version: number;
  users: User[];
  projects: Project[];
  attendance: Attendance[];
  points: LocationPoint[];
  updates: WorkUpdate[];
  notifications: AppNotification[];
  audit: AuditEntry[];
  outbox: OutboxItem[];
  /* shift → payroll pipeline */
  shifts: ShiftDef[];
  shiftAssignments: ShiftAssignment[];
  comp: CompRecord[];
  payPolicy: PayPolicy;
  payrollRuns: PayrollRun[];
  /* travel & allowances */
  travelSessions: TravelSession[];
  petrolRules: PetrolRule[];
  foodRules: FoodRule[];
  allowanceDecisions: AllowanceDecision[];
  /* team-based workforce */
  labourTeams: LabourTeam[];
  teamMembers: LabourTeamMember[];
  groupAttendance: GroupAttendanceRecord[];
  groupAttendanceMembers: GroupAttendanceMember[];
  projectNotes: ProjectNote[];
  noteAttachments: ProjectNoteAttachment[];
  /* mestry work tenders */
  workTenders: WorkTender[];
  tenderDayLogs: TenderDayLog[];
  tenderBills: TenderBill[];
  permissions: Permissions;
  settings: Settings;
  session: Session | null;
  /** Project the signed-in employee is working on today. */
  activeProjectId: string | null;
}
